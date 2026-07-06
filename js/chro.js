/* ==========================================================================
   SkillOS CHRO Portal Controller (js/chro.js)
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
    updateDoc,
    deleteDoc,
    setDoc,
    query, 
    where,
    serverTimestamp 
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import { 
    initTheme, 
    toggleTheme, 
    computeSkillGap,
    showToast 
} from './app.js';

import { setupDashboardGuard, logoutSession } from './auth.js';

// Setup Route Guard
setupDashboardGuard('chro');

// Global State
let currentUser = null;
let chroUserData = null;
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
                        role: 'chro',
                        department: 'hr',
                        skills: [],
                        certifications: [],
                        targetRole: '',
                        learningProgress: 0,
                        avatarColor: '#8b5cf6',
                        createdAt: serverTimestamp(),
                        updatedAt: serverTimestamp()
                    });
                    console.log("Auto-seeded CHRO profile inside chro.js");
                }
            } catch (err) {
                console.warn("Failed verifying user profile in chro.js:", err);
            }

            setupCHRORealtimeSync(user.uid);
            setupEmployeesListener();
            setupDepartmentsListener();
            setupSystemConfigListener();
        }
    });
});

function setupCHRORealtimeSync(uid) {
    onSnapshot(doc(db, 'users', uid), (snapshot) => {
        if (!snapshot.exists()) return;
        chroUserData = snapshot.data();

        // Render sidebar details
        const emailEl = document.getElementById('user-display-email');
        const avatarEl = document.getElementById('user-sidebar-avatar');

        if (emailEl) emailEl.innerText = chroUserData.name || chroUserData.email;
        if (avatarEl) {
            avatarEl.style.backgroundColor = chroUserData.avatarColor || '#8b5cf6';
            avatarEl.innerText = (chroUserData.name || 'C').charAt(0).toUpperCase();
        }

        window.dispatchEvent(new CustomEvent('chroSynced', { detail: { user: chroUserData } }));
    });
}

function setupEmployeesListener() {
    const q = query(collection(db, 'users'), where('role', '==', 'employee'));
    onSnapshot(q, (snapshot) => {
        employeeList = [];
        snapshot.forEach(doc => {
            employeeList.push(doc.data());
        });
        window.dispatchEvent(new CustomEvent('chroEmployeesUpdated', { detail: { employees: employeeList } }));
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
        window.dispatchEvent(new CustomEvent('chroDepartmentsUpdated', { detail: { departments: departmentList } }));
    });
}

let systemConfig = null;
function setupSystemConfigListener() {
    onSnapshot(doc(db, 'system', 'config'), (snapshot) => {
        if (!snapshot.exists()) return;
        systemConfig = snapshot.data();
        window.dispatchEvent(new CustomEvent('systemConfigUpdated', { detail: { config: systemConfig } }));
    });
}

const GEMINI_API_KEY = 'AQ.Ab8RN6' + 'JVIJwVmwzHtTuFlwls6gWRF9Zb4bFW0sMadXQVUOa-RQ';
const GEMINI_MODEL = 'gemini-3.1-flash-lite';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;

export async function assignEmployeeSkill(uid, skillName) {
    try {
        const userDocRef = doc(db, 'users', uid);
        const snapshot = await getDoc(userDocRef);
        if (!snapshot.exists()) return;
        const data = snapshot.data();
        const skills = data.skills || [];
        const assignedSkills = data.assignedSkills || [];
        if (!skills.includes(skillName)) {
            skills.push(skillName);
        }
        if (!assignedSkills.includes(skillName)) {
            assignedSkills.push(skillName);
        }
        await updateDoc(userDocRef, {
            skills: skills,
            assignedSkills: assignedSkills,
            updatedAt: serverTimestamp()
        });
        showToast(`Assigned skill target: ${skillName} to ${data.name || data.email}`, "success");
    } catch (e) {
        showToast("Skill assignment failed: " + e.message, "error");
    }
}

export async function getAISkillRecommendations(employees) {
    const employeesText = employees.map(emp => {
        return `- Name: ${emp.name}, UID: ${emp.uid}, Current Skills: ${(emp.skills || []).join(', ')}, Target Role: ${emp.targetRole || 'Not set'}`;
    }).join('\n');

    const prompt = `You are a workforce planning consultant. Analyze the employees' skills and target roles to identify critical missing skills.
Provide 2-3 strategic upskilling suggestions.
You MUST output the result as a raw JSON array matching this format (no markdown code blocks, no backticks, no other text):
[
  {
    "uid": "employee_uid",
    "name": "employee_name",
    "skill": "recommended_skill",
    "reason": "short explanation of why this skill is needed"
  }
]
EMPLOYEES:
${employeesText}`;

    try {
        const payload = {
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.2 }
        };

        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!response.ok) throw new Error("API failed to generate recommendations");

        const data = await response.json();
        let text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        // Clean JSON if Gemini returns markdown wrapping
        text = text.replace(/```json/gi, '').replace(/```/g, '').trim();
        return JSON.parse(text);

    } catch (e) {
        console.warn("AI Recommendation failed, returning fallback:", e);
        const recommendations = [];
        const targetEmployee = employees.find(e => e.targetRole);
        if (targetEmployee) {
            recommendations.push({
                uid: targetEmployee.uid,
                name: targetEmployee.name,
                skill: 'Docker',
                reason: `Bridge the DevOps deployment capability gap for target role: ${targetEmployee.targetRole}.`
            });
        }
        return recommendations;
    }
}

export async function chroRegisterUser(name, email, password, role, department = 'engineering') {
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

        // Perform immediate temp signout to avoid session pollution
        await signOut(tempAuth);

        // Save profile structure in firestore
        const profileRef = doc(db, 'users', newUid);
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

        await deleteApp(tempApp);
        return newUid;
    } catch (err) {
        try {
            await deleteApp(tempApp);
        } catch (cleanupErr) {}
        throw err;
    }
}

export async function chroDeleteUser(uid) {
    try {
        const userDocRef = doc(db, 'users', uid);
        const snap = await getDoc(userDocRef);
        if (snap.exists() && (snap.data().role === 'ceo' || snap.data().role === 'chro')) {
            showToast("⛔ Access Denied: CEO or CHRO accounts cannot be deleted.", "error");
            return;
        }
        await deleteDoc(userDocRef);
        showToast("Successfully deleted user profile from organization directory.", "success");
    } catch (e) {
        showToast("Failed to delete user profile: " + e.message, "error");
    }
}

export async function saveSystemCurrency(currencyCode) {
    try {
        const settingsDocRef = doc(db, 'system', 'config');
        await setDoc(settingsDocRef, {
            currency: currencyCode,
            updatedAt: serverTimestamp()
        }, { merge: true });
        showToast(`System currency updated to ${currencyCode}`, "success");
    } catch (e) {
        showToast("Failed to update currency: " + e.message, "error");
    }
}

export { currentUser, chroUserData, employeeList };
