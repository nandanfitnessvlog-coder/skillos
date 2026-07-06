/* ==========================================================================
   SkillOS L&D Portal Controller (js/ld.js)
   ========================================================================== */

import { auth, db } from '../firebase/firebase-config.js';
import { 
    onAuthStateChanged 
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { 
    collection, 
    onSnapshot, 
    doc, 
    getDoc,
    setDoc,
    updateDoc, 
    deleteDoc,
    addDoc, 
    getDocs, 
    query, 
    where, 
    serverTimestamp,
    getFirestore 
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import { 
    initTheme, 
    toggleTheme, 
    showToast 
} from './app.js';

import { setupDashboardGuard, logoutSession } from './auth.js';

// Setup Route Guard
setupDashboardGuard('ld');

// Global State
let currentUser = null;
let ldUserData = null;
let employeeList = [];
let departmentList = [];

document.addEventListener('DOMContentLoaded', () => {
    initTheme();

    const themeBtn = document.getElementById('btn-theme-toggle');
    if (themeBtn) {
        themeBtn.addEventListener('click', () => toggleTheme(themeBtn));
    }

    const logoutBtn = document.getElementById('btn-logout');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', () => logoutSession());
    }

    onAuthStateChanged(auth, async (user) => {
        if (user) {
            currentUser = user;

            // Check if profile exists, otherwise auto-create fallback
            const userDocRef = doc(db, 'users', user.uid);
            try {
                const userDoc = await getDoc(userDocRef);
                if (!userDoc.exists()) {
                    await setDoc(userDocRef, {
                        uid: user.uid,
                        name: user.email.split('@')[0],
                        email: user.email,
                        role: 'ld',
                        department: 'hr',
                        skills: [],
                        certifications: [],
                        targetRole: '',
                        learningProgress: 0,
                        avatarColor: 'var(--primary)',
                        createdAt: serverTimestamp(),
                        updatedAt: serverTimestamp()
                    });
                    console.log("Auto-seeded L&D Coordinator profile inside ld.js");
                }
            } catch (err) {
                console.warn("Failed verifying user profile in ld.js:", err);
            }

            setupLDRealtimeSync(user.uid);
            setupEmployeesListener();
            setupDepartmentsListener();
        }
    });
});

function setupLDRealtimeSync(uid) {
    onSnapshot(doc(db, 'users', uid), (snapshot) => {
        if (!snapshot.exists()) return;
        ldUserData = snapshot.data();

        // Render sidebar details
        const emailEl = document.getElementById('user-display-email');
        const avatarEl = document.getElementById('user-sidebar-avatar');

        if (emailEl) emailEl.innerText = ldUserData.name || ldUserData.email;
        if (avatarEl) {
            avatarEl.style.backgroundColor = ldUserData.avatarColor || '#6366f1';
            avatarEl.innerText = (ldUserData.name || 'L').charAt(0).toUpperCase();
        }

        window.dispatchEvent(new CustomEvent('ldSynced', { detail: { user: ldUserData } }));
    });
}

/**
 * List all employee accounts in real time
 */
function setupEmployeesListener() {
    const q = query(collection(db, 'users'), where('role', '==', 'employee'));
    onSnapshot(q, (snapshot) => {
        employeeList = [];
        snapshot.forEach(doc => {
            employeeList.push(doc.data());
        });
        window.dispatchEvent(new CustomEvent('employeesUpdated', { detail: { employees: employeeList } }));
    });
}

function setupDepartmentsListener() {
    onSnapshot(collection(db, 'departments'), (snapshot) => {
        departmentList = [];
        snapshot.forEach(doc => {
            const data = doc.data();
            data.id = doc.id;
            departmentList.push(data);
        });
        window.dispatchEvent(new CustomEvent('ldDepartmentsUpdated', { detail: { departments: departmentList } }));
    });
}

/**
 * Create a new learning module / course document in Firestore
 */
export async function createCourse(courseData) {
    try {
        const docRef = await addDoc(collection(db, 'courses'), {
            ...courseData,
            createdBy: currentUser.uid,
            createdAt: serverTimestamp()
        });
        showToast(`Course: ${courseData.title} created successfully!`, "success");
        return docRef.id;
    } catch (e) {
        showToast("Failed to create course: " + e.message, "error");
    }
}

/**
 * Assign Target Role to employee
 */
export async function assignTargetRole(employeeUid, targetRole) {
    try {
        const userDocRef = doc(db, 'users', employeeUid);
        await updateDoc(userDocRef, {
            targetRole: targetRole,
            updatedAt: serverTimestamp()
        });
        showToast("Successfully assigned target role.", "success");
    } catch (e) {
        showToast("Assignment failed: " + e.message, "error");
    }
}

export async function ldRegisterUser(name, email, password, role, department = 'engineering') {
    const firebaseConfig = {
        apiKey:            "AIzaSyA2kCZn62srx56uBgPOcSlwURkAZZiYryk",
        authDomain:        "skillos-bcf53.firebaseapp.com",
        projectId:         "skillos-bcf53",
        storageBucket:     "skillos-bcf53.firebasestorage.app",
        messagingSenderId: "640690397557",
        appId:             "1:640690397557:web:fbc483917807ed2058b33c",
        measurementId:     "G-Y5BFP62L3M"
    };

    const tempAppName = `TempApp-${Date.now()}`;
    const tempApp = initializeApp(firebaseConfig, tempAppName);
    const tempAuth = getAuth(tempApp);

    try {
        const cred = await createUserWithEmailAndPassword(tempAuth, email, password);
        const newUid = cred.user.uid;

        // Save profile structure in firestore using the newly created user's Firestore instance
        const tempDb = getFirestore(tempApp);
        const profileRef = doc(tempDb, 'users', newUid);
        const profile = {
            uid: newUid,
            name: name,
            email: email,
            role: role,
            department: department,
            skills: [],
            certifications: [],
            targetRole: '',
            learningProgress: 0,
            avatarColor: '#10b981',
            tempPassword: password,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
        };
        await setDoc(profileRef, profile);

        // Perform signout only after the document is successfully written
        await signOut(tempAuth);

        await deleteApp(tempApp);
        return newUid;
    } catch (err) {
        try {
            await deleteApp(tempApp);
        } catch (cleanupErr) {}
        throw err;
    }
}

export async function ldDeleteUser(uid) {
    try {
        const userDocRef = doc(db, 'users', uid);
        const snap = await getDoc(userDocRef);
        if (snap.exists() && (snap.data().role === 'ceo' || snap.data().role === 'chro' || snap.data().role === 'admin')) {
            showToast("⛔ Access Denied: CEO, CHRO or Administrator accounts cannot be deleted.", "error");
            return;
        }
        await deleteDoc(userDocRef);
        showToast("Successfully deleted user profile from organization directory.", "success");
    } catch (e) {
        showToast("Failed to delete user profile: " + e.message, "error");
    }
}

export { currentUser, ldUserData, employeeList };
