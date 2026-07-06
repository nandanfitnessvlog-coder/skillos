/* ==========================================================================
   SkillOS Employee Portal Controller (js/employee.js)
   ========================================================================== */

import { auth, db } from '../firebase/firebase-config.js';
import { 
    onAuthStateChanged 
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { 
    doc, 
    onSnapshot, 
    updateDoc, 
    setDoc, 
    getDoc,
    collection, 
    addDoc, 
    serverTimestamp 
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { 
    initTheme, 
    toggleTheme, 
    showToast, 
    computeSkillGap, 
    stringToColor, 
    ROLE_SKILLS_MAP 
} from './app.js';

import { 
    initCoach, 
    sendMessage, 
    generateAIRoadmap 
} from './ai-coach.js';

import { setupDashboardGuard, logoutSession } from './auth.js';

// Setup Route Guard
setupDashboardGuard('employee');

// Global State
let currentUser = null;
let userData = null;
let activeRoadmap = null;

// Initialize common elements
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

    // Connect to authentication state
    onAuthStateChanged(auth, async (user) => {
        if (user) {
            currentUser = user;
            
            // Check if profile exists, otherwise auto-create fallback to satisfy rules
            const userDocRef = doc(db, 'users', user.uid);
            try {
                const userDoc = await getDoc(userDocRef);
                if (!userDoc.exists()) {
                    await setDoc(userDocRef, {
                        uid: user.uid,
                        name: user.email.split('@')[0],
                        email: user.email,
                        role: 'employee',
                        department: 'general',
                        skills: [],
                        certifications: [],
                        targetRole: '',
                        learningProgress: 0,
                        createdAt: new Date()
                    });
                    console.log("Auto-seeded user profile inside employee.js");
                }
            } catch (err) {
                console.warn("Failed verifying user profile in employee.js:", err);
            }

            setupProfileRealtimeSync(user.uid);
        }
    });
});

/**
 * Sync profile details in real time
 */
function setupProfileRealtimeSync(uid) {
    const userDocRef = doc(db, 'users', uid);
    onSnapshot(userDocRef, async (snapshot) => {
        if (!snapshot.exists()) return;
        userData = snapshot.data();
        
        // Render common sidebar footer user details
        const emailEl = document.getElementById('user-display-email');
        const roleEl = document.getElementById('user-display-role');
        const avatarEl = document.getElementById('user-sidebar-avatar');

        if (emailEl) emailEl.innerText = userData.name || userData.email;
        if (roleEl) roleEl.innerText = (userData.role || 'employee').toUpperCase();
        if (avatarEl) {
            avatarEl.style.backgroundColor = userData.avatarColor || '#10b981';
            avatarEl.innerText = (userData.name || 'U').charAt(0).toUpperCase();
        }

        // Fetch user's current roadmap if target role exists
        if (userData.targetRole) {
            await loadOrCreateRoadmap(uid, userData.targetRole);
        }

        // Dispatch customized page initializations
        window.dispatchEvent(new CustomEvent('profileSynced', { detail: { user: userData, roadmap: activeRoadmap } }));
    });
}

/**
 * Load roadmap from Firestore or query Gemini AI to generate one
 */
async function loadOrCreateRoadmap(uid, targetRole) {
    const roadmapDocRef = doc(db, 'career_paths', uid);
    try {
        const docSnap = await getDoc(roadmapDocRef);
        if (docSnap.exists() && docSnap.data().targetRole === targetRole) {
            activeRoadmap = docSnap.data();
        } else {
            showToast("Structuring learning roadmap via Gemini AI...", "info");
            const generated = await generateAIRoadmap(userData.skills || [], targetRole, userData.careerGoal || 'Upskill');
            generated.uid = uid;
            generated.updatedAt = new Date();
            
            // Save to Firestore
            await setDoc(roadmapDocRef, generated);
            activeRoadmap = generated;
            showToast("AI Roadmap generated successfully!", "success");
        }
    } catch (err) {
        console.error("Roadmap sync error:", err);
    }
}

/**
 * Update the user's career roadmap in Firestore
 */
export async function updateRoadmap(roadmap) {
    if (!currentUser) return;
    try {
        const roadmapDocRef = doc(db, 'career_paths', currentUser.uid);
        await updateDoc(roadmapDocRef, roadmap);
        activeRoadmap = roadmap;
    } catch (e) {
        console.error("Failed to update roadmap in database:", e);
    }
}

/**
 * Save user profile updates
 */
export async function updateProfile(fields) {
    if (!currentUser) return;
    try {
        const userDocRef = doc(db, 'users', currentUser.uid);
        await updateDoc(userDocRef, {
            ...fields,
            updatedAt: serverTimestamp()
        });
        showToast("Profile details updated successfully.", "success");
    } catch (e) {
        showToast("Failed to update profile: " + e.message, "error");
    }
}

/**
 * Save progress updates for courses
 */
export async function saveModuleProgress(courseProgress) {
    if (!currentUser) return;
    try {
        const progressDocRef = doc(db, 'learning_progress', currentUser.uid);
        await setDoc(progressDocRef, {
            uid: currentUser.uid,
            ...courseProgress,
            updatedAt: serverTimestamp()
        }, { merge: true });
    } catch (e) {
        console.error("Failed to update progress:", e);
    }
}

/**
 * Retrieve progress logs
 */
export async function getProgressLogs() {
    if (!currentUser) return null;
    const progressDocRef = doc(db, 'learning_progress', currentUser.uid);
    const snap = await getDoc(progressDocRef);
    return snap.exists() ? snap.data() : { completedTopics: [], quizScores: {}, assessmentScore: 0 };
}

/**
 * Issue Course Certification
 */
export async function issueCertificate(skillName) {
    if (!currentUser) return;
    try {
        const certColRef = collection(db, 'certificates');
        const cert = {
            uid: currentUser.uid,
            userName: userData.name,
            skillName: skillName,
            status: 'Approved',
            issuedAt: new Date(),
            type: 'quiz'
        };
        await addDoc(certColRef, cert);
        showToast(`Congratulations! Certificate issued for: ${skillName}`, "success");
    } catch (e) {
        console.error("Certificate error:", e);
    }
}

/**
 * Complete upskilling task and acquire assigned skill
 */
export async function acquireAssignedSkill(skillName) {
    if (!currentUser) return;
    try {
        const userDocRef = doc(db, 'users', currentUser.uid);
        const snapshot = await getDoc(userDocRef);
        if (!snapshot.exists()) return;
        const data = snapshot.data();
        const skills = data.skills || [];
        const assignedSkills = data.assignedSkills || [];
        
        // Add to skills
        if (!skills.includes(skillName)) {
            skills.push(skillName);
        }
        
        // Remove from assignedSkills
        const newAssigned = assignedSkills.filter(s => s !== skillName);
        
        await updateDoc(userDocRef, {
            skills: skills,
            assignedSkills: newAssigned,
            updatedAt: serverTimestamp()
        });
        showToast(`Congratulations! Skill ${skillName} acquired. Task completed!`, "success");
    } catch (e) {
        showToast("Failed to complete task: " + e.message, "error");
    }
}

export { currentUser, userData, activeRoadmap };
