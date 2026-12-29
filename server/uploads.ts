import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { isCloudflareR2Configured, r2GetObject, r2PutObject } from './cloudflare.ts';

export const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5MB

const ALLOWED_TYPES: Record<string, { ext: string; magic: (buf: Buffer) => boolean }> = {
  'image/jpeg': {
    ext: '.jpg',
    magic: (buf) => buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  },
  'image/png': {
    ext: '.png',
    magic: (buf) =>
      buf.length > 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47,
  },
  'image/webp': {
    ext: '.webp',
    magic: (buf) =>
      buf.length > 12 &&
      buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 12) === 'WEBP',
  },
};

export async function ensureUploadsDir(): Promise<void> {
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
}

export async function saveBase64Image(dataUrl: string): Promise<string> {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) {
    throw new Error('Only JPEG, PNG, and WebP images are supported.');
  }
  const mime = match[1];
  const base64Payload = match[2];
  const config = ALLOWED_TYPES[mime];
  if (!config) {
    throw new Error('Unsupported image MIME type.');
  }

  const buffer = Buffer.from(base64Payload, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('Image must be smaller than 5 MB.');
  }
  if (!config.magic(buffer)) {
    throw new Error('Invalid image file contents.');
  }

  const filename = `${crypto.randomUUID()}${config.ext}`;

  if (isCloudflareR2Configured()) {
    await r2PutObject(filename, buffer, mime);
    return `/api/uploads/${filename}`;
  }

  await ensureUploadsDir();
  const targetPath = path.resolve(UPLOADS_DIR, filename);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload target path.');
  }

  await fs.writeFile(targetPath, buffer);
  return `/api/uploads/${filename}`;
}

export async function readUploadedImage(filename: string): Promise<{ buffer: Buffer; mime: string } | null> {
  if (!/^[a-f0-9-]+\.(jpg|png|webp)$/i.test(filename)) {
    return null;
  }
  const mime = getMimeFromFilename(filename);
  if (isCloudflareR2Configured()) {
    const obj = await r2GetObject(filename);
    if (obj) return { buffer: obj, mime };
  }
  const filePath = resolveSafeUploadPath(filename);
  if (!filePath) return null;
  try {
    const buffer = await fs.readFile(filePath);
    return { buffer, mime };
  } catch {
    return null;
  }
}

export function resolveSafeUploadPath(filename: string): string | null {
  if (!/^[a-f0-9-]+\.(jpg|png|webp)$/i.test(filename)) {
    return null;
  }
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

export function getMimeFromFilename(filename: string): string {
  if (filename.endsWith('.png')) return 'image/png';
  if (filename.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}
