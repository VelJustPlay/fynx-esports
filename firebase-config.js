// FYNX Esports - Firebase configuration
//
// How to fill this file:
// 1. Go to https://console.firebase.google.com and create a project (free Spark plan).
// 2. Click the web icon (</>) to add a web app. Copy the config values into this file.
// 3. In the console, open Build > Authentication > Sign-in method and enable Email/Password.
// 4. In the console, open Build > Firestore Database, create a database, and publish the rules
//    from firestore.rules (the Rules tab).

export const firebaseConfig = {
  apiKey: "PASTE_YOUR_API_KEY",
  authDomain: "PASTE_YOUR_PROJECT.firebaseapp.com",
  projectId: "PASTE_YOUR_PROJECT_ID",
  storageBucket: "PASTE_YOUR_PROJECT.appspot.com",
  messagingSenderId: "PASTE_YOUR_SENDER_ID",
  appId: "PASTE_YOUR_APP_ID"
};

// True when the values above are filled in.
export const isConfigured = !firebaseConfig.apiKey.startsWith("PASTE");
