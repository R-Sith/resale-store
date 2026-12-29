let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (inMemoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...options, headers });
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const errMsg =
      (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : null) || `Request failed (${res.status})`;
    throw new ApiError(errMsg, res.status);
  }

  if (data === null || (text && !contentType.includes('application/json') && typeof data !== 'object')) {
    throw new ApiError(
      'Unable to reach the store API (received an unexpected response). Please verify the backend Worker is deployed with /api/* routed.',
      res.status || 502,
    );
  }

  return data as T;
}

export interface ImageUploadOptions {
  preserveTransparency?: boolean;
  maxDimension?: number;
  quality?: number;
}

/**
 * Compresses an image file or blob client-side using HTML Canvas before uploading.
 * Preserves alpha transparency for PNG/WebP uploads (such as transparent logos).
 */
export async function compressImageToDataUrl(
  source: File | Blob,
  maxDimension = 1280,
  quality = 0.82,
  options?: Pick<ImageUploadOptions, 'preserveTransparency'>,
): Promise<string> {
  const objectUrl = URL.createObjectURL(source);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read image file.'));
      el.src = objectUrl;
    });

    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (width > maxDimension || height > maxDimension) {
      if (width >= height) {
        height = Math.round((height / width) * maxDimension);
        width = maxDimension;
      } else {
        width = Math.round((width / height) * maxDimension);
        height = maxDimension;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image compression is not supported in this browser.');
    }

    const mime = (source.type || '').toLowerCase();
    const isTransparentType = mime === 'image/png' || mime === 'image/webp';
    const keepAlpha = Boolean(options?.preserveTransparency) || isTransparentType;

    if (keepAlpha) {
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const outputMime = mime === 'image/webp' ? 'image/webp' : 'image/png';
      return canvas.toDataURL(outputMime, outputMime === 'image/webp' ? quality : undefined);
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function uploadImageFile(
  file: File | Blob,
  isPublicProof = false,
  options?: ImageUploadOptions,
): Promise<string> {
  const dataUrl = await compressImageToDataUrl(
    file,
    options?.maxDimension ?? 1280,
    options?.quality ?? 0.82,
    { preserveTransparency: options?.preserveTransparency },
  );
  const endpoint = isPublicProof ? '/api/public/upload-proof' : '/api/uploads/image';
  const res = await apiRequest<{ url: string }>(endpoint, {
    method: 'POST',
    body: JSON.stringify({ dataUrl }),
  });
  return res.url;
}
