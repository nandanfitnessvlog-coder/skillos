import { initializeApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword } from 'firebase/auth';
import { getFirestore, collection, query, where, getDocs } from 'firebase/firestore';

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

async function testRegister() {
    const email = 'nandan44@gmail.com';
    const password = 'nansav0417';
    console.log(`Checking if email is registered...`);
    try {
        // Attempting to create the account to check if email-already-in-use is thrown
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        console.log("✓ Account registration successful! The user was NOT registered previously, but is registered now.");
        console.log(`New UID: ${userCredential.user.uid}`);
    } catch (error) {
        if (error.code === 'auth/email-already-in-use') {
            console.log("✓ Email is already registered! The user EXISTS in Firebase Auth.");
        } else {
            console.error("❌ Unexpected error:", error.code, error.message);
        }
    }

    // Let's also check if there is any user document in Firestore with email nandan44@gmail.com
    console.log("Searching Firestore users collection for email...");
    try {
        const usersRef = collection(db, 'users');
        const q = query(usersRef, where('email', '==', email));
        const querySnapshot = await getDocs(q);
        if (querySnapshot.empty) {
            console.log("❌ No Firestore document found with this email.");
        } else {
            querySnapshot.forEach((doc) => {
                console.log(`✓ Found Firestore document: ${doc.id}`);
                console.log(JSON.stringify(doc.data(), null, 2));
            });
        }
    } catch (error) {
        console.error("❌ Firestore query failed:", error);
    }
}

testRegister();
