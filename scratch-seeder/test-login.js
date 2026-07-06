import { initializeApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { getFirestore, doc, getDoc } from 'firebase/firestore';

const firebaseConfig = {
    apiKey:            "AIzaSyA2kCZn62srx56uBgPOcSlwURkAZZiYryk",
    authDomain:        "skillos-bcf53.firebaseapp.com",
    projectId:         "skillos-bcf53",
    storageBucket:     "skillos-bcf53.firebasestorage.app",
    messagingSenderId: "640690397557",
    appId:             "1:640690397557:web:fbc483917807ed2058b33c",
    measurementId:     "G-Y5BFP62L3M"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

async function testLogin() {
    const email = 'nandan44@gmail.com';
    const password = 'nansav0417';
    console.log(`Attempting to sign in user: ${email} ...`);
    try {
        const userCredential = await signInWithEmailAndPassword(auth, email, password);
        const user = userCredential.user;
        console.log("✓ Firebase Auth Sign-In SUCCESSFUL!");
        console.log(`UID: ${user.uid}`);
        console.log(`Email: ${user.email}`);
        console.log(`Email Verified: ${user.emailVerified}`);
        
        console.log("Fetching Firestore user document...");
        const userDocRef = doc(db, 'users', user.uid);
        const userDoc = await getDoc(userDocRef);
        if (userDoc.exists()) {
            console.log("✓ Firestore document found:");
            console.log(JSON.stringify(userDoc.data(), null, 2));
        } else {
            console.log("❌ Firestore document NOT found for this UID!");
        }
    } catch (error) {
        console.error("❌ Firebase Auth Sign-In FAILED!");
        console.error(`Error Code: ${error.code}`);
        console.error(`Error Message: ${error.message}`);
    }
}

testLogin();
