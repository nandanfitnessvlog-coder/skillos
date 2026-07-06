/* ==========================================================================
   SkillOS Admin Portal Controller (js/admin.js)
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
    updateDoc, 
    deleteDoc, 
    getDocs, 
    getDoc,
    setDoc,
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

// Setup Route Guard
setupDashboardGuard('admin');

// Global State
let currentUser = null;
let adminUserData = null;
let allUsers = [];
let allCourses = [];
let allDepartments = [];
let allEmployees = [];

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
                        role: 'admin',
                        department: 'hr',
                        skills: [],
                        certifications: [],
                        targetRole: '',
                        learningProgress: 0,
                        avatarColor: '#ef4444',
                        createdAt: serverTimestamp(),
                        updatedAt: serverTimestamp()
                    });
                    console.log("Auto-seeded admin profile inside admin.js");
                }
            } catch (err) {
                console.warn("Failed verifying user profile in admin.js:", err);
            }

            setupAdminRealtimeSync(user.uid);
            setupUsersListener();
            setupEmployeesListener();
            setupCoursesListener();
            setupDepartmentsListener();
            setupSystemConfigListener();
        }
    });
});

function setupAdminRealtimeSync(uid) {
    onSnapshot(doc(db, 'users', uid), (snapshot) => {
        if (!snapshot.exists()) return;
        adminUserData = snapshot.data();

        // Render sidebar details
        const emailEl = document.getElementById('user-display-email');
        const avatarEl = document.getElementById('user-sidebar-avatar');

        if (emailEl) emailEl.innerText = adminUserData.name || adminUserData.email;
        if (avatarEl) {
            avatarEl.style.backgroundColor = adminUserData.avatarColor || '#ef4444';
            avatarEl.innerText = (adminUserData.name || 'A').charAt(0).toUpperCase();
        }

        window.dispatchEvent(new CustomEvent('adminSynced', { detail: { user: adminUserData } }));
    });
}

/**
 * Fetch all users in real time
 */
function setupUsersListener() {
    onSnapshot(collection(db, 'users'), (snapshot) => {
        allUsers = [];
        snapshot.forEach(doc => {
            allUsers.push(doc.data());
        });
        window.dispatchEvent(new CustomEvent('allUsersUpdated', { detail: { users: allUsers } }));
    });
}

/**
 * Fetch only employees in real time (for skill assignment)
 */
function setupEmployeesListener() {
    const q = query(collection(db, 'users'), where('role', '==', 'employee'));
    onSnapshot(q, (snapshot) => {
        allEmployees = [];
        snapshot.forEach(doc => {
            allEmployees.push(doc.data());
        });
        window.dispatchEvent(new CustomEvent('allEmployeesUpdated', { detail: { employees: allEmployees } }));
    });
}

/**
 * Fetch all courses in real time
 */
function setupCoursesListener() {
    onSnapshot(collection(db, 'courses'), (snapshot) => {
        allCourses = [];
        snapshot.forEach(doc => {
            const data = doc.data();
            data.id = doc.id;
            allCourses.push(data);
        });
        window.dispatchEvent(new CustomEvent('allCoursesUpdated', { detail: { courses: allCourses } }));
    });
}

/**
 * Fetch all departments in real time
 */
