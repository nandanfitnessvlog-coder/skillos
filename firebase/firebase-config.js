/* ==========================================================================
   SkillOS Firebase Configuration (firebase/firebase-config.js)
   Single source of truth for all Firebase SDK initialization.
   Import from this file in any module that needs Firebase services.
   ========================================================================== */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth }        from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ---------------------------------------------------------------------------
// Firebase Project Configuration
// Replace with your own project values if you fork this project.
// ---------------------------------------------------------------------------
const firebaseConfig = {
    apiKey:            "AIzaSyA2kCZn62srx56uBgPOcSlwURkAZZiYryk",
    authDomain:        "skillos-bcf53.firebaseapp.com",
    projectId:         "skillos-bcf53",
    storageBucket:     "skillos-bcf53.firebasestorage.app",
    messagingSenderId: "640690397557",
    appId:             "1:640690397557:web:fbc483917807ed2058b33c",
    measurementId:     "G-Y5BFP62L3M"
};

// ---------------------------------------------------------------------------
// Initialize once — avoid duplicate app errors
// ---------------------------------------------------------------------------
const app  = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, {
    localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager()
    })
});

export { app, auth, db };
