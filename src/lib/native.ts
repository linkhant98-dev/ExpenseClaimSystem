'use client';
/* Features that only exist inside the iOS/Android app (Capacitor). On the web every function here quietly does nothing. */
import { api } from './client';

/* eslint-disable @typescript-eslint/no-explicit-any */
const cap = () => (typeof window !== 'undefined' ? (window as any).Capacitor : undefined);
export const isNative = () => !!cap()?.isNativePlatform?.();
export const nativePlatform = (): 'ios' | 'android' | 'web' => (isNative() ? cap().getPlatform() : 'web');

const TOKEN_KEY = 'ec-push-token';
const LOCK_KEY = 'ec-bio-lock';
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } },
};

/* ---------- push notifications ---------- */

/** Android push needs Firebase built into the app (google-services.json). Without it PushNotifications.register() crashes the
   whole app natively ("Default FirebaseApp is not initialized"), which JavaScript cannot catch. So Android only registers when
   the app says it has Firebase: capacitor.config.ts adds "ExpenseClaimsFCM/1" to the user agent when the file was there at build time. */
export const androidHasFirebase = (userAgent: string) => /\bExpenseClaimsFCM\/1\b/.test(userAgent);
export const pushSupported = () => {
  const p = nativePlatform();
  return p === 'ios' || (p === 'android' && androidHasFirebase(navigator.userAgent));
};

/** Asks for permission (once), registers with Apple/Google and sends the token to the server. `onOpen` gets the page to open when a notification is tapped. */
export async function setupPush(onOpen: (url: string) => void) {
  if (!pushSupported()) return;
  const { PushNotifications } = await import('@capacitor/push-notifications');
  await PushNotifications.removeAllListeners();
  await PushNotifications.addListener('registration', async ({ value }) => {
    store.set(TOKEN_KEY, value);
    await api('push', { body: { token: value, platform: nativePlatform() } }).catch(() => {});
  });
  await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
    const url = (notification.data && (notification.data.url as string)) || '/';
    if (url.startsWith('/')) onOpen(url);
  });
  let perm = await PushNotifications.checkPermissions();
  if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') perm = await PushNotifications.requestPermissions();
  if (perm.receive === 'granted') await PushNotifications.register();
}

/** Before signing out: stop sending this phone notifications for this person. */
export async function forgetPushToken() {
  const token = store.get(TOKEN_KEY);
  if (!isNative() || !token) return;
  await api('push', { method: 'DELETE', body: { token } }).catch(() => {});
  store.set(TOKEN_KEY, null);
}

/* ---------- Face ID / Touch ID / fingerprint app lock ---------- */

export interface Biometry { available: boolean; label: string }
export async function biometry(): Promise<Biometry> {
  if (!isNative()) return { available: false, label: '' };
  try {
    const { NativeBiometric, BiometryType } = await import('@capgo/capacitor-native-biometric');
    const r = await NativeBiometric.isAvailable();
    const label = r.biometryType === BiometryType.FACE_ID ? 'Face ID' : r.biometryType === BiometryType.TOUCH_ID ? 'Touch ID'
      : r.biometryType === BiometryType.FINGERPRINT ? 'fingerprint' : 'biometrics';
    return { available: r.isAvailable, label };
  } catch { return { available: false, label: '' }; }
}

export async function verifyBiometric(title: string, reason: string) {
  const { NativeBiometric } = await import('@capgo/capacitor-native-biometric');
  await NativeBiometric.verifyIdentity({ reason, title, subtitle: reason, negativeButtonText: 'Cancel', useFallback: true });
}

export const lockEnabled = () => isNative() && store.get(LOCK_KEY) === '1';
export const setLockEnabled = (on: boolean) => store.set(LOCK_KEY, on ? '1' : null);