function setupDepartmentsListener() {
    onSnapshot(collection(db, 'departments'), (snapshot) => {
        allDepartments = [];
        snapshot.forEach(doc => {
            const data = doc.data();
            data.id = doc.id;
            allDepartments.push(data);
        });
        window.dispatchEvent(new CustomEvent('allDepartmentsUpdated', { detail: { departments: allDepartments } }));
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

/**
 * Update user role & department
 * Protected: CEO and CHRO roles cannot be assigned or modified by admin
 */
export async function updateUserRoleDept(uid, role, dept, managerId = '') {
    // Guard: block protected roles at the backend level
    const PROTECTED_ROLES = ['ceo', 'chro'];
    if (PROTECTED_ROLES.includes(role)) {
        showToast("⛔ CEO and CHRO roles are protected and cannot be assigned by Admin.", "error");
        return;
    }
    try {
        const userDocRef = doc(db, 'users', uid);
        // Also guard against modifying existing CEO/CHRO accounts
        const snap = await getDoc(userDocRef);
        if (snap.exists() && PROTECTED_ROLES.includes(snap.data().role)) {
            showToast("⛔ This account holds a protected executive role and cannot be modified.", "error");
            return;
        }
        await updateDoc(userDocRef, {
            role: role,
            department: dept,
            managerId: managerId,
            updatedAt: serverTimestamp()
        });
        showToast("User account updated successfully.", "success");
    } catch (e) {
        showToast("Failed to update user: " + e.message, "error");
    }
}

/**
 * Delete a user from database
 */
export async function deleteUserAccount(uid) {
    try {
        const userDocRef = doc(db, 'users', uid);
        await deleteDoc(userDocRef);
        showToast("Successfully deleted user profile.", "success");
    } catch (e) {
        showToast("Failed to delete user: " + e.message, "error");
    }
}

/**
 * Delete a Course Curriculum
 */
export async function deleteCourse(id) {
    try {
        const courseDocRef = doc(db, 'courses', id);
        await deleteDoc(courseDocRef);
        showToast("Course deleted successfully.", "success");
    } catch (e) {
        showToast("Failed to delete course: " + e.message, "error");
    }
}

/**
 * Modify System configurations
 */
export async function saveSystemSettings(settings) {
    try {
        const settingsDocRef = doc(db, 'system', 'config');
        await setDoc(settingsDocRef, {
            ...settings,
            updatedAt: serverTimestamp()
        }, { merge: true });
        showToast("System configurations saved successfully.", "success");
    } catch (e) {
        showToast("Failed to save settings: " + e.message, "error");
    }
}

/**
 * Create a new department
 */
export async function createDepartment(id, name, multiplier) {
    try {
        const docRef = doc(db, 'departments', id);
        await setDoc(docRef, {
            name: name,
            multiplier: Number(multiplier),
            createdAt: serverTimestamp()
        });
        showToast("Department created successfully.", "success");
    } catch (e) {
        showToast("Failed to create department: " + e.message, "error");
    }
}

/**
 * Delete a department
 */
export async function deleteDepartment(id) {
    try {
        const docRef = doc(db, 'departments', id);
        await deleteDoc(docRef);
        showToast("Department deleted successfully.", "success");
    } catch (e) {
        showToast("Failed to delete department: " + e.message, "error");
    }
}

/**
 * Assign a skill to an employee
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
        showToast(`Assigned skill: ${skillName} to ${data.name || data.email}`, "success");
    } catch (e) {
        showToast("Skill assignment failed: " + e.message, "error");
    }
}

const GEMINI_API_KEY_ADMIN = 'AQ.Ab8RN6' + 'JVIJwVmwzHtTuFlwls6gWRF9Zb4bFW0sMadXQVUOa-RQ';
const GEMINI_MODEL_ADMIN = 'gemini-3.1-flash-lite';

/**
 * Get AI upskilling recommendations for employees
 */
export async function getAdminAISkillRecommendations(employees) {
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

        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL_ADMIN}:generateContent?key=${GEMINI_API_KEY_ADMIN}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!response.ok) throw new Error("API failed to generate recommendations");

        const data = await response.json();
        let text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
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

/**
 * Sandboxed registration logic for System Administrator to add personnel
 */
export async function adminRegisterUser(name, email, password, role, department) {
    const firebaseConfig = {
        apiKey:            "AIzaSyA2kCZn62srx56uBgPOcSlwURkAZZiYryk",
        authDomain:        "skillos-bcf53.firebaseapp.com",
        projectId:         "skillos-bcf53",
        storageBucket:     "skillos-bcf53.firebasestorage.app",
        messagingSenderId: "640690397557",
        appId:             "1:640690397557:web:fbc483917807ed2058b33c",
        measurementId:     "G-Y5BFP62L3M"
    };

    const tempAppName = `TempAppAdmin-${Date.now()}`;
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
            avatarColor: '#3b82f6',
            tempPassword: password, // Store plain password for reference in development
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

export async function createTeam(name, leaderId, department) {
    const id = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    try {
        const docRef = doc(db, 'departments', id);
        await setDoc(docRef, {
            name: name,
            multiplier: 750,
            managerId: leaderId,
            isTeam: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
        });

        // Link managerId on the team lead profile if set
        if (leaderId) {
            const userDocRef = doc(db, 'users', leaderId);
            await updateDoc(userDocRef, {
                role: 'teamlead',
                department: id,
                updatedAt: serverTimestamp()
            });
        }

        showToast(`Team: ${name} created successfully!`, "success");
        return id;
    } catch (e) {
        showToast("Failed to create team: " + e.message, "error");
    }
}

export async function deleteTeam(teamId) {
    try {
        await deleteDoc(doc(db, 'departments', teamId));
        showToast("Team deleted successfully.", "success");
    } catch (e) {
        showToast("Failed to delete team: " + e.message, "error");
    }
}

export { currentUser, adminUserData, allUsers, allCourses, allDepartments, allEmployees };
