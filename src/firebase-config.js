// Paste your Firebase web app config here (Firebase console → Project settings → Your apps → Web app).
// These values are not secret: access is controlled by firestore.rules.
export const firebaseConfig = {
  apiKey: 'AIzaSyBJx0Ug_gCa34AQkPy77O31AZ_O7UDHZmI',
  authDomain: 'redjam-planner.firebaseapp.com',
  projectId: 'redjam-planner',
  messagingSenderId: '76922615666',
  appId: '1:76922615666:web:263b0ae60202225c0bcfeb',
};

// Emails that see the Studio view (every couple's planner). Must match firestore.rules.
export const STUDIO_EMAILS = ['hello@redjamproduction.com'];

// The payment service (Cloudflare Worker in payments/). Its address is shown
// after `npx wrangler deploy`, e.g. https://redjam-planner-payments.<you>.workers.dev
export const PAYMENTS_URL = import.meta.env.VITE_PAYMENTS_URL || 'https://redjam-planner-payments.redjam-planner-payments.workers.dev';
