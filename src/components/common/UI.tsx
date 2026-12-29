import React, { useEffect, useRef, useState } from 'react';
import { Camera, Check, Image as ImageIcon, RefreshCw, RotateCcw, Upload, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { uploadImageFile } from '../../lib/api';

export function BrandLogoMark({ logoUrl, name }: { logoUrl?: string; name: string }) {
  const [imgErr, setImgErr] = useState(false);
  useEffect(() => {
    setImgErr(false);
  }, [logoUrl]);
  if (logoUrl && !imgErr) {
    return (
      <img
        src={logoUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgErr(true)}
        className="h-8 w-auto max-w-[120px] object-contain shrink-0"
      />
    );
  }
  // Editable temporary geometric placeholder mark
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--accent)] text-[var(--btn-accent-text)] font-bold text-xs tracking-tighter"
    >
      {name.trim().slice(0, 2).toUpperCase() || 'SN'}
    </span>
  );
}

export function SafeImage({
  src,
  alt,
  className = '',
}: {
  src?: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center gap-2 bg-[var(--surface-subtle)] text-[var(--text-secondary)] ${className}`}
      >
        <ImageIcon className="h-7 w-7 opacity-40" />
        <span className="text-xs px-3 text-center truncate max-w-full opacity-70">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function Modal({
  open,
  onClose,
  title,
  size = 'md',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const widthClass =
    size === 'sm'
      ? 'max-w-md'
      : size === 'lg'
        ? 'max-w-3xl'
        : size === 'xl'
          ? 'max-w-5xl'
          : 'max-w-xl';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${widthClass} max-h-[92vh] flex flex-col bg-[var(--surface)] border border-[var(--border)] rounded-t-xl sm:rounded-xl text-[var(--text-primary)] overflow-hidden`}
      >
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[var(--border)] shrink-0">
          <h2 className="text-base font-semibold truncate">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 -mr-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

export function StatTile({
  label,
  value,
  subtext,
  accent = false,
  danger = false,
}: {
  label: string;
  value: string;
  subtext?: string;
  accent?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 flex flex-col gap-1.5 min-w-0">
      <span className="text-xs text-[var(--text-secondary)] truncate">{label}</span>
      <span
        className={`font-mono tabular-nums text-xl font-semibold truncate ${
          danger
            ? 'text-red-500'
            : accent
              ? 'text-[#16A34A] dark:text-[#2BFF00]'
              : 'text-[var(--text-primary)]'
        }`}
      >
        {value}
      </span>
      {subtext && <span className="text-xs text-[var(--text-secondary)] truncate">{subtext}</span>}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="border border-[var(--border)] rounded-xl bg-[var(--surface)] p-10 text-center flex flex-col items-center gap-3">
      <p className="text-sm font-medium text-[var(--text-primary)]">{title}</p>
      {description && <p className="text-xs text-[var(--text-secondary)] max-w-sm">{description}</p>}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-1 px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--btn-accent-text)] text-xs font-semibold transition-colors cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-12 w-full rounded-lg bg-[var(--surface-subtle)] animate-pulse"
        />
      ))}
    </div>
  );
}

export function ToastContainer() {
  const { toasts, dismissToast } = useApp();
  if (!toasts.length) return null;
  return (
    <div className="fixed bottom-4 right-4 z-[70] flex flex-col gap-2 max-w-xs w-full pointer-events-none no-print">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-lg border text-sm bg-[var(--surface)] text-[var(--text-primary)] ${
            toast.type === 'error'
              ? 'border-red-500/60'
              : toast.type === 'success'
                ? 'border-[var(--accent-text)]'
                : 'border-[var(--border)]'
          }`}
        >
          <span className="truncate">{toast.text}</span>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
            className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

/**
 * Direct Camera Capture modal using MediaDevices API + fallback native mobile camera capture input.
 */
export function CameraCaptureModal({
  open,
  onClose,
  onCaptured,
  isPublicProof = false,
}: {
  open: boolean;
  onClose: () => void;
  onCaptured: (uploadedUrl: string) => void;
  isPublicProof?: boolean;
}) {
  const { t, pushToast } = useApp();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      stopStream();
      setCapturedBlob(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      setError(null);
      return;
    }
    if (previewUrl) return;

    let cancelled = false;
    const startCamera = async () => {
      setError(null);
      stopStream();
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError(t('cameraError'));
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch {
        setError(t('cameraError'));
      }
    };
    void startCamera();
    return () => {
      cancelled = true;
      stopStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, facingMode, Boolean(previewUrl)]);

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 960;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        setCapturedBlob(blob);
        setPreviewUrl(URL.createObjectURL(blob));
        stopStream();
      },
      'image/jpeg',
      0.88,
    );
  };

  const handleFallbackFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCapturedBlob(file);
    setPreviewUrl(URL.createObjectURL(file));
    stopStream();
    setError(null);
  };

  const handleRetake = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setCapturedBlob(null);
  };

  const handleConfirm = async () => {
    if (!capturedBlob) return;
    setUploading(true);
    try {
      const url = await uploadImageFile(capturedBlob, isPublicProof);
      onCaptured(url);
      onClose();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : t('errorGeneric'), 'error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t('takePhoto')} size="md">
      <div className="space-y-4">
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-black border border-[var(--border)] flex items-center justify-center">
          {previewUrl ? (
            <img src={previewUrl} alt="Captured preview" className="h-full w-full object-contain" />
          ) : error ? (
            <div className="p-6 text-center space-y-3">
              <Camera className="h-8 w-8 mx-auto text-[var(--text-secondary)]" />
              <p className="text-xs text-[var(--text-secondary)] max-w-xs mx-auto">{error}</p>
              <button
                type="button"
                onClick={() => fallbackInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent)] text-[var(--btn-accent-text)] text-xs font-semibold cursor-pointer"
              >
                <Upload className="h-4 w-4" />
                {t('uploadPhoto')}
              </button>
            </div>
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-cover"
            />
          )}
        </div>

        <input
          ref={fallbackInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={handleFallbackFile}
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          {!previewUrl ? (
            <>
              <button
                type="button"
                onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                className="inline-flex items-center gap-2 px-3 py-2.5 rounded-lg border border-[var(--border)] text-xs font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" />
                {t('switchCamera')}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fallbackInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-3 py-2.5 rounded-lg border border-[var(--border)] text-xs font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  <Upload className="h-4 w-4" />
                  {t('uploadPhoto')}
                </button>
                <button
                  type="button"
                  disabled={Boolean(error)}
                  onClick={handleCapture}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-[var(--btn-accent-text)] text-xs font-semibold cursor-pointer"
                >
                  <Camera className="h-4 w-4" />
                  {t('capturePhoto')}
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleRetake}
                disabled={uploading}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[var(--border)] text-xs font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                {t('retakePhoto')}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirm()}
                disabled={uploading}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--btn-accent-text)] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                {uploading ? t('compressing') : t('usePhoto')}
              </button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
