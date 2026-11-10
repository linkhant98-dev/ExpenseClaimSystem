import type { CapacitorConfig } from '@capacitor/cli';
import { existsSync } from 'node:fs';
import pkg from './package.json';

/* The iOS and Android apps load the live Vercel site: sign-in, the API and every screen come from there, so each deploy
   updates the apps too (no store re-release needed for normal changes). CAP_SERVER_URL overrides it, e.g.
   http://localhost:3000 to try a local dev server in the simulator. */
export const PRODUCTION_URL = 'https://expense-claim-system-ten.vercel.app';
const url = process.env.CAP_SERVER_URL || PRODUCTION_URL;

const config: CapacitorConfig = {
  appId: 'com.company.expenseclaims',
  appName: 'Expense Claims',
  // The site shows this app version ("App 1.0.0") next to its own; keep it equal to the native version (MOBILE.md).
  // ExpenseClaimsFCM/1 tells the site Firebase is built in. Without it Android must not register for push: that crashes the app.
  appendUserAgent: `ExpenseClaimsApp/${pkg.version}${existsSync('android/app/google-services.json') ? ' ExpenseClaimsFCM/1' : ''}`,
  webDir: 'cap-shell',
  server: {
    url,
    cleartext: url.startsWith('http://'),
    errorPath: 'index.html',
  },
  ios: { contentInset: 'never', limitsNavigationsToAppBoundDomains: false },
  android: { allowMixedContent: false },
  plugins: {
    // Show notifications as banners with sound even while the app is open.
    PushNotifications: { presentationOptions: ['badge', 'sound', 'alert'] },
  },
};

export default config;
