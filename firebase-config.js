// FYNX Esports - Firebase configuration
//
// How to fill this file:
// 1. Go to https://console.firebase.google.com and create a project (free Spark plan).
// 2. Click the web icon (</>) to add a web app. Copy the config values into this file.
// 3. In the console, open Build > Authentication > Sign-in method and enable Email/Password.
// 4. In the console, open Build > Firestore Database, create a database, and publish the rules
//    from firestore.rules (the Rules tab).

export const firebaseConfig = {
  apiKey: "AIzaSyDpNZAYYZyLdyK_kD5ibJnGbiQfHPLixEQ",
  authDomain: "fynx-5a7e1.firebaseapp.com",
  projectId: "fynx-5a7e1",
  storageBucket: "fynx-5a7e1.firebasestorage.app",
  messagingSenderId: "87778979233",
  appId: "1:87778979233:web:c490109a3a8cb023746fe0"
};

// True when the values above are filled in.
export const isConfigured = !firebaseConfig.apiKey.startsWith("PASTE");
