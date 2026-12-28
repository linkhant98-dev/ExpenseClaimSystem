'use client';
/* Browser-side helpers: API calls, formatting, image compression and downloads that also work inside the iOS/Android app. */
import type { ClaimStatus } from './types';

export class ApiError extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const res = await fetch(`/api/${path}`, {
    method: opts.method || (opts.body || opts.form ? 'POST' : 'GET'),
    headers: opts.body ? { 'content-type': 'application/json' } : undefined,
    body: opts.form ?? (opts.body ? JSON.stringify(opts.body) : undefined),
    credentials: 'same-origin',
  });
  const j = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.startsWith('auth/')) { window.location.href = '/login'; }
  if (!res.ok) throw new ApiError(res.status, j.error || 'error', j.message || `Request failed (${res.status})`);
  return j as T;
}

export const fmtMoney = (n: number, currency = '') =>
  `${currency ? currency + ' ' : ''}${(n || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
export const fmtShort = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(a >= 1e10 ? 0 : 1) + 'B';
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M';
  if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'K';
  return String(Math.round(n));
};
export const fmtDate = (s: string | null | undefined) => {
  if (!s) return '';
  const d = s.length === 10 ? new Date(s + 'T00:00:00') : new Date(s);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};
export const fmtDateTime = (s: string | null | undefined) => (s ? new Date(s).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
export const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const STATUS: Record<ClaimStatus, { label: string; tone: string }> = {
  draft: { label: 'Draft', tone: 'gray' },
  submitted: { label: 'Pending', tone: 'amber' },
  approved: { label: 'Approved', tone: 'blue' },
  rejected: { label: 'Rejected', tone: 'red' },
  paid: { label: 'Paid', tone: 'green' },
  cancelled: { label: 'Cancelled', tone: 'gray' },
  settled: { label: 'Settled', tone: 'green' },
};

/** Shrinks photos to at most 1800px / JPEG so uploads stay small and fast on mobile data. PDFs and small files pass through. */
export async function compressImage(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 400 * 1024) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.82));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch { return file; }
}

const cap = () => (typeof window !== 'undefined' ? (window as any).Capacitor : undefined); // eslint-disable-line @typescript-eslint/no-explicit-any
const isNative = () => !!cap()?.isNativePlatform?.();
const platform = (): 'ios' | 'android' | 'web' => (isNative() ? cap().getPlatform() : 'web');

const blobToBase64 = (blob: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] || '');
    r.onerror = () => rej(new Error('Could not read file data.'));
    r.readAsDataURL(blob);
  });

async function fetchFile(path: string, fallbackName: string) {
  const res = await fetch(path, { credentials: 'same-origin' });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new ApiError(res.status, j.error || 'error', j.message || 'Could not generate file.');
  }
  const cd = res.headers.get('content-disposition') || '';
  const m = /filename\*=UTF-8''([^;]+)|filename="([^"]+)"/.exec(cd);
  return { blob: await res.blob(), filename: m ? decodeURIComponent(m[1] || m[2]) : fallbackName };
}

/** Saves a file: normal browser download on web; on Android saves to Downloads (with Documents fallback); on iOS saves to Documents. */
export async function saveBlob(blob: Blob, filename: string): Promise<{ filename: string; location?: string }> {
  if (isNative()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const data = await blobToBase64(blob);
    if (platform() === 'android') {
      try {
        const perm = await Filesystem.checkPermissions();
        if (perm.publicStorage !== 'granted') await Filesystem.requestPermissions().catch(() => {});
        await Filesystem.writeFile({ path: `Download/${filename}`, data, directory: Directory.ExternalStorage, recursive: true });
        return { filename, location: 'Downloads' };
      } catch {
        await Filesystem.writeFile({ path: filename, data, directory: Directory.Documents, recursive: true });
        return { filename, location: 'Documents' };
      }
    }
    await Filesystem.writeFile({ path: filename, data, directory: Directory.Documents, recursive: true });
    return { filename, location: 'Files' };
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { filename };
}

/** Opens the native share sheet (iOS/Android) or Web Share API when supported; falls back to download on desktop browsers without file sharing. */
export async function shareBlob(blob: Blob, filename: string): Promise<{ filename: string; shared: boolean; cancelled?: boolean }> {
  const isCancel = (e: unknown) => (e as { name?: string })?.name === 'AbortError' || /cancel/i.test(String((e as Error)?.message || ''));
  if (isNative()) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
    const data = await blobToBase64(blob);
    const w = await Filesystem.writeFile({ path: filename, data, directory: Directory.Cache });
    try {
      await Share.share({ title: filename, url: w.uri, dialogTitle: 'Share PDF' });
      return { filename, shared: true };
    } catch (e) {
      if (isCancel(e)) return { filename, shared: false, cancelled: true };
      throw e;
    }
  }
  const file = new File([blob], filename, { type: blob.type || 'application/pdf' });
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
    try {
      await navigator.share({ title: filename, files: [file] });
      return { filename, shared: true };
    } catch (e) {
      if (isCancel(e)) return { filename, shared: false, cancelled: true };
      throw e;
    }
  }
  await saveBlob(blob, filename);
  return { filename, shared: false };
}

export async function downloadUrl(path: string, fallbackName: string) {
  const { blob, filename } = await fetchFile(path, fallbackName);
  return saveBlob(blob, filename);
}

export async function shareUrl(path: string, fallbackName: string) {
  const { blob, filename } = await fetchFile(path, fallbackName);
  return shareBlob(blob, filename);
}
