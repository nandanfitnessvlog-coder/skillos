/* ==========================================================================
   SkillOS Team Lead Portal Controller (js/teamlead.js)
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
setupDashboardGuard('teamlead');

// Global State
let currentUser = null;
let leadUserData = null;
let teamMembers = [];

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
                        role: 'teamlead',
                        department: 'engineering',
                        skills: [],
                        certifications: [],
                        targetRole: '',
                        learningProgress: 0,
                        avatarColor: '#f59e0b',
                        createdAt: serverTimestamp(),
                        updatedAt: serverTimestamp()
                    });
                    console.log("Auto-seeded Team Lead profile inside teamlead.js");
                }
            } catch (err) {
                console.warn("Failed verifying user profile in teamlead.js:", err);
            }

            setupLeadRealtimeSync(user.uid);
        }
    });
});

function setupLeadRealtimeSync(uid) {
    onSnapshot(doc(db, 'users', uid), (snapshot) => {
        if (!snapshot.exists()) return;
        leadUserData = snapshot.data();

        // Render sidebar details
        const emailEl = document.getElementById('user-display-email');
        const avatarEl = document.getElementById('user-sidebar-avatar');

        if (emailEl) emailEl.innerText = leadUserData.name || leadUserData.email;
        if (avatarEl) {
            avatarEl.style.backgroundColor = leadUserData.avatarColor || '#f59e0b';
            avatarEl.innerText = (leadUserData.name || 'T').charAt(0).toUpperCase();
        }

        // Fetch team members matching current manager ID
        setupTeamListener(leadUserData.uid);

        window.dispatchEvent(new CustomEvent('leadSynced', { detail: { user: leadUserData } }));
    });
}

/**
 * Sync matching manager employees list
 */
function setupTeamListener(managerId) {
    const q = query(
        collection(db, 'users'), 
        where('managerId', '==', managerId)
    );
    onSnapshot(q, (snapshot) => {
        teamMembers = [];
        snapshot.forEach(doc => {
            teamMembers.push(doc.data());
        });
        window.dispatchEvent(new CustomEvent('teamUpdated', { detail: { members: teamMembers } }));
    });
}

/**
 * Recommend a skill or update assigned skills array directly
 */
export async function assignTeamSkill(uid, skillName) {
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
        showToast(`Assigned skill: ${skillName} successfully!`, "success");
    } catch (e) {
        showToast("Skill assignment failed: " + e.message, "error");
    }
}

export async function addEmployeeToTeam(employeeUid, managerUid, department) {
    try {
        const userDocRef = doc(db, 'users', employeeUid);
        await updateDoc(userDocRef, {
            managerId: managerUid,
            department: department,
            updatedAt: serverTimestamp()
        });
        showToast("Employee added to your team successfully.", "success");
    } catch (e) {
        showToast("Failed to add employee: " + e.message, "error");
    }
}

export async function removeEmployeeFromTeam(employeeUid) {
    try {
        const userDocRef = doc(db, 'users', employeeUid);
        await updateDoc(userDocRef, {
            managerId: '',
            updatedAt: serverTimestamp()
        });
        showToast("Employee removed from your team successfully.", "success");
    } catch (e) {
        showToast("Failed to remove employee: " + e.message, "error");
    }
}

export { currentUser, leadUserData, teamMembers };
