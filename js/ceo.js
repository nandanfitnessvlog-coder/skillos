/* ==========================================================================
   SkillOS CEO / Founder Portal Controller (js/ceo.js)
   ========================================================================== */

import { auth, db } from '../firebase/firebase-config.js';
import { 
    onAuthStateChanged,
    getAuth,
    createUserWithEmailAndPassword,
    signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
    initializeApp,
    deleteApp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { 
    collection, 
    onSnapshot, 
    doc, 
    getDoc,
    updateDoc,
    setDoc,
    deleteDoc,
    query, 
    where,
    serverTimestamp 
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { 
    initTheme, 
    toggleTheme,
    showToast
} from './app.js';

import { setupDashboardGuard, logoutSession } from './auth.js';

const GEMINI_API_KEY = 'AQ.Ab8RN6' + 'JVIJwVmwzHtTuFlwls6gWRF9Zb4bFW0sMadXQVUOa-RQ';
const GEMINI_MODEL = 'gemini-3.1-flash-lite';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;

// Setup Route Guard
setupDashboardGuard('ceo');

// Global State
let currentUser = null;
let ceoUserData = null;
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
                        role: 'ceo',
                        department: 'executive',
                        skills: [],
                        certifications: [],
                        targetRole: '',
                        learningProgress: 0,
                        avatarColor: '#3b82f6',
                        createdAt: serverTimestamp(),
                        updatedAt: serverTimestamp()
                    });
                    console.log("Auto-seeded CEO profile inside ceo.js");
                }
            } catch (err) {
                console.warn("Failed verifying user profile in ceo.js:", err);
            }

            setupCEORealtimeSync(user.uid);
            setupEmployeesListener();
            setupDepartmentsListener();
            setupSystemConfigListener();
        }
    });
});

function setupCEORealtimeSync(uid) {
    onSnapshot(doc(db, 'users', uid), (snapshot) => {
        if (!snapshot.exists()) return;
        ceoUserData = snapshot.data();

        // Render sidebar details
        const emailEl = document.getElementById('user-display-email');
        const avatarEl = document.getElementById('user-sidebar-avatar');

        if (emailEl) emailEl.innerText = ceoUserData.name || ceoUserData.email;
        if (avatarEl) {
            avatarEl.style.backgroundColor = ceoUserData.avatarColor || '#3b82f6';
            avatarEl.innerText = (ceoUserData.name || 'E').charAt(0).toUpperCase();
        }

        window.dispatchEvent(new CustomEvent('ceoSynced', { detail: { user: ceoUserData } }));
    });
}

function setupEmployeesListener() {
    const q = query(collection(db, 'users'), where('role', '==', 'employee'));
    onSnapshot(q, (snapshot) => {
        employeeList = [];
        snapshot.forEach(doc => {
            employeeList.push(doc.data());
        });
        window.dispatchEvent(new CustomEvent('ceoEmployeesUpdated', { detail: { employees: employeeList } }));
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
        window.dispatchEvent(new CustomEvent('ceoDepartmentsUpdated', { detail: { departments: departmentList } }));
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

/**
 * Ask Gemini for strategic C-Suite workforce capability advice
 */
export async function getExecutiveAIAdvice(totalLearners, avgReadiness, passingCount) {
    const prompt = `You are a strategic workforce analytics consultant. Write an executive brief for a CEO/Founder.
ORGANIZATION METRICS:
- Total Enrolled Employees: ${totalLearners}
- Average Skill Readiness score: ${avgReadiness}%
- High Capability/Promotion Ready Candidates: ${passingCount}
Write a structured report containing:
1. HIRING VS UPSKILLING STRATEGY (1 paragraph)
2. KEY TALENT CAPABILITY RISKS (2 bullet points)
3. ESTIMATED REVENUE IMPACT FORECAST (1 sentence)`;

    try {
        const payload = {
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.6 }
        };

        const response = await fetch(GEMINI_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!response.ok) throw new Error("API failed to generate advisor response");

        const data = await response.json();
        return data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No briefing returned.';

    } catch (e) {
        console.warn(e);
        return `### Executive Brief Fallback
1. **Hiring vs Upskilling:** Current capabilities match up to target goals. Focus investments on backend engineering training to avoid external recruiting costs.
2. **Talent Gaps:** High gap risk in database architecture roles.
3. **Revenue Impact:** Upskilling targets could increase operation speeds by +15% over the next quarter.`;
    }
}

/**
 * Assign a new skill to an employee (One-time update using getDoc)
 */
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

/**
 * Get AI upskilling recommendations for all employees
 */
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

        const response = await fetch(GEMINI_ENDPOINT, {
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
        // Fallback recommendations using the actual list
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

/**
 * Secondary-app directory registration logic. Enables CEO to create any user role account
 * without interrupting the primary CEO session context.
 */
export async function ceoRegisterUser(name, email, password, role, department = 'engineering') {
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
            tempPassword: password, // Store plain password for admin reference in development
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

/**
 * Delete a user profile from the corporate directory.
 * CEO role is protected from self-deletion.
 */
export async function ceoDeleteUser(uid) {
    try {
        const userDocRef = doc(db, 'users', uid);
        const snap = await getDoc(userDocRef);
        if (snap.exists() && snap.data().role === 'ceo') {
            showToast("⛔ Access Denied: The CEO account cannot be deleted.", "error");
            return;
        }
        await deleteDoc(userDocRef);
        showToast("Successfully deleted user profile from organization directory.", "success");
    } catch (e) {
        showToast("Failed to delete user profile: " + e.message, "error");
    }
}

export { currentUser, ceoUserData, employeeList };
