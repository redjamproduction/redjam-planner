// Paste your Firebase web app config here (Firebase console → Project settings → Your apps → Web app).
// These values are not secret: access is controlled by firestore.rules.
export const firebaseConfig = {
  apiKey: 'REPLACE_ME',
  authDomain: 'REPLACE_ME.firebaseapp.com',
  projectId: 'REPLACE_ME',
  appId: 'REPLACE_ME',
};

// Emails that see the Studio view (every couple's planner). Must match firestore.rules.
export const STUDIO_EMAILS = ['studio-admin@example.com'];
