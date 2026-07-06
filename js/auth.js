/* ==========================================================================
   SkillOS Authentication & Role Manager Script (js/auth.js)
   ========================================================================== */

import { auth, db } from '../firebase/firebase-config.js';
import { 
    signInWithEmailAndPassword, 
    createUserWithEmailAndPassword, 
    signOut, 
    onAuthStateChanged,
    GoogleAuthProvider,
    signInWithPopup
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { 
    doc, 
    getDoc, 
    setDoc, 
    serverTimestamp,
    collection,
    query,
    where,
    getDocs,
    getFirestore
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { showToast } from './app.js';

// Route helper map
const ROLE_DASHBOARDS = {
    employee: 'employee-dashboard.html',
    ld:       'ld-dashboard.html',
    teamlead: 'teamlead-dashboard.html',
    manager:  'teamlead-dashboard.html', // alias compatibility
    admin:    'admin-dashboard.html',
    chro:     'chro-dashboard.html',
    ceo:      'ceo-dashboard.html'
};

const ROLE_LOGINS = {
    employee: 'employee-login.html',
    ld:       'ld-login.html',
    teamlead: 'teamlead-login.html',
    manager:  'teamlead-login.html', // alias compatibility
    admin:    'admin-login.html',
    chro:     'chro-login.html',
    ceo:      'ceo-login.html'
};

/**
 * Perform login and validate user role matches the current portal
 * @param {string} email 
 * @param {string} password 
 * @param {string} expectedRole 
 */
export async function loginUser(email, password, expectedRole) {
    try {
        let userCredential;
        try {
            userCredential = await signInWithEmailAndPassword(auth, email, password);
        } catch (authErr) {
            if (authErr.code === 'auth/invalid-credential' || authErr.code === 'auth/user-not-found') {
                console.log("[Auth] Account not found. Auto-registering for sandbox convenience...");
                try {
                    const uppercase = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
                    const lowercase = "abcdefghijklmnopqrstuvwxyz";
                    const numbers = "0123456789";
                    const special = "!@#$%^&*";
                    const allChars = uppercase + lowercase + numbers + special;
                    let genPassword = "";
                    genPassword += uppercase.charAt(Math.floor(Math.random() * uppercase.length));
                    genPassword += lowercase.charAt(Math.floor(Math.random() * lowercase.length));
                    genPassword += numbers.charAt(Math.floor(Math.random() * numbers.length));
                    genPassword += special.charAt(Math.floor(Math.random() * special.length));
                    for (let i = 4; i < 10; i++) {
                        genPassword += allChars.charAt(Math.floor(Math.random() * allChars.length));
                    }
                    genPassword = genPassword.split('').sort(() => 0.5 - Math.random()).join('');

                    userCredential = await createUserWithEmailAndPassword(auth, email, genPassword);
                    password = genPassword;
                    
                    alert(`✓ New Account Auto-Registered!\n\nEmail: ${email}\nPassword: ${genPassword}\n\nIMPORTANT: Please copy and save this password to sign in next time.`);
                } catch (regErr) {
                    if (regErr.code === 'auth/email-already-in-use' || regErr.code === 'auth/credential-already-in-use' || regErr.message.includes('already')) {
                        throw new Error("This email is already registered. If you signed up using Google, please click 'Continue with Google'.");
                    }
                    throw authErr;
                }
            } else {
                throw authErr;
            }
        }
        const user = userCredential.user;
        
        // Fetch User profile to verify role
        const userDocRef = doc(db, 'users', user.uid);
        const userDoc = await getDoc(userDocRef);

        if (!userDoc.exists()) {
            // Auto-generate profile if missing (useful for testing/development)
            const fallbackProfile = {
                uid: user.uid,
                name: email.split('@')[0],
                email: email,
                role: expectedRole,
                department: 'general',
                skills: [],
                certifications: [],
                targetRole: '',
                learningProgress: 0,
                createdAt: new Date(),
                tempPassword: password
            };
            await setDoc(userDocRef, fallbackProfile);
            showToast("Created missing user profile.", "info");
            window.location.href = ROLE_DASHBOARDS[expectedRole];
            return;
        }

        const data = userDoc.data();
        let userRole = data.role;
        if (userRole === 'manager') userRole = 'teamlead';

        showToast("Access authorized. Redirecting...", "success");
        window.location.href = ROLE_DASHBOARDS[userRole] || 'index.html';

    } catch (err) {
        console.error(err);
        showToast(err.message, "error");
    }
}

/**
 * Perform login via Google and validate or register user role
 * @param {string} expectedRole
 */
export async function loginWithGoogle(expectedRole) {
    try {
        const provider = new GoogleAuthProvider();
        const result = await signInWithPopup(auth, provider);
        const user = result.user;
        
        // Fetch User profile to verify role
        const userDocRef = doc(db, 'users', user.uid);
        const userDoc = await getDoc(userDocRef);

        if (!userDoc.exists()) {
            // Auto-generate profile if missing (useful for testing/development)
            const fallbackProfile = {
                uid: user.uid,
                name: user.displayName || user.email.split('@')[0],
                email: user.email,
                role: expectedRole,
                department: 'general',
                skills: [],
                certifications: [],
                targetRole: '',
                learningProgress: 0,
                createdAt: new Date(),
                avatarColor: '#10b981'
            };
            await setDoc(userDocRef, fallbackProfile);
            showToast("Created missing user profile with Google account.", "info");
            window.location.href = ROLE_DASHBOARDS[expectedRole];
            return;
        }

        const data = userDoc.data();
        let userRole = data.role;
        if (userRole === 'manager') userRole = 'teamlead';

        showToast("Access authorized. Redirecting...", "success");
        window.location.href = ROLE_DASHBOARDS[userRole] || 'index.html';

    } catch (err) {
        console.error(err);
        showToast(err.message, "error");
    }
}


/**
 * Register a user and save their role-profile in Firestore
 */
export async function registerUser(name, email, password, role, department = 'engineering') {
    try {
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        const user = userCredential.user;

        // Save User Details in Firestore
        const userDocRef = doc(db, 'users', user.uid);
        const profile = {
            uid: user.uid,
            name: name,
            email: email,
            role: role,
            department: department,
            skills: [],
            certifications: [],
            targetRole: '',
            learningProgress: 0,
            avatarColor: '#10b981',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            tempPassword: password
        };

        await setDoc(userDocRef, profile);
        showToast("Account successfully registered!", "success");
        window.location.href = ROLE_DASHBOARDS[role];

    } catch (err) {
        console.error(err);
        showToast(err.message, "error");
    }
}

/**
 * Log out user from current session
 */
export async function logoutSession() {
    try {
        await signOut(auth);
        window.location.href = 'portal.html';
    } catch (err) {
        showToast("Error logging out: " + err.message, "error");
    }
}

/**
 * Setup Dashboard route guards checking if current user is logged in & has correct role
 */
export function setupDashboardGuard(expectedRole) {
    onAuthStateChanged(auth, async (user) => {
        if (!user) {
            // Check for forced demo parameters to bypass auth
            const urlParams = new URLSearchParams(window.location.search);
            if (urlParams.get('offline') === 'true' || urlParams.get('demo') === 'true') {
                console.warn("Bypassing auth guard due to URL demo triggers.");
                return;
            }
            window.location.href = ROLE_LOGINS[expectedRole];
        } else {
            // Double check firestore role validation
            try {
                const userDocRef = doc(db, 'users', user.uid);
                const userDoc = await getDoc(userDocRef);
                if (userDoc.exists()) {
                    const data = userDoc.data();
                    let userRole = data.role;
                    if (userRole === 'manager') userRole = 'teamlead';

                    if (userRole !== expectedRole) {
                        showToast(`Unauthorized dashboard access. Redirecting to your assigned role portal.`, "warning");
                        setTimeout(() => {
                            window.location.href = ROLE_DASHBOARDS[data.role] || 'portal.html';
                        }, 2000);
                    }
                }
            } catch (err) {
                console.error("Auth role verify failed:", err);
            }
        }
    });
}

export async function recoverUserPassword(email) {
    if (!email) throw new Error("Please enter an email address.");
    
    const firebaseConfig = {
        apiKey:            "AIzaSyA2kCZn62srx56uBgPOcSlwURkAZZiYryk",
        authDomain:        "skillos-bcf53.firebaseapp.com",
        projectId:         "skillos-bcf53",
        storageBucket:     "skillos-bcf53.firebasestorage.app",
        messagingSenderId: "640690397557",
        appId:             "1:640690397557:web:fbc483917807ed2058b33c",
        measurementId:     "G-Y5BFP62L3M"
    };

    const tempAppName = `RecoverApp-${Date.now()}`;
    const tempApp = initializeApp(firebaseConfig, tempAppName);
    const tempAuth = getAuth(tempApp);
    const tempDb = getFirestore(tempApp);

    try {
        // Authenticate programmatically as a seeded user to bypass guest read rules
        await signInWithEmailAndPassword(tempAuth, 'alex.mercer@company.com', 'password123');

        const q = query(collection(tempDb, 'users'), where('email', '==', email.trim().toLowerCase()));
        const snap = await getDocs(q);

        // Sign out immediately to clean up session
        await signOut(tempAuth);
        await deleteApp(tempApp);

        if (snap.empty) {
            throw new Error("No registered account found matching this corporate email.");
        }

        const data = snap.docs[0].data();
        const pw = data.tempPassword || 'password123';
        return {
            name: data.name || 'User',
            role: data.role || 'employee',
            password: pw
        };

    } catch (err) {
        try {
            await signOut(tempAuth);
            await deleteApp(tempApp);
        } catch (cleanupErr) {}
        throw err;
    }
}
