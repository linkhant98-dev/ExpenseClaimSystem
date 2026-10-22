import type { CapacitorConfig } from '@capacitor/cli';

/* The iOS and Android apps load the live Vercel site, so every deploy updates the apps too (no store re-release needed
   for normal changes). Set CAP_SERVER_URL to your production URL before `npx cap sync`. */
const url = process.env.CAP_SERVER_URL || 'https://expense-claim.vercel.app';

const config: CapacitorConfig = {
  appId: 'com.company.expenseclaims',
  appName: 'Expense Claims',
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
