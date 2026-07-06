import { initializeApp } from 'firebase/app';
import { getFirestore, collection, getDocs, query, where } from 'firebase/firestore';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';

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

async function run() {
    try {
        console.log("Authenticating as Admin...");
        await signInWithEmailAndPassword(auth, 'sarah.jenkins@company.com', 'password123');
        console.log("Authenticated successfully!");

        console.log("Checking Firestore for nandan...");
        const q1 = query(collection(db, 'users'), where('email', '==', 'nandanb444@gmail.com'));
        const snap1 = await getDocs(q1);
        if (!snap1.empty) {
            console.log("Found nandanb444@gmail.com in Firestore:");
            snap1.forEach(doc => console.log(JSON.stringify(doc.data(), null, 2)));
        } else {
            console.log("nandanb444@gmail.com NOT found in Firestore.");
        }

        const q2 = query(collection(db, 'users'), where('email', '==', 'nandan44@gmail.com'));
        const snap2 = await getDocs(q2);
        if (!snap2.empty) {
            console.log("Found nandan44@gmail.com in Firestore:");
            snap2.forEach(doc => console.log(JSON.stringify(doc.data(), null, 2)));
        } else {
            console.log("nandan44@gmail.com NOT found in Firestore.");
        }
        
        process.exit(0);
    } catch (e) {
        console.error(e);
        process.exit(1);
    }
}

run();
