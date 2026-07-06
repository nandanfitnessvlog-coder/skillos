/* ==========================================================================
   SkillOS Workspace Dashboard Controller (dashboard.js)
   Protects workspace access, syncs Firestore data, handles Profile management,
   calculates Skill Gaps, generates Career Paths, and connects the AI Coach.
   ========================================================================== */

import { auth, db } from './firebase/firebase-config.js';
import { 
    onAuthStateChanged, 
    signOut 
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { 
    doc, 
    onSnapshot, 
    updateDoc, 
    setDoc,
    collection, 
    getDocs, 
    query, 
    where 
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { 
    initTheme, 
    toggleTheme, 
    showToast, 
    SKILL_LIBRARY, 
    ROLE_SKILLS_MAP, 
    CAREER_PATHS, 
    stringToColor, 
    timeAgo, 
    computeSkillGap 
} from './js/app.js';

import { 
    initCoach, 
    sendMessage, 
    loadChatHistory, 
    clearChat, 
    QUICK_CHIPS, 
    renderMarkdown 
} from './js/ai-coach.js';

document.addEventListener('DOMContentLoaded', () => {
    // -----------------------------------------------------------------------
    // Custom Confirmation Modal Helper
    // -----------------------------------------------------------------------
    function showCustomConfirm(title, message, onConfirm) {
        const modal = document.getElementById('confirm-modal');
        const modalTitle = document.getElementById('confirm-modal-title');
        const modalText = document.getElementById('confirm-modal-text');
        const btnCancel = document.getElementById('confirm-modal-cancel');
        const btnOk = document.getElementById('confirm-modal-ok');

        if (!modal) return;

        modalTitle.innerText = title;
        modalText.innerText = message;
        modal.style.display = 'flex';

        // Clear listeners using clone Node
        const newCancel = btnCancel.cloneNode(true);
        const newOk = btnOk.cloneNode(true);
        btnCancel.parentNode.replaceChild(newCancel, btnCancel);
        btnOk.parentNode.replaceChild(newOk, btnOk);

        newCancel.addEventListener('click', () => {
            modal.style.display = 'none';
        });

        newOk.addEventListener('click', () => {
            modal.style.display = 'none';
            if (onConfirm) onConfirm();
        });
    }

    // -----------------------------------------------------------------------
    // Initialize Theme
    // -----------------------------------------------------------------------
    const savedTheme = initTheme();
    const themeBtn = document.getElementById('btn-theme-toggle');
    if (themeBtn) {
        themeBtn.querySelector('i').className = savedTheme === 'dark-theme'
            ? 'fa-solid fa-moon'
            : 'fa-solid fa-sun';
    }

    // -----------------------------------------------------------------------
    // State Variables
    // -----------------------------------------------------------------------
    let currentUser = null;
    let currentUserData = null;
    let isEditingProfile = false;
    let tempSkillsList = [];
    let tempCertsList = [];
    let isOfflineDemo = false;
    let allDbUsers = [];
    let profileLoadTimeout = null;

    // Chart References
    let overviewChart = null;
    let gapRadarChart = null;
    let analyticsTrendChart = null;
    let analyticsRoiChart = null;

    // High fidelity sample user profiles matching database schema for offline fallback
    const sampleUsers = [
        {
            uid: 'alex_mercer',
            name: 'Alex Mercer',
            email: 'alex.mercer@company.com',
            role: 'employee',
            department: 'engineering',
            targetRole: 'Full Stack Developer',
            skills: ['JavaScript', 'React', 'REST APIs', 'Git', 'HTML/CSS', 'TypeScript'],
            certifications: ['AWS Solutions Architect Associate'],
            avatarColor: '#10b981',
            learningProgress: 75
        },
        {
            uid: 'sophia_chen',
            name: 'Sophia Chen',
            email: 'sophia.chen@company.com',
            role: 'employee',
            department: 'data',
            targetRole: 'Data Scientist',
            skills: ['SQL', 'Python', 'Excel Advanced', 'Tableau', 'Statistics', 'Pandas'],
            certifications: ['Google Data Analytics Certificate', 'Tableau Desktop Specialist'],
            avatarColor: '#6366f1',
            learningProgress: 60
        },
        {
            uid: 'marcus_brody',
            name: 'Marcus Brody',
            email: 'marcus.brody@company.com',
            role: 'manager',
            department: 'marketing',
            targetRole: 'Product Manager',
            skills: ['Salesforce', 'Negotiation', 'CRM', 'Presentation Skills', 'Content Strategy'],
            certifications: ['HubSpot Certified Specialist', 'Professional Scrum Master I'],
            avatarColor: '#f59e0b',
            learningProgress: 45
        },
        {
            uid: 'sarah_jenkins',
            name: 'Sarah Jenkins',
            email: 'sarah.jenkins@company.com',
            role: 'admin',
            department: 'hr',
            targetRole: 'CHRO / HR Leader',
            skills: ['Team Leadership', 'Coaching', 'Emotional Intelligence', 'Strategic Thinking', 'Conflict Resolution'],
            certifications: ['SHRM-CP Senior Professional', 'HRCI Senior Professional (SPHR)'],
            avatarColor: '#8b5cf6',
            learningProgress: 90
        }
    ];

    function switchToOfflineDemoMode() {
        if (isOfflineDemo) return;
        isOfflineDemo = true;
        console.log("Activating Offline Demo Mode...");

        // Update the Sync Status indicator to Offline Demo Mode (yellow)
        const mainSyncIndicator = document.getElementById('sync-indicator');
        if (mainSyncIndicator) {
            mainSyncIndicator.innerHTML = '<span class="status-dot pulsing" style="background-color: var(--warning);"></span><span class="status-text" style="color: var(--warning);">Offline Demo Mode</span>';
        }

        // Set simulated user context dynamically if not already populated
        if (!currentUserData) {
            if (!currentUser) {
                currentUser = {
                    uid: 'alex_mercer',
                    email: 'alex.mercer@company.com',
                    displayName: 'Alex Mercer'
                };
            }
            
            // Try to load cached profile from localStorage
            const savedLocalData = localStorage.getItem(`skillos-profile-${currentUser.uid}`);
            if (savedLocalData) {
                try {
                    currentUserData = JSON.parse(savedLocalData);
                    console.log("Restored profile from localStorage:", currentUserData);
                } catch (e) {
                    console.log("Failed to parse saved local profile:", e);
                }
            }

            if (!currentUserData) {
                // Check if the current email matches one of our sample users
                const matchedSample = sampleUsers.find(u => u.email === (currentUser.email || ''));
                if (matchedSample) {
                    currentUserData = { ...matchedSample, uid: currentUser.uid };
                } else {
                    // Fallback custom profile matching their logged-in details
                    currentUserData = {
                        uid: currentUser.uid || 'offline_user',
                        name: currentUser.displayName || currentUser.email.split('@')[0] || 'Offline User',
                        email: currentUser.email || 'offline@company.com',
                        role: 'employee',
                        department: 'engineering',
                        skills: [],
                        certifications: [],
                        targetRole: '',
                        learningProgress: 0,
                        avatarColor: '#10b981'
                    };
                }
            }
        }

        // Ensure the active user is present in sampleUsers to keep charts synced
        const exists = sampleUsers.some(u => u.uid === currentUserData.uid || u.email === currentUserData.email);
        if (!exists) {
            sampleUsers.push(currentUserData);
        }

        allDbUsers = [...sampleUsers];

        // Hydrate details
        tempSkillsList = [...(currentUserData.skills || [])];
        tempCertsList = [...(currentUserData.certifications || [])];

        // Update DOM profile identity
        if (profileNameDisplay) profileNameDisplay.innerText = currentUserData.name;
        if (profileEmailDisplay) profileEmailDisplay.innerText = currentUserData.email;
        if (profileDeptDisplay) profileDeptDisplay.innerText = capitalizeWord(currentUserData.department);
        if (profileRoleBadge) {
            profileRoleBadge.innerText = currentUserData.role.toUpperCase();
            profileRoleBadge.className = `profile-role-badge badge-${currentUserData.role}`;
        }

        // Sidebar footer info
        if (userDisplayEmail) userDisplayEmail.innerText = currentUserData.name;
        if (sidebarRoleText) sidebarRoleText.innerText = capitalizeWord(currentUserData.role);

        // Avatar styling
        const color = currentUserData.avatarColor || '#10b981';
        const initials = getInitials(currentUserData.name);
        if (profileAvatarDisplay) profileAvatarDisplay.style.background = color;
        if (profileAvatarInitials) profileAvatarInitials.innerText = initials;

        if (sidebarAvatar) {
            sidebarAvatar.style.display = 'none';
            const sidebarAvatarPlaceholder = document.createElement('div');
            sidebarAvatarPlaceholder.className = 'avatar avatar-initials';
            sidebarAvatarPlaceholder.style.cssText = `
                width: 40px;
                height: 40px;
                border-radius: 50%;
                background: ${color};
                display: flex;
                align-items: center;
                justify-content: center;
                color: white;
                font-size: 14px;
                font-weight: 600;
                border: 2px solid var(--primary);
            `;
            sidebarAvatarPlaceholder.innerText = initials;
            const parent = sidebarAvatar.parentNode;
            const existing = parent.querySelector('.avatar-initials');
            if (existing) existing.remove();
            parent.insertBefore(sidebarAvatarPlaceholder, sidebarAvatar);
        }

        // Sync static counters
        if (statSkillsCount) statSkillsCount.innerText = currentUserData.skills.length;
        if (statCertsCount) statCertsCount.innerText = currentUserData.certifications.length;

        // Render Skills & Certifications
        renderProfileSkillsCloud();
        renderProfileCerts();

        // Calculate Target Role Readiness
        updateTargetRoleReadiness(currentUserData);

        // Generate upskilling recommendations
        generateRecommendedResources(currentUserData.targetRole, currentUserData.skills || []);

        // Populate workforce wide data from sample users list
        recalculateWorkforceMetrics();

        // Re-draw charts
        initOverviewCharts();
        initAnalyticsCharts();
        refreshActiveTabContent();
        
        populateTrajectoryEmployees();

        showToast("Offline Demo Mode activated. Mock data loaded.", "warning");
    }

    // -----------------------------------------------------------------------
    // Element Refs
    // -----------------------------------------------------------------------
    const btnLogout = document.getElementById('btn-logout');
    const btnExportOverview = document.getElementById('btn-export-overview');
    const btnRefreshOverview = document.getElementById('btn-refresh-overview');
    const tabs = document.querySelectorAll('.menu-item');
    const sections = document.querySelectorAll('.tab-content');

    // Profile elements
    const profileNameDisplay = document.getElementById('profile-name-display');
    const profileEmailDisplay = document.getElementById('profile-email-display');
    const profileDeptDisplay = document.getElementById('profile-dept-display');
    const profileRoleBadge = document.getElementById('profile-role-badge');
    const profileAvatarDisplay = document.getElementById('profile-avatar-display');
    const profileAvatarInitials = document.getElementById('profile-avatar-initials');
    const userDisplayEmail = document.getElementById('user-display-email');
    const sidebarAvatar = document.querySelector('.sidebar-footer .avatar');
    const sidebarRoleText = document.querySelector('.sidebar-footer .user-role');

    const statSkillsCount = document.getElementById('stat-skills-count');
    const statCertsCount = document.getElementById('stat-certs-count');
    const statReadiness = document.getElementById('stat-readiness');
    const targetRoleDisplay = document.getElementById('target-role-display');
    const skillsTagCloud = document.getElementById('skills-tag-cloud');
    const certsListContainer = document.getElementById('certs-list');
    const skillsEmptyMsg = document.getElementById('skills-empty-msg');
    const certsEmptyMsg = document.getElementById('certs-empty-msg');

    const profileViewMode = document.getElementById('profile-view-mode');
    const profileEditMode = document.getElementById('profile-edit-mode');
    const btnEditProfile = document.getElementById('btn-edit-profile');
    const btnSaveProfile = document.getElementById('btn-save-profile');

    const editName = document.getElementById('edit-name');
    const editDepartment = document.getElementById('edit-department');
    const editTargetRole = document.getElementById('edit-target-role');

    const skillAddWrapper = document.getElementById('skill-add-wrapper');
    const skillSearchInput = document.getElementById('skill-search-input');
    const skillSuggestions = document.getElementById('skill-suggestions');
    const btnAddCert = document.getElementById('btn-add-cert');
    const certAddForm = document.getElementById('cert-add-form');
    const certInput = document.getElementById('cert-input');
    const btnSubmitCert = document.getElementById('btn-submit-cert');

    const progressRingCircle = document.getElementById('progress-ring-circle');
    const progressRingPct = document.getElementById('progress-ring-pct');
    const progressDetails = document.getElementById('progress-details');

    // AI Coach elements
    const formChat = document.getElementById('form-chat');
    const chatInput = document.getElementById('chat-input');
    const chatMessages = document.getElementById('chat-messages');
    const clearChatBtn = document.getElementById('btn-clear-chat');
    const quickChipsContainer = document.getElementById('quick-chips-container');

    // Career Path elements
    const cpEmployee = document.getElementById('cp-employee');
    const cpCurrentRole = document.getElementById('cp-current-role');
    const cpTargetRole = document.getElementById('cp-target-role');
    const btnGeneratePath = document.getElementById('btn-generate-path');
    const timelineContainer = document.getElementById('career-timeline');

    // Skill Gap elements
    const gapRoleSelect = document.getElementById('select-gap-role');

    // -----------------------------------------------------------------------
    // Authentication Redirect Guard & Sync
    // -----------------------------------------------------------------------
    let authTimeout = setTimeout(() => {
        console.log("Firebase Auth timeout - switching to Offline Demo Mode.");
        switchToOfflineDemoMode();
    }, 8000);

    onAuthStateChanged(auth, (user) => {
        clearTimeout(authTimeout);
        if (isOfflineDemo) return;

        if (!user) {
            const urlParams = new URLSearchParams(window.location.search);
            if (urlParams.get('demo') === 'true' || urlParams.get('offline') === 'true') {
                console.log("Offline Demo Mode forced via URL parameter.");
                switchToOfflineDemoMode();
            } else {
                window.location.href = 'index.html';
            }
        } else {
            currentUser = user;
            document.body.classList.remove('logged-out');
            document.body.classList.add('logged-in');
            
            // Start a timeout for document loading. If we don't get a snapshot within 8 seconds, switch to Offline Demo Mode.
            profileLoadTimeout = setTimeout(() => {
                if (!currentUserData && !isOfflineDemo) {
                    console.log("Firestore snapshot load timeout - switching to Offline Demo Mode.");
                    switchToOfflineDemoMode();
                }
            }, 8000);

            // Set up Realtime Profile Listener
            setupProfileListener(user.uid);
            
            // Set up Workforce-Wide Listeners
            setupWorkforceMetricsListener();
        }
    });

    // Logout Click Listener with Custom Confirm
    if (btnLogout) {
        btnLogout.addEventListener('click', () => {
            showCustomConfirm(
                "Sign Out",
                "Are you sure you want to sign out of your SkillOS session?",
                async () => {
                    try {
                        if (isOfflineDemo) {
                            isOfflineDemo = false;
                            currentUser = null;
                            currentUserData = null;
                            try {
                                await signOut(auth);
                            } catch (e) {}
                            window.location.href = 'index.html';
                        } else {
                            await signOut(auth);
                        }
                    } catch (error) {
                        showToast("Sign out error: " + error.message, "error");
                    }
                }
            );
        });
    }

    // Export Overview data to CSV file
    if (btnExportOverview) {
        btnExportOverview.addEventListener('click', () => {
            const usersToExport = allDbUsers && allDbUsers.length > 0 ? allDbUsers : sampleUsers;
            if (!usersToExport || usersToExport.length === 0) {
                showToast("No employee data available to export", "error");
                return;
            }

            let csvContent = "Name,Email,Role,Department,Target Role,Readiness %,Skills,Certifications\n";
            
            usersToExport.forEach(user => {
                const name = `"${(user.name || '').replace(/"/g, '""')}"`;
                const email = `"${(user.email || '').replace(/"/g, '""')}"`;
                const role = `"${(user.role || '').replace(/"/g, '""')}"`;
                const dept = `"${(user.department || '').replace(/"/g, '""')}"`;
                const targetRole = `"${(user.targetRole || '').replace(/"/g, '""')}"`;
                const readiness = user.learningProgress !== undefined ? `${user.learningProgress}%` : '0%';
                const skillsStr = `"${(user.skills || []).join('; ').replace(/"/g, '""')}"`;
                const certsStr = `"${(user.certifications || []).join('; ').replace(/"/g, '""')}"`;

                csvContent += `${name},${email},${role},${dept},${targetRole},${readiness},${skillsStr},${certsStr}\n`;
            });

            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.setAttribute("href", url);
            link.setAttribute("download", `skillos_workforce_capability_report_${new Date().toISOString().slice(0, 10)}.csv`);
            link.style.visibility = 'hidden';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);

            showToast("Workforce capability report exported as CSV.", "success");
        });
    }

    // Refresh Overview analytics and charts
    if (btnRefreshOverview) {
        btnRefreshOverview.addEventListener('click', () => {
            const icon = btnRefreshOverview.querySelector('i');
            if (icon) {
                icon.classList.add('fa-spin');
            }
            btnRefreshOverview.disabled = true;

            setTimeout(() => {
                recalculateWorkforceMetrics();
                initOverviewCharts();
                initAnalyticsCharts();
                refreshActiveTabContent();

                if (icon) {
                    icon.classList.remove('fa-spin');
                }
                btnRefreshOverview.disabled = false;
                showToast("Workforce analytics refreshed successfully.", "success");
            }, 800);
        });
    }

    // -----------------------------------------------------------------------
    // Profile Realtime Sync
    // -----------------------------------------------------------------------
    function setupProfileListener(uid) {
        onSnapshot(doc(db, 'users', uid), async (snapshot) => {
            if (profileLoadTimeout) clearTimeout(profileLoadTimeout);
            if (isOfflineDemo) return;
            if (!snapshot.exists()) {
                try {
                    await setDoc(doc(db, 'users', uid), {
                        uid:             uid,
                        name:            currentUser.displayName || currentUser.email.split('@')[0],
                        email:           currentUser.email,
                        role:            'employee',
                        department:      'engineering',
                        skills:          [],
                        certifications:  [],
                        targetRole:      '',
                        learningProgress: 0,
                        createdAt:       new Date(),
                        updatedAt:       new Date(),
                        avatarColor:     '#10b981',
                    });
                } catch (err) {
                    console.log("Failed to auto-create user document:", err);
                    switchToOfflineDemoMode();
                }
                return;
            }
            const data = snapshot.data();
            currentUserData = data;

            // Save lists locally for editing
            if (!isEditingProfile) {
                tempSkillsList = [...(data.skills || [])];
                tempCertsList = [...(data.certifications || [])];
            }

            // Update DOM profile identity
            if (profileNameDisplay) profileNameDisplay.innerText = data.name || 'Set Name';
            if (profileEmailDisplay) profileEmailDisplay.innerText = data.email;
            if (profileDeptDisplay) profileDeptDisplay.innerText = capitalizeWord(data.department || 'Select Department');
            if (profileRoleBadge) {
                profileRoleBadge.innerText = data.role ? data.role.toUpperCase() : 'EMPLOYEE';
                profileRoleBadge.className = `profile-role-badge badge-${data.role || 'employee'}`;
            }

            // Sidebar footer info
            if (userDisplayEmail) userDisplayEmail.innerText = data.name || data.email;
            if (sidebarRoleText) sidebarRoleText.innerText = capitalizeWord(data.role || 'employee');
            
            // Avatar styling
            const color = data.avatarColor || '#10b981';
            const initials = getInitials(data.name || data.email);
            if (profileAvatarDisplay) profileAvatarDisplay.style.background = color;
            if (profileAvatarInitials) profileAvatarInitials.innerText = initials;
            
            if (sidebarAvatar) {
                // Remove visual image if using initials, or set custom background
                sidebarAvatar.style.display = 'none';
                const sidebarAvatarPlaceholder = document.createElement('div');
                sidebarAvatarPlaceholder.className = 'avatar avatar-initials';
                sidebarAvatarPlaceholder.style.cssText = `
                    width: 40px;
                    height: 40px;
                    border-radius: 50%;
                    background: ${color};
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    color: white;
                    font-size: 14px;
                    font-weight: 600;
                    border: 2px solid var(--primary);
                `;
                sidebarAvatarPlaceholder.innerText = initials;
                const parent = sidebarAvatar.parentNode;
                const existing = parent.querySelector('.avatar-initials');
                if (existing) existing.remove();
                parent.insertBefore(sidebarAvatarPlaceholder, sidebarAvatar);
            }

            // Sync static counters
            if (statSkillsCount) statSkillsCount.innerText = (data.skills || []).length;
            if (statCertsCount) statCertsCount.innerText = (data.certifications || []).length;

            // Render Skills & Certifications
            renderProfileSkillsCloud();
            renderProfileCerts();

            // Calculate Target Role Readiness
            updateTargetRoleReadiness(data);

            // Generate upskilling recommendations
            generateRecommendedResources(data.targetRole, data.skills || []);

            // Re-draw active tab items
            refreshActiveTabContent();
        }, (err) => {
            console.log("Error fetching user snapshot:", err);
            switchToOfflineDemoMode();
        });
    }

    // -----------------------------------------------------------------------
    // Workforce Metrics Listener
    // -----------------------------------------------------------------------
    function setupWorkforceMetricsListener() {
        onSnapshot(collection(db, 'users'), (snapshot) => {
            if (isOfflineDemo) return;
            allDbUsers = [];
            let totalEmployees = 0;
            let totalSkillsSet = new Set();
            let sumReadiness = 0;
            let countWithTarget = 0;
            let criticalGaps = 0;

            snapshot.forEach(docSnap => {
                const u = { uid: docSnap.id, ...docSnap.data() };
                allDbUsers.push(u);
                totalEmployees++;
                
                // Track skills
                (u.skills || []).forEach(s => totalSkillsSet.add(s.toLowerCase()));

                // Gap analysis
                if (u.targetRole) {
                    const gapAnalysis = computeSkillGap(u.skills || [], u.targetRole);
                    if (gapAnalysis) {
                        sumReadiness += gapAnalysis.readiness;
                        countWithTarget++;
                        criticalGaps += gapAnalysis.missingRequired.length;
                    }
                }
            });

            // Update main overview metrics
            const elTotalEmployees = document.getElementById('val-total-employees');
            const elReadyPromotion = document.getElementById('val-ready-promotion');
            const elGaps = document.getElementById('val-gaps');
            const elGapsChange = document.getElementById('val-gaps-change');
            const elCompletionRate = document.getElementById('val-completion-rate');
            const elSuccessionReadiness = document.getElementById('val-succession-readiness');

            if (elTotalEmployees) elTotalEmployees.innerText = allDbUsers.length;
            
            const readyPromoCount = allDbUsers.filter(u => (u.learningProgress || 0) >= 80).length;
            if (elReadyPromotion) elReadyPromotion.innerText = readyPromoCount;
            
            if (elGaps) elGaps.innerText = criticalGaps;
            if (elGapsChange) {
                const positionsAtRisk = Math.ceil(criticalGaps / 8);
                elGapsChange.innerHTML = `<i class="fa-solid fa-arrow-up"></i> +${positionsAtRisk} positions at risk`;
            }

            const avgCompletion = allDbUsers.length > 0 ? (allDbUsers.reduce((acc, curr) => acc + (curr.learningProgress || 0), 0) / allDbUsers.length).toFixed(1) : "0.0";
            if (elCompletionRate) elCompletionRate.innerText = `${avgCompletion}%`;

            const avgSuccession = countWithTarget > 0 ? (sumReadiness / countWithTarget).toFixed(1) : "75.4";
            if (elSuccessionReadiness) elSuccessionReadiness.innerText = `${avgSuccession}%`;

            // Populate dashboard risk items in Overview based on real calculations
            populateRealRiskRoles(snapshot);
            
            // Populate employee dropdown dynamically
            populateTrajectoryEmployees();
        }, (err) => {
            console.log("Error fetching workforce collection snapshot:", err);
            switchToOfflineDemoMode();
        });
    }

    // Populate Overview High Risk Roles list from real data
    function populateRealRiskRoles(usersSnapshot) {
        const listContainer = document.getElementById('risk-roles-list');
        if (!listContainer) return;

        // Group gap counts and readiness by role
        const roleStats = {};
        
        usersSnapshot.forEach(docSnap => {
            const u = docSnap.data();
            if (u.targetRole) {
                const gap = computeSkillGap(u.skills || [], u.targetRole);
                if (gap) {
                    if (!roleStats[u.targetRole]) {
                        roleStats[u.targetRole] = { sumReadiness: 0, count: 0, sumGaps: 0 };
                    }
                    roleStats[u.targetRole].sumReadiness += gap.readiness;
                    roleStats[u.targetRole].sumGaps += gap.missingRequired.length;
                    roleStats[u.targetRole].count++;
                }
            }
        });

        listContainer.innerHTML = '';
        const roles = Object.keys(roleStats);

        if (roles.length === 0) {
            listContainer.innerHTML = `<div style="text-align:center;padding:20px;color:var(--text-muted);font-size:13px;">No target role trajectories mapped in the org.</div>`;
            return;
        }

        roles.forEach(roleName => {
            const stats = roleStats[roleName];
            const avgReadiness = Math.round(stats.sumReadiness / stats.count);
            const level = avgReadiness < 45 ? 'Critical Risk' : avgReadiness < 75 ? 'High Risk' : 'Moderate Risk';
            const levelClass = level.includes('Critical') ? 'badge-danger' : level.includes('High') ? 'badge-warning' : 'badge-accent';
            const readinessColor = level.includes('Critical') ? 'text-danger' : level.includes('High') ? 'text-warning' : 'text-success';

            const item = document.createElement('div');
            item.className = 'risk-item';
            item.innerHTML = `
                <div class="risk-item-info">
                    <span class="risk-item-title">${roleName}</span>
                    <span class="risk-item-dept">${stats.count} employee tracking • ${stats.sumGaps} gaps total</span>
                </div>
                <div class="risk-stats">
                    <div class="risk-readiness ${readinessColor}">${avgReadiness}%</div>
                    <span class="badge ${levelClass}">${level}</span>
                </div>
            `;
            listContainer.appendChild(item);
        });
    }

    // -----------------------------------------------------------------------
    // Tab switching routing
    // -----------------------------------------------------------------------
    tabs.forEach(tab => {
        tab.addEventListener('click', (e) => {
            e.preventDefault();
            const targetTab = tab.getAttribute('data-tab');

            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');

            sections.forEach(sec => {
                sec.classList.remove('active');
                if (sec.getAttribute('id') === `tab-${targetTab}`) {
                    sec.classList.add('active');
                    sec.classList.add('animate-slide-up');
                }
            });

            // Specific Tab Initializers
            if (targetTab === 'overview') {
                initOverviewCharts();
            } else if (targetTab === 'skill-gap') {
                refreshSkillGapTab();
            } else if (targetTab === 'ai-coach') {
                triggerAICoachInit();
            } else if (targetTab === 'analytics') {
                initAnalyticsCharts();
            } else if (targetTab === 'profile') {
                isEditingProfile = false;
                toggleProfileEditView(false);
            }
        });
    });

    function refreshActiveTabContent() {
        const activeTab = document.querySelector('.menu-item.active');
        if (!activeTab) return;
        const targetTab = activeTab.getAttribute('data-tab');

        if (targetTab === 'overview') {
            initOverviewCharts();
        } else if (targetTab === 'skill-gap') {
            refreshSkillGapTab();
        } else if (targetTab === 'analytics') {
            initAnalyticsCharts();
        }
    }

    // Theme Toggle Wiring
    const themeToggleBtn = document.getElementById('btn-theme-toggle');
    if (themeToggleBtn) {
        themeToggleBtn.addEventListener('click', () => {
            toggleTheme(themeToggleBtn);
            // Reinitialize charts for proper colors
            refreshActiveTabContent();
        });
    }

    // -----------------------------------------------------------------------
    // Profile Tab Logic
    // -----------------------------------------------------------------------

    // Render current skills tags
    function renderProfileSkillsCloud() {
        if (!skillsTagCloud) return;
        skillsTagCloud.innerHTML = '';
        
        const listToRender = isEditingProfile ? tempSkillsList : (currentUserData?.skills || []);

        if (listToRender.length === 0) {
            if (skillsEmptyMsg) skillsEmptyMsg.style.display = 'block';
            skillsTagCloud.appendChild(skillsEmptyMsg || createEmptyLabel("No skills added. Edit profile to add skills."));
            return;
        }

        if (skillsEmptyMsg) skillsEmptyMsg.style.display = 'none';

        listToRender.forEach(skill => {
            const skillTag = document.createElement('span');
            skillTag.className = 'skill-tag';
            skillTag.style.borderLeft = `3px solid ${stringToColor(skill)}`;
            
            if (isEditingProfile) {
                skillTag.innerHTML = `${skill} <button type="button" class="skill-remove-btn" data-skill="${skill}">&times;</button>`;
                skillTag.querySelector('.skill-remove-btn').addEventListener('click', (e) => {
                    const removeName = e.target.getAttribute('data-skill');
                    tempSkillsList = tempSkillsList.filter(s => s !== removeName);
                    renderProfileSkillsCloud();
                });
            } else {
                skillTag.innerText = skill;
            }
            skillsTagCloud.appendChild(skillTag);
        });
    }

    // Render certifications list
    function renderProfileCerts() {
        if (!certsListContainer) return;
        certsListContainer.innerHTML = '';

        const listToRender = isEditingProfile ? tempCertsList : (currentUserData?.certifications || []);

        if (listToRender.length === 0) {
            if (certsEmptyMsg) certsEmptyMsg.style.display = 'block';
            certsListContainer.appendChild(certsEmptyMsg || createEmptyLabel("No certifications registered."));
            return;
        }

        if (certsEmptyMsg) certsEmptyMsg.style.display = 'none';

        listToRender.forEach(cert => {
            const certItem = document.createElement('div');
            certItem.className = 'cert-item';
            
            let actionBtn = '';
            if (isEditingProfile) {
                actionBtn = `<button type="button" class="cert-remove-btn text-danger" data-cert="${cert}"><i class="fa-solid fa-trash-can"></i></button>`;
            } else {
                actionBtn = `<span class="cert-verify-badge"><i class="fa-solid fa-circle-check"></i> Verified</span>`;
            }

            certItem.innerHTML = `
                <div class="cert-info">
                    <i class="fa-solid fa-award cert-gold-icon"></i>
                    <span>${cert}</span>
                </div>
                ${actionBtn}
            `;

            if (isEditingProfile) {
                certItem.querySelector('.cert-remove-btn').addEventListener('click', (e) => {
                    const item = e.target.closest('.cert-remove-btn');
                    const removeName = item.getAttribute('data-cert');
                    tempCertsList = tempCertsList.filter(c => c !== removeName);
                    renderProfileCerts();
                });
            }

            certsListContainer.appendChild(certItem);
        });
    }

    // Toggle Profile edit form display
    function toggleProfileEditView(editMode) {
        isEditingProfile = editMode;
        if (editMode) {
            if (profileViewMode) profileViewMode.style.display = 'none';
            if (profileEditMode) profileEditMode.style.display = 'block';
            if (btnEditProfile) btnEditProfile.style.display = 'none';
            if (btnSaveProfile) btnSaveProfile.style.display = 'inline-flex';
            if (skillAddWrapper) skillAddWrapper.style.display = 'block';
            if (btnAddCert) btnAddCert.style.display = 'inline-flex';
            
            // Populate form values
            if (editName && currentUserData) editName.value = currentUserData.name || '';
            if (editDepartment && currentUserData) editDepartment.value = currentUserData.department || 'engineering';
            if (editTargetRole && currentUserData) editTargetRole.value = currentUserData.targetRole || '';

            tempSkillsList = [...(currentUserData?.skills || [])];
            tempCertsList = [...(currentUserData?.certifications || [])];
        } else {
            if (profileViewMode) profileViewMode.style.display = 'block';
            if (profileEditMode) profileEditMode.style.display = 'none';
            if (btnEditProfile) btnEditProfile.style.display = 'inline-flex';
            if (btnSaveProfile) btnSaveProfile.style.display = 'none';
            if (skillAddWrapper) skillAddWrapper.style.display = 'none';
            if (btnAddCert) btnAddCert.style.display = 'none';
            if (certAddForm) certAddForm.style.display = 'none';
            if (skillSuggestions) skillSuggestions.style.display = 'none';
            if (skillSearchInput) skillSearchInput.value = '';
        }

        renderProfileSkillsCloud();
        renderProfileCerts();
    }

    if (btnEditProfile) {
        btnEditProfile.addEventListener('click', () => toggleProfileEditView(true));
    }

    function recalculateWorkforceMetrics() {
        allDbUsers = [...sampleUsers];

        let totalEmployees = 0;
        let sumReadiness = 0;
        let countWithTarget = 0;
        let criticalGaps = 0;

        allDbUsers.forEach(u => {
            totalEmployees++;
            if (u.targetRole) {
                const gapAnalysis = computeSkillGap(u.skills || [], u.targetRole);
                if (gapAnalysis) {
                    sumReadiness += gapAnalysis.readiness;
                    countWithTarget++;
                    criticalGaps += gapAnalysis.missingRequired.length;
                }
            }
        });

        const elTotalEmployees = document.getElementById('val-total-employees');
        const elReadyPromotion = document.getElementById('val-ready-promotion');
        const elGaps = document.getElementById('val-gaps');
        const elGapsChange = document.getElementById('val-gaps-change');
        const elCompletionRate = document.getElementById('val-completion-rate');
        const elSuccessionReadiness = document.getElementById('val-succession-readiness');

        if (elTotalEmployees) elTotalEmployees.innerText = totalEmployees;
        
        const readyPromoCount = allDbUsers.filter(u => (u.learningProgress || 0) >= 80).length;
        if (elReadyPromotion) elReadyPromotion.innerText = readyPromoCount;
        
        if (elGaps) elGaps.innerText = criticalGaps;
        if (elGapsChange) {
            const positionsAtRisk = Math.ceil(criticalGaps / 8);
            elGapsChange.innerHTML = `<i class="fa-solid fa-arrow-up"></i> +${positionsAtRisk} positions at risk`;
        }

        const avgCompletion = allDbUsers.length > 0 ? (allDbUsers.reduce((acc, curr) => acc + (curr.learningProgress || 0), 0) / allDbUsers.length).toFixed(1) : "0.0";
        if (elCompletionRate) elCompletionRate.innerText = `${avgCompletion}%`;

        const avgSuccession = countWithTarget > 0 ? (sumReadiness / countWithTarget).toFixed(1) : "75.4";
        if (elSuccessionReadiness) elSuccessionReadiness.innerText = `${avgSuccession}%`;

        const fakeSnapshot = {
            forEach: (callback) => {
                allDbUsers.forEach(u => {
                    callback({
                        data: () => u,
                        id: u.uid
                    });
                });
            }
        };
        populateRealRiskRoles(fakeSnapshot);
    }

    function performLocalSave(newName, newDept, newTargetRole) {
        // Calculate readiness
        let calculatedReadiness = 0;
        if (newTargetRole) {
            const gap = computeSkillGap(tempSkillsList, newTargetRole);
            if (gap) {
                calculatedReadiness = gap.readiness;
            }
        }

        // Update local mock user database
        currentUserData.name = newName;
        currentUserData.department = newDept;
        currentUserData.targetRole = newTargetRole;
        currentUserData.skills = [...tempSkillsList];
        currentUserData.certifications = [...tempCertsList];
        currentUserData.learningProgress = calculatedReadiness;
        currentUserData.updatedAt = new Date();

        // Save to localStorage to persist across refreshes in offline mode
        if (currentUser) {
            localStorage.setItem(`skillos-profile-${currentUser.uid}`, JSON.stringify(currentUserData));
        }

        // Update local sample users list to keep metrics synced
        const idx = sampleUsers.findIndex(u => u.uid === currentUserData.uid || u.email === currentUserData.email);
        if (idx !== -1) {
            sampleUsers[idx] = { ...currentUserData };
        } else {
            sampleUsers.push({ ...currentUserData });
        }

        // Update UI directly
        if (profileNameDisplay) profileNameDisplay.innerText = currentUserData.name;
        if (profileDeptDisplay) profileDeptDisplay.innerText = capitalizeWord(currentUserData.department);
        if (userDisplayEmail) userDisplayEmail.innerText = currentUserData.name;
        
        const color = currentUserData.avatarColor || '#10b981';
        const initials = getInitials(currentUserData.name);
        if (profileAvatarDisplay) profileAvatarDisplay.style.background = color;
        if (profileAvatarInitials) profileAvatarInitials.innerText = initials;

        if (statSkillsCount) statSkillsCount.innerText = currentUserData.skills.length;
        if (statCertsCount) statCertsCount.innerText = currentUserData.certifications.length;

        renderProfileSkillsCloud();
        renderProfileCerts();
        updateTargetRoleReadiness(currentUserData);

        // Generate upskilling recommendations
        generateRecommendedResources(currentUserData.targetRole, currentUserData.skills || []);

        // Re-calculate workforce metrics
        recalculateWorkforceMetrics();
        refreshActiveTabContent();

        toggleProfileEditView(false);
    }

    if (btnSaveProfile) {
        btnSaveProfile.addEventListener('click', async () => {
            if (!currentUser) return;
            
            const newName = editName?.value.trim();
            const newDept = editDepartment?.value || 'engineering';
            const newTargetRole = editTargetRole?.value || '';

            if (!newName) {
                showToast("Name cannot be empty", "warning");
                return;
            }

            btnSaveProfile.disabled = true;
            btnSaveProfile.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Saving...`;

            // Calculate readiness
            let calculatedReadiness = 0;
            if (newTargetRole) {
                const gap = computeSkillGap(tempSkillsList, newTargetRole);
                if (gap) {
                    calculatedReadiness = gap.readiness;
                }
            }

            try {
                if (isOfflineDemo) {
                    performLocalSave(newName, newDept, newTargetRole);
                    showToast("Profile changes saved locally (Offline Demo Mode)", "success");
                } else {
                    const userDocRef = doc(db, 'users', currentUser.uid);
                    
                    // Add a timeout to prevent hanging if Firestore writes are slow or blocked
                    const timeoutPromise = new Promise((_, reject) => 
                        setTimeout(() => reject(new Error("Database write operation timed out. Please check your internet connection.")), 6000)
                    );

                    await Promise.race([
                        updateDoc(userDocRef, {
                            name: newName,
                            department: newDept,
                            targetRole: newTargetRole,
                            skills: tempSkillsList,
                            certifications: tempCertsList,
                            learningProgress: calculatedReadiness,
                            updatedAt: new Date()
                        }),
                        timeoutPromise
                    ]);

                    showToast("Profile changes saved successfully", "success");
                    toggleProfileEditView(false);
                }
            } catch (err) {
                console.log("Error updating profile doc:", err);
                
                if (!isOfflineDemo) {
                    showToast("Database write failed. Switching to Offline Demo Mode to save locally.", "warning");
                    switchToOfflineDemoMode();
                    performLocalSave(newName, newDept, newTargetRole);
                } else {
                    showToast("Failed to save changes: " + err.message, "error");
                }
            } finally {
                btnSaveProfile.disabled = false;
                btnSaveProfile.innerHTML = `<i class="fa-solid fa-floppy-disk"></i> Save Changes`;
            }
        });
    }

    // Skills Autocomplete Search List Input
    if (skillSearchInput) {
        skillSearchInput.addEventListener('input', (e) => {
            const queryVal = e.target.value.toLowerCase().trim();
            if (!queryVal) {
                if (skillSuggestions) skillSuggestions.style.display = 'none';
                return;
            }

            // Gather all library skills not already added
            const availableSkills = [];
            Object.values(SKILL_LIBRARY).forEach(arr => {
                arr.forEach(s => {
                    if (!tempSkillsList.map(x => x.toLowerCase()).includes(s.toLowerCase())) {
                        availableSkills.push(s);
                    }
                });
            });

            // Filter matching
            const matches = availableSkills.filter(s => s.toLowerCase().includes(queryVal)).slice(0, 5);

            if (matches.length > 0 && skillSuggestions) {
                skillSuggestions.innerHTML = '';
                matches.forEach(match => {
                    const row = document.createElement('div');
                    row.className = 'suggestion-row';
                    row.innerText = match;
                    row.addEventListener('click', () => {
                        tempSkillsList.push(match);
                        skillSearchInput.value = '';
                        skillSuggestions.style.display = 'none';
                        renderProfileSkillsCloud();
                    });
                    skillSuggestions.appendChild(row);
                });
                skillSuggestions.style.display = 'block';
            } else if (skillSuggestions) {
                // Offer option to add custom skill if not present
                skillSuggestions.innerHTML = `<div class="suggestion-row text-muted" style="font-style:italic;">Add "${skillSearchInput.value}" as custom skill</div>`;
                skillSuggestions.querySelector('.suggestion-row').onclick = () => {
                    const customText = skillSearchInput.value.trim();
                    if (customText && !tempSkillsList.includes(customText)) {
                        tempSkillsList.push(customText);
                    }
                    skillSearchInput.value = '';
                    skillSuggestions.style.display = 'none';
                    renderProfileSkillsCloud();
                };
                skillSuggestions.style.display = 'block';
            }
        });

        // Hide autocomplete on click outside
        document.addEventListener('click', (e) => {
            if (skillSuggestions && !skillAddWrapper.contains(e.target)) {
                skillSuggestions.style.display = 'none';
            }
        });
    }

    // Cert Form toggling
    if (btnAddCert) {
        btnAddCert.addEventListener('click', () => {
            if (certAddForm) {
                const isHidden = certAddForm.style.display === 'none';
                certAddForm.style.display = isHidden ? 'block' : 'none';
                if (isHidden && certInput) certInput.focus();
            }
        });
    }

    if (btnSubmitCert) {
        btnSubmitCert.addEventListener('click', (e) => {
            e.preventDefault();
            const text = certInput?.value.trim();
            if (text) {
                if (!tempCertsList.includes(text)) {
                    tempCertsList.push(text);
                    renderProfileCerts();
                }
                if (certInput) certInput.value = '';
                if (certAddForm) certAddForm.style.display = 'none';
            }
        });
    }

    // -----------------------------------------------------------------------
    // Target Role Readiness calculations
    // -----------------------------------------------------------------------
    function updateTargetRoleReadiness(data) {
        if (!data.targetRole) {
            if (statReadiness) statReadiness.innerText = '—';
            if (targetRoleDisplay) {
                targetRoleDisplay.innerHTML = `
                    <div style="text-align:center;padding:12px;color:var(--text-muted);font-size:13.5px;">
                        <i class="fa-solid fa-circle-info" style="font-size:18px;margin-bottom:8px;display:block;"></i>
                        No target role set. Edit your profile to select a career target.
                    </div>
                `;
            }
            // Circular progress reset
            if (progressRingCircle) progressRingCircle.style.strokeDashoffset = '327';
            if (progressRingPct) progressRingPct.innerText = '0%';
            if (progressDetails) {
                progressDetails.innerHTML = `<p style="color:var(--text-muted);font-size:13px;">Set a target role in profile to view progress breakdown.</p>`;
            }
            return;
        }

        const target = data.targetRole;
        const skills = data.skills || [];
        
        // Calculate Gaps
        const gap = computeSkillGap(skills, target);
        
        if (!gap) {
            if (statReadiness) statReadiness.innerText = '—';
            return;
        }

        // Update stats
        if (statReadiness) statReadiness.innerText = `${gap.readiness}%`;

        // Career target detail card display
        if (targetRoleDisplay) {
            const riskLabel = gap.risk === 'green' ? 'Low Risk (Ready)' : gap.risk === 'yellow' ? 'Moderate Risk' : 'High Risk';
            const riskClass = gap.risk === 'green' ? 'badge-success' : gap.risk === 'yellow' ? 'badge-warning' : 'badge-danger';
            
            targetRoleDisplay.innerHTML = `
                <div class="target-role-header" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
                    <strong style="font-size:15px;color:var(--text-primary);">${target}</strong>
                    <span class="badge ${riskClass}">${riskLabel}</span>
                </div>
                <div class="target-gaps-summary" style="font-size:12.5px;color:var(--text-secondary);display:flex;flex-direction:column;gap:8px;">
                    <div><i class="fa-solid fa-circle-check text-success"></i> Matched Skills: <strong>${gap.matched.length} / ${gap.required.length}</strong></div>
                    <div><i class="fa-solid fa-triangle-exclamation text-warning"></i> Missing Skills: <strong>${gap.missingRequired.length}</strong></div>
                </div>
            `;
        }

        // Circular progress SVG setting
        if (progressRingCircle) {
            const pct = gap.readiness;
            const offset = 327 - (327 * pct) / 100;
            progressRingCircle.style.strokeDashoffset = offset;
        }
        if (progressRingPct) progressRingPct.innerText = `${gap.readiness}%`;

        // Update progress details panel text
        if (progressDetails) {
            if (gap.readiness === 100) {
                progressDetails.innerHTML = `
                    <div style="color:var(--success);font-weight:600;font-size:13px;display:flex;align-items:center;gap:6px;">
                        <i class="fa-solid fa-circle-check"></i> 100% Prepared! You meet all competency thresholds.
                    </div>
                `;
            } else {
                const missingList = gap.missingRequired.slice(0, 3).join(', ') + (gap.missingRequired.length > 3 ? '...' : '');
                progressDetails.innerHTML = `
                    <h5 style="font-size:12px;text-transform:uppercase;color:var(--text-secondary);margin-bottom:6px;">Primary Focus Areas</h5>
                    <p style="font-size:12.5px;line-height:1.4;">Focus on acquiring <strong>${missingList || 'target skills'}</strong> to close your remaining gap.</p>
                `;
            }
        }
    }

    // -----------------------------------------------------------------------
    // AI Coach Tab Gemini Integration
    // -----------------------------------------------------------------------
    let isCoachInitialized = false;

    function triggerAICoachInit() {
        if (!currentUser || !currentUserData) return;
        if (isCoachInitialized) return;

        // Calculate current gap stats for system primer
        const target = currentUserData.targetRole || 'None Set';
        const skills = currentUserData.skills || [];
        const gapAnalysis = computeSkillGap(skills, target) || { missingRequired: [], readiness: 0 };

        const ctxPayload = {
            name: currentUserData.name || 'Employee',
            role: capitalizeWord(currentUserData.role || 'employee'),
            department: capitalizeWord(currentUserData.department || 'engineering'),
            skills: skills,
            targetRole: target,
            missingSkills: gapAnalysis.missingRequired,
            learningProgress: gapAnalysis.readiness
        };

        // Initialize Coach System state
        initCoach(currentUser.uid, ctxPayload);
        isCoachInitialized = true;

        // Build suggestions chips dynamically
        if (quickChipsContainer) {
            quickChipsContainer.innerHTML = '';
            QUICK_CHIPS.forEach(prompt => {
                const btn = document.createElement('button');
                btn.className = 'chip';
                btn.innerText = prompt;
                btn.setAttribute('data-prompt', prompt);
                btn.onclick = () => handleSendCoachMessage(prompt);
                quickChipsContainer.appendChild(btn);
            });
        }

        // Load recent chat history
        loadFirebaseChatHistory();
    }

    async function loadFirebaseChatHistory() {
        if (!currentUser) return;
        if (chatMessages) {
            chatMessages.innerHTML = `<div class="message system"><div class="message-content"><strong>Loading ARIA...</strong> Loading conversation logs...</div></div>`;
        }

        const history = await loadChatHistory(currentUser.uid, 12);
        
        if (chatMessages) {
            chatMessages.innerHTML = '';
            
            // If empty, trigger initial welcome prompt
            if (history.length === 0) {
                appendChatMessage('system', `Hello **${currentUserData?.name || 'there'}**! I'm ARIA, your AI Career Coach. I've reviewed your skills profile and mapped targets. Ask me anything about career progression, skill gaps, or course suggestions.`);
                return;
            }

            history.forEach(log => {
                appendChatMessage('user', log.userMsg);
                appendChatMessage('system', log.modelReply);
            });
        }
    }

    function appendChatMessage(sender, text) {
        if (!chatMessages) return;
        const msgDiv = document.createElement('div');
        msgDiv.className = `message ${sender === 'user' ? 'user' : 'system'}`;
        msgDiv.innerHTML = `<div class="message-content">${renderMarkdown(text)}</div>`;
        chatMessages.appendChild(msgDiv);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    async function handleSendCoachMessage(text) {
        if (!text) return;
        
        // Remove suggestions once conversation moves forward
        if (quickChipsContainer) quickChipsContainer.style.display = 'none';

        appendChatMessage('user', text);
        if (chatInput) chatInput.value = '';

        // Add visual typing bubble
        const typingEl = document.createElement('div');
        typingEl.className = 'message system typing-indicator-msg';
        typingEl.innerHTML = `<div class="message-content"><i class="fa-solid fa-ellipsis fa-bounce"></i> ARIA is thinking...</div>`;
        chatMessages.appendChild(typingEl);
        chatMessages.scrollTop = chatMessages.scrollHeight;

        let startedStreaming = false;
        let streamedResponseBubble = null;

        await sendMessage(
            text,
            // Stream chunks
            (accumulatedText) => {
                if (typingEl) typingEl.remove();
                if (!startedStreaming) {
                    streamedResponseBubble = document.createElement('div');
                    streamedResponseBubble.className = 'message system';
                    chatMessages.appendChild(streamedResponseBubble);
                    startedStreaming = true;
                }
                streamedResponseBubble.innerHTML = `<div class="message-content">${renderMarkdown(accumulatedText)}</div>`;
                chatMessages.scrollTop = chatMessages.scrollHeight;
            },
            // Complete
            (fullText) => {
                // Done
            },
            // Error
            (errStr) => {
                if (typingEl) typingEl.remove();
                appendChatMessage('system', `⚠️ Error fetching response: ${errStr}. Please verify your Gemini API key in \`js/ai-coach.js\`.`);
            }
        );
    }

    if (formChat) {
        formChat.addEventListener('submit', (e) => {
            e.preventDefault();
            const val = chatInput?.value.trim();
            if (val) handleSendCoachMessage(val);
        });
    }

    if (clearChatBtn) {
        clearChatBtn.addEventListener('click', () => {
            showCustomConfirm(
                "Reset Conversation",
                "Are you sure you want to clear your conversation history with ARIA? This will reset the coaching session memory.",
                () => {
                    clearChat();
                    if (chatMessages) chatMessages.innerHTML = '';
                    if (quickChipsContainer) quickChipsContainer.style.display = 'flex';
                    appendChatMessage('system', `Conversation reset. I've refreshed my career guidelines. How can I help you grow today?`);
                }
            );
        });
    }

    // -----------------------------------------------------------------------
    // Career Path timeline mapping simulator
    // -----------------------------------------------------------------------
    if (cpEmployee) {
        cpEmployee.addEventListener('change', (e) => {
            if (!cpCurrentRole) return;
            const val = e.target.value;
            
            if (val === 'custom') {
                cpCurrentRole.value = 'Fullstack Web Developer';
            } else if (val === 'me') {
                cpCurrentRole.value = currentUserData?.targetRole || capitalizeWord(currentUserData?.department || 'Engineering') + ' Specialist';
                if (cpTargetRole) {
                    const currentTarget = currentUserData?.targetRole || '';
                    if (currentTarget.toLowerCase().includes('lead') || currentTarget.toLowerCase().includes('manager')) {
                        cpTargetRole.value = 'ai-ml-engineer';
                    } else {
                        cpTargetRole.value = 'tech-lead';
                    }
                }
            } else {
                const selectedUser = allDbUsers.find(u => u.uid === val);
                if (selectedUser) {
                    cpCurrentRole.value = selectedUser.targetRole || capitalizeWord(selectedUser.department || 'Engineering') + ' Specialist';
                }
            }
        });
    }

    if (btnGeneratePath) {
        btnGeneratePath.addEventListener('click', () => {
            const fromRole = cpCurrentRole?.value.trim();
            const toRole = cpTargetRole?.value;
            if (!toRole) return;

            btnGeneratePath.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Generating Pathway...`;
            btnGeneratePath.disabled = true;

            setTimeout(() => {
                btnGeneratePath.innerHTML = `<i class="fa-solid fa-wand-magic-sparkles"></i> Generate Career Pathway`;
                btnGeneratePath.disabled = false;

                // Check static map
                const pathKey = `${fromRole} → ${toRole}`;
                let pathData = CAREER_PATHS[pathKey];

                // If path doesn't exist, build a custom dynamic mock pathway
                if (!pathData) {
                    pathData = generateDynamicPath(fromRole, toRole);
                }

                // Render Timeline UI
                renderCareerTimelineTree(pathData);
            }, 1200);
        });
    }

    function generateDynamicPath(from, to) {
        // Map target role key
        let targetLabel = to;
        if (to === 'ai-ml-engineer') targetLabel = 'AI/ML Engineer';
        else if (to === 'tech-lead') targetLabel = 'Engineering Tech Lead';
        else if (to === 'data-science-manager') targetLabel = 'Data Science Director';

        return {
            from: from || 'Current Position',
            to: targetLabel,
            totalTime: '8–10 Months',
            salaryIncrease: '+25%',
            steps: [
                {
                    title: `Phase 1: Bridge Core Gaps to ${targetLabel}`,
                    duration: '2 Months',
                    skills: ['Professional Tools', 'Foundation Theory'],
                    icon: 'fa-graduation-cap',
                    cert: `${targetLabel} Professional Certificate (Coursera)`
                },
                {
                    title: 'Phase 2: Intermediate Labs & Practice Projects',
                    duration: '3 Months',
                    skills: ['Practical Frameworks', 'System Architecture'],
                    icon: 'fa-keyboard',
                    cert: 'Project Showcase Review'
                },
                {
                    title: 'Phase 3: Advanced Specialization & Leadership Integration',
                    duration: '3 Months',
                    skills: ['Scale Systems', 'Cross-team Delivery'],
                    icon: 'fa-route',
                    cert: 'Leadership Review Approval'
                }
            ]
        };
    }

    function renderCareerTimelineTree(pathData) {
        if (!timelineContainer) return;
        timelineContainer.innerHTML = '';

        // Set difficulty badges
        const estTime = document.getElementById('path-est-time');
        const diff = document.getElementById('path-difficulty');
        if (estTime) estTime.innerText = pathData.totalTime;
        if (diff) {
            diff.innerText = pathData.salaryIncrease ? `Salary Est: ${pathData.salaryIncrease}` : 'Medium';
        }

        const tree = document.createElement('div');
        tree.className = 'timeline-tree';

        pathData.steps.forEach((step, index) => {
            const isCompleted = index === 0; // mark first completed for visual cues
            const isInProgress = index === 1;
            
            const nodeClass = isCompleted ? 'completed' : isInProgress ? 'in-progress' : 'pending';
            const iconClass = isCompleted ? 'fa-solid fa-check' : isInProgress ? 'fa-solid fa-spinner fa-spin' : 'fa-solid fa-hourglass-start';

            const node = document.createElement('div');
            node.className = `timeline-node ${nodeClass}`;

            const skillsList = step.skills.map(s => `<li><i class="fa-solid fa-caret-right text-gradient"></i> ${s}</li>`).join('');

            node.innerHTML = `
                <div class="timeline-node-icon">
                    <i class="${iconClass}"></i>
                </div>
                <div class="timeline-node-content">
                    <div class="timeline-node-header">
                        <h4>${step.title}</h4>
                        <span class="timeline-pill">${step.duration}</span>
                    </div>
                    <p class="text-secondary" style="font-size:13px;line-height:1.5;margin-bottom:8px;">Focus Areas:</p>
                    <ul style="list-style:none;padding-left:0;font-size:12.5px;color:var(--text-muted);display:flex;flex-direction:column;gap:4px;margin-bottom:10px;">
                        ${skillsList}
                    </ul>
                    ${step.cert ? `<div style="font-size:11.5px;color:var(--warning);font-weight:600;"><i class="fa-solid fa-certificate"></i> Certification Goal: ${step.cert}</div>` : ''}
                </div>
            `;
            tree.appendChild(node);
        });

        timelineContainer.appendChild(tree);
    }

    // -----------------------------------------------------------------------
    // Skill Gap tab selection changes
    // -----------------------------------------------------------------------
    if (gapRoleSelect) {
        gapRoleSelect.addEventListener('change', () => {
            refreshSkillGapTab();
        });
    }

    function refreshSkillGapTab() {
        if (!gapRoleSelect) return;
        const target = gapRoleSelect.value;
        
        // Translate visual ID value into correct Map key
        let targetKey = 'Data Analyst';
        if (target === 'ai-engineer') targetKey = 'ML Engineer';
        else if (target === 'data-scientist') targetKey = 'Data Scientist';
        else if (target === 'product-manager') targetKey = 'Product Manager';
        else if (target === 'cloud-architect') targetKey = 'DevOps Engineer';
        else if (target === 'hr-analyst') targetKey = 'CHRO / HR Leader';

        const userSkills = currentUserData?.skills || [];
        const analysis = computeSkillGap(userSkills, targetKey);

        if (!analysis) return;

        // Render Skill Gap Stats Card
        const gapTotalMembers = document.getElementById('role-gap-total-members');
        const gapReadinessLevel = document.getElementById('role-gap-readiness-level');
        const gapHiresNeeded = document.getElementById('role-gap-hires-needed');

        // Filter matching users from the database who have this target role
        const matchingUsers = allDbUsers.filter(u => u.targetRole === targetKey);
        let orgCount = matchingUsers.length;
        let isCurrentMatching = currentUserData?.targetRole === targetKey;
        if (orgCount === 0 && isCurrentMatching) {
            orgCount = 1;
        }

        let avgReadiness = 0;
        let avgMissingGaps = 0;

        if (matchingUsers.length > 0) {
            let sumReadiness = 0;
            let sumGaps = 0;
            matchingUsers.forEach(u => {
                const gap = computeSkillGap(u.skills || [], targetKey);
                if (gap) {
                    sumReadiness += gap.readiness;
                    sumGaps += gap.missingRequired.length;
                }
            });
            avgReadiness = Math.round(sumReadiness / matchingUsers.length);
            avgMissingGaps = Math.round(sumGaps / matchingUsers.length);
        } else {
            avgReadiness = analysis.readiness;
            avgMissingGaps = analysis.missingRequired.length;
        }

        const risk = avgReadiness >= 75 ? 'green' : avgReadiness >= 45 ? 'yellow' : 'red';

        if (gapTotalMembers) {
            gapTotalMembers.innerText = orgCount > 0 ? orgCount : "0";
        }
        if (gapReadinessLevel) {
            gapReadinessLevel.innerText = `${avgReadiness}%`;
            gapReadinessLevel.className = risk === 'green' ? 'text-success' : risk === 'yellow' ? 'text-warning' : 'text-danger';
        }
        if (gapHiresNeeded) {
            gapHiresNeeded.innerText = avgMissingGaps;
        }

        // Draw radar chart
        drawSkillGapRadar(analysis);

        // Populate table rows
        populateSkillGapTable(analysis);
    }

    function drawSkillGapRadar(analysis) {
        const colors = getChartThemeColors();
        const ctx = document.getElementById('chart-gap-radar');
        if (!ctx) return;

        if (gapRadarChart) gapRadarChart.destroy();

        // Required list of skills for target role
        const labels = [...analysis.required];
        
        // Current user score for each: 100 if user has it, 20 if missing
        const currentData = labels.map(s => {
            const hasIt = (currentUserData?.skills || []).map(x => x.toLowerCase()).includes(s.toLowerCase());
            return hasIt ? 100 : 20;
        });

        // Required score: 100 for all required
        const requiredData = labels.map(() => 100);

        gapRadarChart = new Chart(ctx, {
            type: 'radar',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: 'Your Current Competency',
                        data: currentData,
                        backgroundColor: colors.primaryGlow,
                        borderColor: colors.primary,
                        borderWidth: 2,
                        pointBackgroundColor: colors.primary,
                        pointBorderColor: '#fff',
                        pointHoverBackgroundColor: '#fff',
                        pointHoverBorderColor: colors.primary
                    },
                    {
                        label: 'Required Benchmark',
                        data: requiredData,
                        backgroundColor: 'rgba(255, 255, 255, 0.02)',
                        borderColor: colors.borderHover,
                        borderWidth: 1.5,
                        borderDash: [5, 5],
                        pointBackgroundColor: 'transparent',
                        pointBorderColor: 'transparent'
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: false
                    }
                },
                scales: {
                    r: {
                        angleLines: {
                            color: colors.border
                        },
                        grid: {
                            color: colors.border
                        },
                        pointLabels: {
                            color: colors.textSecondary,
                            font: {
                                size: 10,
                                family: 'Inter'
                            }
                        },
                        ticks: {
                            display: false,
                            min: 0,
                            max: 100
                        }
                    }
                }
            }
        });
    }

    function populateSkillGapTable(analysis) {
        const rowsContainer = document.getElementById('skills-gap-rows');
        if (!rowsContainer) return;
        
        rowsContainer.innerHTML = '';
        
        // Calculate average percentages across all active users in the database
        const totalUsers = allDbUsers.length > 0 ? allDbUsers.length : 1;
        const usersList = allDbUsers.length > 0 ? allDbUsers : [currentUserData || { skills: [] }];

        analysis.required.forEach(skill => {
            // Count how many users in the org have this skill
            const usersWithSkill = usersList.filter(u => 
                (u.skills || []).map(x => x.toLowerCase()).includes(skill.toLowerCase())
            ).length;
            
            const currentPct = Math.round((usersWithSkill / totalUsers) * 100);
            const gapPct = currentPct - 100;
            
            const isMissing = currentPct < 50;
            const priority = isMissing ? 'High' : 'Low';
            const priorityClass = isMissing ? 'badge-warning' : 'badge-success';
            
            // Link action to coach if current user doesn't have it
            const currentUserHasIt = (currentUserData?.skills || []).map(x => x.toLowerCase()).includes(skill.toLowerCase());
            const actionText = !currentUserHasIt ? `Launch ARIA Guide` : 'Maintain';

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${skill}</strong></td>
                <td>
                    <span class="table-progress-bar">
                        <span class="table-progress-fill" style="width: ${currentPct}%;"></span>
                    </span>
                    ${currentPct}%
                </td>
                <td>100%</td>
                <td><span class="${currentPct < 100 ? 'text-danger' : 'text-success'}">${gapPct}%</span></td>
                <td><span class="badge ${priorityClass}">${priority}</span></td>
                <td>
                    <a href="#" class="btn btn-secondary btn-sm table-upskill-btn" data-skill-action="${skill}">
                        ${actionText}
                    </a>
                </td>
            `;

            if (!currentUserHasIt) {
                tr.querySelector('.table-upskill-btn').addEventListener('click', (e) => {
                    e.preventDefault();
                    // Switch to Coach and dispatch query
                    const coachTabBtn = document.getElementById('btn-tab-ai-coach');
                    if (coachTabBtn) {
                        coachTabBtn.click();
                        setTimeout(() => {
                            handleSendCoachMessage(`How can I learn the "${skill}" skill? Recommend certifications, courses, or paths.`);
                        }, 400);
                    }
                });
            } else {
                // Style as disabled/maintain since the current user already has this skill
                const btn = tr.querySelector('.table-upskill-btn');
                btn.classList.add('disabled');
                btn.style.pointerEvents = 'none';
                btn.style.opacity = '0.5';
            }

            rowsContainer.appendChild(tr);
        });
    }

    // -----------------------------------------------------------------------
    // Charts Initializations (Overview and Analytics)
    // -----------------------------------------------------------------------
    function getChartThemeColors() {
        const isDark = document.body.classList.contains('dark-theme');
        return {
            text: isDark ? '#9ca3af' : '#475569',
            grid: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.06)',
            tooltipBg: isDark ? '#111827' : '#ffffff',
            tooltipBorder: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.08)',
            tooltipText: isDark ? '#f3f4f6' : '#0f172a'
        };
    }

    // Chart 1: Skills Scarcity vs Abundance (Overview)
    function initOverviewCharts() {
        const colors = getChartThemeColors();
        const ctx = document.getElementById('chart-skills-heatmap');
        if (!ctx) return;

        if (overviewChart) overviewChart.destroy();

        const deptSelect = document.getElementById('overview-dept-filter');
        if (deptSelect && !deptSelect.dataset.listenerAttached) {
            deptSelect.dataset.listenerAttached = 'true';
            deptSelect.addEventListener('change', () => {
                initOverviewCharts();
            });
        }
        const deptFilter = deptSelect ? deptSelect.value : 'all';
        
        // Target skills matching requirements exactly
        const labels = ['AI Engineering', 'Machine Learning', 'Cloud Computing', 'SQL Databases', 'Kubernetes', 'Cyber Security'];
        let currentData = [];
        let targetData = [];

        if (deptFilter === 'engineering') {
            currentData = [35, 45, 62, 78, 58, 48];
            targetData = [90, 85, 80, 85, 80, 80];
        } else if (deptFilter === 'product') {
            currentData = [20, 25, 40, 55, 30, 35];
            targetData = [80, 75, 70, 70, 60, 60];
        } else if (deptFilter === 'marketing') {
            currentData = [15, 10, 30, 48, 12, 22];
            targetData = [60, 50, 60, 65, 40, 50];
        } else {
            // "All" / Global Average
            currentData = [38, 42, 60, 75, 52, 58];
            targetData = [85, 80, 80, 85, 80, 80];
        }

        overviewChart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: 'Current Workforce Capability',
                        data: currentData,
                        backgroundColor: 'rgba(16, 185, 129, 0.45)',
                        borderColor: '#10b981',
                        borderWidth: 1,
                        borderRadius: 4
                    },
                    {
                        label: 'Required Capability',
                        data: targetData,
                        backgroundColor: 'rgba(52, 211, 153, 0.15)',
                        borderColor: '#34d399',
                        borderWidth: 1,
                        borderRadius: 4
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { labels: { color: colors.text, font: { family: 'Inter' } } },
                    tooltip: {
                        backgroundColor: colors.tooltipBg,
                        borderColor: colors.tooltipBorder,
                        borderWidth: 1,
                        titleColor: colors.tooltipText,
                        bodyColor: colors.text,
                        callbacks: {
                            afterBody: (context) => {
                                const index = context[0].dataIndex;
                                const currentVal = currentData[index];
                                const requiredVal = targetData[index];
                                const shortage = requiredVal - currentVal;
                                if (shortage > 0) {
                                    return `Shortage: ${shortage}%`;
                                } else if (shortage < 0) {
                                    return `Surplus: ${Math.abs(shortage)}%`;
                                } else {
                                    return `Fully Met (0% gap)`;
                                }
                            }
                        }
                    }
                },
                scales: {
                    x: { grid: { color: colors.grid }, ticks: { color: colors.text } },
                    y: { min: 0, max: 100, grid: { color: colors.grid }, ticks: { color: colors.text } }
                }
            }
        });
    }

    // Chart 3 & 4: Workforce Analytics Trends & ROI
    function initAnalyticsCharts() {
        const colors = getChartThemeColors();
        
        // Trend Forecasting
        const ctxTrend = document.getElementById('chart-skill-trends');
        if (ctxTrend) {
            if (analyticsTrendChart) analyticsTrendChart.destroy();

            const horizonSelect = document.getElementById('analytics-time-horizon');
            if (horizonSelect && !horizonSelect.dataset.listenerAttached) {
                horizonSelect.dataset.listenerAttached = 'true';
                horizonSelect.addEventListener('change', () => {
                    initAnalyticsCharts();
                });
            }
            const horizonValue = horizonSelect ? horizonSelect.value : '12';
            let labels = [];
            let aiData = [];
            let cloudData = [];
            let legacyData = [];

            if (horizonValue === '6') {
                labels = ['Q1', 'Q2', 'Q3', 'Q4'];
                aiData = [30, 38, 45, 58];
                cloudData = [60, 64, 68, 74];
                legacyData = [88, 82, 78, 70];
            } else if (horizonValue === '24') {
                labels = ['Q1', 'Q2', 'Q3', 'Q4', 'Q5 (Proj)', 'Q6 (Proj)', 'Q7 (Proj)', 'Q8 (Proj)', 'Q9 (Proj)', 'Q10 (Proj)', 'Q11 (Proj)', 'Q12 (Proj)'];
                aiData = [30, 38, 45, 58, 70, 85, 98, 115, 130, 145, 160, 175];
                cloudData = [60, 64, 68, 74, 80, 84, 88, 94, 100, 106, 112, 118];
                legacyData = [88, 82, 78, 70, 64, 58, 52, 46, 40, 34, 28, 22];
            } else {
                labels = ['Q1', 'Q2', 'Q3', 'Q4', 'Q5 (Proj)', 'Q6 (Proj)', 'Q7 (Proj)', 'Q8 (Proj)'];
                aiData = [30, 38, 45, 58, 70, 85, 98, 115];
                cloudData = [60, 64, 68, 74, 80, 84, 88, 94];
                legacyData = [88, 82, 78, 70, 64, 58, 52, 46];
            }

            analyticsTrendChart = new Chart(ctxTrend, {
                type: 'line',
                data: {
                    labels: labels,
                    datasets: [
                        {
                            label: 'AI & Data Skill Demand',
                            data: aiData,
                            borderColor: '#10b981',
                            backgroundColor: 'rgba(16, 185, 129, 0.1)',
                            fill: true,
                            tension: 0.3
                        },
                        {
                            label: 'Cloud Solutions Demand',
                            data: cloudData,
                            borderColor: '#34d399',
                            backgroundColor: 'rgba(52, 211, 153, 0.05)',
                            fill: true,
                            tension: 0.3
                        },
                        {
                            label: 'Legacy Maintainer Demand',
                            data: legacyData,
                            borderColor: '#64748b',
                            backgroundColor: 'transparent',
                            borderDash: [5, 5],
                            tension: 0.3
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { labels: { color: colors.text } }
                    },
                    scales: {
                        x: { grid: { color: colors.grid }, ticks: { color: colors.text } },
                        y: { min: 0, beginAtZero: true, grid: { color: colors.grid }, ticks: { color: colors.text } }
                    }
                }
            });
        }

        // L&D ROI Chart
        const ctxRoi = document.getElementById('chart-analytics-roi');
        if (ctxRoi) {
            if (analyticsRoiChart) analyticsRoiChart.destroy();
            
            analyticsRoiChart = new Chart(ctxRoi, {
                type: 'bar',
                data: {
                    labels: ['External Recruitment', 'SkillOS Cohort Upskill'],
                    datasets: [{
                        label: 'Cost per Equivalent Competency ($)',
                        data: [21500, 5800],
                        backgroundColor: ['rgba(100, 116, 139, 0.5)', 'rgba(16, 185, 129, 0.5)'],
                        borderColor: ['#64748b', '#10b981'],
                        borderWidth: 1,
                        borderRadius: 4
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { display: false }
                    },
                    scales: {
                        x: { grid: { color: colors.grid }, ticks: { color: colors.text } },
                        y: { min: 0, beginAtZero: true, grid: { color: colors.grid }, ticks: { color: colors.text } }
                    }
                }
            });
        }
    }

    // Refresh simulation details in Overview
    const refreshOverviewBtn = document.getElementById('btn-refresh-overview');
    if (refreshOverviewBtn) {
        refreshOverviewBtn.addEventListener('click', () => {
            refreshOverviewBtn.innerHTML = '<i class="fa-solid fa-rotate fa-spin"></i> Loading...';
            refreshOverviewBtn.disabled = true;

            const cards = document.querySelectorAll('.card, .metric-card');
            cards.forEach(card => card.style.opacity = '0.5');

            setTimeout(() => {
                cards.forEach(card => card.style.opacity = '1');
                refreshOverviewBtn.innerHTML = '<i class="fa-solid fa-rotate"></i> Refresh Analytics';
                refreshOverviewBtn.disabled = false;
                
                refreshActiveTabContent();
                showToast("Analytics metrics synchronized with directory updates.", "success");
            }, 800);
        });
    }

    // -----------------------------------------------------------------------
    // Sync Log Console Terminal wiring
    // -----------------------------------------------------------------------
    const triggerSyncBtn = document.getElementById('btn-trigger-sync');
    const syncConsole = document.getElementById('sync-console-logs');
    const mainSyncIndicator = document.getElementById('sync-indicator');

    const syncLogSequence = [
        { type: 'system', text: '[SYSTEM] Initializing SkillOS directory bridge daemon...' },
        { type: 'system', text: '[CONNECTING] Handshaking secure Workday OAuth endpoints...' },
        { type: 'success', text: '[SUCCESS] Connection verified. Tenant identity payload: SKILLOS_PROD_01' },
        { type: 'system', text: '[SYNC] Fetching user role metadata blocks...' },
        { type: 'system', text: '[SYNC] Merged core competency structures...' },
        { type: 'success', text: '[SUCCESS] Sync completed. 0 warnings, 0 conflicts.' }
    ];

    if (triggerSyncBtn && syncConsole) {
        triggerSyncBtn.addEventListener('click', () => {
            triggerSyncBtn.innerHTML = '<i class="fa-solid fa-rotate fa-spin"></i> Syncing...';
            triggerSyncBtn.disabled = true;
            syncConsole.innerHTML = '';
            
            if (mainSyncIndicator) {
                mainSyncIndicator.innerHTML = '<span class="status-dot pulsing" style="background-color: var(--warning);"></span><span class="status-text" style="color: var(--warning);">Syncing...</span>';
            }

            let logIndex = 0;
            const logInterval = setInterval(() => {
                if (logIndex < syncLogSequence.length) {
                    const entry = syncLogSequence[logIndex];
                    const div = document.createElement('div');
                    div.className = `log-entry ${entry.type}`;
                    div.innerText = `[${new Date().toLocaleTimeString()}] ${entry.text}`;
                    syncConsole.appendChild(div);
                    syncConsole.scrollTop = syncConsole.scrollHeight;
                    logIndex++;
                } else {
                    clearInterval(logInterval);
                    triggerSyncBtn.innerHTML = '<i class="fa-solid fa-sync fa-spin-hover"></i> Force Global Synchronize';
                    triggerSyncBtn.disabled = false;

                    if (mainSyncIndicator) {
                        mainSyncIndicator.innerHTML = '<span class="status-dot pulsing"></span><span class="status-text">Workday Synced</span>';
                    }
                    showToast("Workday directory databases successfully synchronized.", "success");
                }
            }, 400);
        });
    }

    // -----------------------------------------------------------------------
    // Mobile Sidebar Toggle event listeners
    // -----------------------------------------------------------------------
    const btnSidebarToggle = document.getElementById('btn-sidebar-toggle');
    const mainSidebar = document.getElementById('main-sidebar');
    const sidebarOverlay = document.getElementById('sidebar-overlay');

    if (btnSidebarToggle && mainSidebar && sidebarOverlay) {
        btnSidebarToggle.addEventListener('click', () => {
            mainSidebar.classList.add('active');
            sidebarOverlay.classList.add('active');
        });

        sidebarOverlay.addEventListener('click', () => {
            mainSidebar.classList.remove('active');
            sidebarOverlay.classList.remove('active');
        });

        // Close sidebar when clicking any menu item on mobile
        const menuItems = mainSidebar.querySelectorAll('.menu-item');
        menuItems.forEach(item => {
            item.addEventListener('click', () => {
                if (window.innerWidth <= 768) {
                    mainSidebar.classList.remove('active');
                    sidebarOverlay.classList.remove('active');
                }
            });
        });
    }

    // -----------------------------------------------------------------------
    // Trigger Skill Scan Interactivity
    // -----------------------------------------------------------------------
    const btnRunScanning = document.getElementById('btn-run-scanning');
    if (btnRunScanning) {
        btnRunScanning.addEventListener('click', () => {
            btnRunScanning.disabled = true;
            btnRunScanning.innerHTML = '<i class="fa-solid fa-sync fa-spin"></i> Scanning...';
            
            // Fade the visual gap elements to indicate calculations are running
            const gapStatsCard = document.getElementById('role-gap-stats');
            const gapTable = document.querySelector('#tab-skill-gap table');
            if (gapStatsCard) gapStatsCard.style.opacity = '0.4';
            if (gapTable) gapTable.style.opacity = '0.4';
            
            showToast("Initializing competency directory audit...", "info");
            
            setTimeout(() => {
                showToast("Mapping skill scarcity and abundance distributions...", "info");
            }, 600);
            
            setTimeout(() => {
                if (gapStatsCard) gapStatsCard.style.opacity = '1';
                if (gapTable) gapTable.style.opacity = '1';
                
                btnRunScanning.disabled = false;
                btnRunScanning.innerHTML = '<i class="fa-solid fa-binoculars"></i> Trigger Skill Scan';
                
                // Refresh calculations
                refreshSkillGapTab();
                showToast("Skill scan complete. Gap diagnostics matrix successfully updated.", "success");
            }, 1500);
        });
    }

    // -----------------------------------------------------------------------
    // Curated Learning Recommendations Interactivity
    // -----------------------------------------------------------------------
    const recItems = document.querySelectorAll('.recommendation-item');
    const resModal = document.getElementById('resource-modal');
    const resModalTitle = document.getElementById('resource-modal-title');
    const resModalType = document.getElementById('resource-modal-type');
    const resModalDesc = document.getElementById('resource-modal-desc');
    const resModalIconContainer = document.getElementById('resource-modal-icon-container');
    let resModalBtnAction = document.getElementById('resource-modal-action');
    let resModalBtnAsk = document.getElementById('resource-modal-ask-aria');
    let resModalBtnComplete = document.getElementById('resource-modal-complete');
    let resModalBtnClose = document.getElementById('resource-modal-close');

    // Milestones status variables
    let currentCompletedMilestones = 3;
    const maxMilestones = 7;
    const coachProgressRing = document.querySelector('.coach-progress-ring');
    const progressRingText = document.querySelector('.coach-progress-ring .ring-text');
    const progressSubtextEl = document.querySelector('.progress-subtext');

    let resourcesMeta = [];

    function openResourceModal(data, item) {
        if (!resModal) return;

        // Populate modal content
        if (resModalTitle) resModalTitle.innerText = data.title;
        if (resModalType) resModalType.innerText = data.type;
        if (resModalDesc) resModalDesc.innerText = data.desc;
        if (resModalIconContainer) resModalIconContainer.innerHTML = data.icon;

        // Configure action button text
        if (resModalBtnAction) {
            resModalBtnAction.innerHTML = `<i class="fa-solid fa-arrow-up-right-from-square"></i> ${data.actionText}`;
        }

        // Configure Mark as Completed button text
        if (resModalBtnComplete) {
            if (data.completed) {
                resModalBtnComplete.innerHTML = `<i class="fa-solid fa-check-double"></i> Completed`;
                resModalBtnComplete.disabled = true;
                resModalBtnComplete.style.opacity = '0.5';
            } else {
                resModalBtnComplete.innerHTML = `<i class="fa-solid fa-circle-check"></i> Mark as Completed`;
                resModalBtnComplete.disabled = false;
                resModalBtnComplete.style.opacity = '1';
            }
        }

        // Display modal
        resModal.style.display = 'flex';

        // Setup button listeners (clone to remove old listeners)
        const newAction = resModalBtnAction.cloneNode(true);
        const newAsk = resModalBtnAsk.cloneNode(true);
        const newComplete = resModalBtnComplete.cloneNode(true);
        const newClose = resModalBtnClose.cloneNode(true);

        resModalBtnAction.parentNode.replaceChild(newAction, resModalBtnAction);
        resModalBtnAsk.parentNode.replaceChild(newAsk, resModalBtnAsk);
        resModalBtnComplete.parentNode.replaceChild(newComplete, resModalBtnComplete);
        resModalBtnClose.parentNode.replaceChild(newClose, resModalBtnClose);

        // Update references to point to the active elements in DOM
        resModalBtnAction = newAction;
        resModalBtnAsk = newAsk;
        resModalBtnComplete = newComplete;
        resModalBtnClose = newClose;

        // Re-bind actions
        newClose.addEventListener('click', () => {
            resModal.style.display = 'none';
        });

        newAction.addEventListener('click', () => {
            resModal.style.display = 'none';
            showToast(data.actionMsg, "success");
        });

        newAsk.addEventListener('click', () => {
            resModal.style.display = 'none';
            const tabBtn = document.querySelector('.menu-item[data-tab="ai-coach"]');
            if (tabBtn) tabBtn.click();
            
            if (chatInput) {
                chatInput.value = data.askPrompt;
                handleSendCoachMessage(data.askPrompt);
            }
        });

        newComplete.addEventListener('click', async () => {
            resModal.style.display = 'none';
            if (!data.completed) {
                data.completed = true;
                
                const iconBadge = item.querySelector('.item-icon');
                if (iconBadge) {
                    iconBadge.innerHTML = '<i class="fa-solid fa-circle-check"></i>';
                    iconBadge.style.backgroundColor = 'var(--success)';
                }
                item.style.opacity = '0.7';

                showToast(`Great job! Completed milestone: ${data.title}`, "success");

                // Upskilling effect: Add targeted skill to profile if it was a skill course/lab
                const targetSkill = data.targetSkill;
                if (targetSkill && currentUserData) {
                    const currentSkills = currentUserData.skills || [];
                    if (!currentSkills.map(s => s.toLowerCase()).includes(targetSkill.toLowerCase())) {
                        currentSkills.push(targetSkill);
                        tempSkillsList = [...currentSkills];
                        tempCertsList = [...(currentUserData.certifications || [])];
                        
                        // Recalculate readiness
                        let calculatedReadiness = 0;
                        if (currentUserData.targetRole) {
                            const gap = computeSkillGap(currentSkills, currentUserData.targetRole);
                            if (gap) {
                                calculatedReadiness = gap.readiness;
                            }
                        }
                        
                        // Save changes
                        if (isOfflineDemo) {
                            performLocalSave(currentUserData.name, currentUserData.department, currentUserData.targetRole);
                        } else {
                            const userDocRef = doc(db, 'users', currentUser.uid);
                            try {
                                await updateDoc(userDocRef, {
                                    skills: currentSkills,
                                    learningProgress: calculatedReadiness,
                                    updatedAt: new Date()
                                });
                                showToast(`New Skill Acquired: ${targetSkill}! Profile and metrics synced.`, "success");
                            } catch (e) {
                                console.log("Failed to save acquired skill to Firestore:", e);
                                performLocalSave(currentUserData.name, currentUserData.department, currentUserData.targetRole);
                            }
                        }
                        
                        // Re-trigger dynamic recommendations update
                        generateRecommendedResources(currentUserData.targetRole, currentSkills);
                    }
                }
            }
        });
    }

    function generateRecommendedResources(targetRole, currentSkills) {
        if (!targetRole) {
            const coachProgressTitle = document.querySelector('.coach-progress-info strong');
            if (coachProgressTitle) {
                coachProgressTitle.innerText = "No Active Path";
            }
            if (progressRingText) progressRingText.innerText = "0%";
            if (progressSubtextEl) progressSubtextEl.innerText = "0/0 milestones completed";
            if (coachProgressRing) {
                coachProgressRing.style.background = `radial-gradient(closest-side, var(--bg-sidebar) 79%, transparent 80% 100%), conic-gradient(var(--primary) 0%, var(--border-color) 0)`;
            }
            const recListContainer = document.querySelector('.recommendation-list');
            if (recListContainer) {
                recListContainer.innerHTML = `
                    <div style="text-align:center;padding:16px;color:var(--text-muted);font-size:13px;">
                        <i class="fa-solid fa-circle-info" style="font-size:18px;margin-bottom:8px;display:block;color:var(--primary);"></i>
                        Set a target role in your profile to view upskilling recommendations.
                    </div>
                `;
            }
            return;
        }

        const gap = computeSkillGap(currentSkills, targetRole);
        
        const roleMentors = {
            'Data Analyst': { name: 'Dr. Evelyn Harris', title: 'Principal Data Scientist' },
            'Data Scientist': { name: 'Dr. Evelyn Harris', title: 'Principal Data Scientist' },
            'ML Engineer': { name: 'John Doe', title: 'AI Architect' },
            'Frontend Developer': { name: 'Marcus Sterling', title: 'Lead Frontend Architect' },
            'Backend Developer': { name: 'Sarah Jenkins', title: 'Engineering Director' },
            'Full Stack Developer': { name: 'Sarah Jenkins', title: 'Engineering Director' },
            'Product Manager': { name: 'Marcus Brody', title: 'Head of Product' },
            'UX Designer': { name: 'Jane Lin', title: 'Lead UX Researcher' },
            'DevOps Engineer': { name: 'David Vance', title: 'Cloud Infrastructure Lead' },
            'Marketing Manager': { name: 'Laura Bailey', title: 'VP of Marketing' },
            'Sales Manager': { name: 'Jim Halpert', title: 'Sales Director' },
            'Engineering Manager': { name: 'Sarah Jenkins', title: 'Engineering Director' },
            'CHRO / HR Leader': { name: 'Sarah Jenkins', title: 'CHRO / HR Leader' }
        };

        const mentorInfo = roleMentors[targetRole] || { name: 'Sarah Jenkins', title: 'Engineering Director' };

        let missing = [];
        if (gap && gap.missingRequired.length > 0) {
            missing = gap.missingRequired;
        } else if (gap && gap.required.length > 0) {
            missing = gap.missingPreferred.length > 0 ? gap.missingPreferred : gap.required;
        } else {
            missing = ['Industry Competencies'];
        }

        const skill1 = missing[0] || 'Core Fundamentals';
        const skill2 = missing[1] || missing[0] || 'Practical Projects';

        resourcesMeta = [
            {
                title: `${skill1} Mastery Bootcamp`,
                type: "Video Course • 8 hours remaining",
                icon: '<i class="fa-solid fa-circle-play text-indigo" style="color: var(--primary);"></i>',
                desc: `Accelerate your expertise in ${skill1} with hands-on video tutorials, theory walkthroughs, and conceptual blueprints tailored specifically for the ${targetRole} roadmap.`,
                askPrompt: `Tell me more about the ${skill1} Mastery Bootcamp course and how I can prepare for it.`,
                actionText: "Launch Video Course",
                actionMsg: `Launching '${skill1} Mastery Bootcamp' course player...`,
                targetSkill: skill1,
                completed: false
            },
            {
                title: `${skill2} Practical Labs`,
                type: "Lab Exercise • 4 practical units",
                icon: '<i class="fa-solid fa-flask-vial text-purple" style="color: #8b5cf6;"></i>',
                desc: `Build, compile, and run real-world sandboxed container units practicing ${skill2} skills. Perfect for hands-on application of concepts.`,
                askPrompt: `How can I complete the ${skill2} Practical Labs and what milestones should I target?`,
                actionText: "Open Laboratory Sandbox",
                actionMsg: `Spinning up ${skill2} sandbox environment...`,
                targetSkill: skill2,
                completed: false
            },
            {
                title: `Match: Mentor ${mentorInfo.name} (${mentorInfo.title})`,
                type: "Collaboration • Schedule 1:1",
                icon: '<i class="fa-solid fa-users-viewfinder text-emerald" style="color: var(--success);"></i>',
                desc: `Connect with ${mentorInfo.name}, a seasoned ${mentorInfo.title} with years of domain experience. Schedule a 1:1 mentorship chat to review your upskilling trajectory.`,
                askPrompt: `What topics should I discuss with Mentor ${mentorInfo.name} during my 1:1 ${targetRole} mentorship session?`,
                actionText: "Schedule Session",
                actionMsg: `Opening Mentor ${mentorInfo.name}'s booking calendar...`,
                targetSkill: null,
                completed: false
            }
        ];

        const coachProgressTitle = document.querySelector('.coach-progress-info strong');
        if (coachProgressTitle) {
            coachProgressTitle.innerText = `${targetRole} Transition`;
        }

        const recListContainer = document.querySelector('.recommendation-list');
        if (recListContainer) {
            recListContainer.innerHTML = '';
            
            if (gap) {
                currentCompletedMilestones = gap.matched.length;
                const max = gap.required.length || 7;
                const percentage = Math.round((currentCompletedMilestones / max) * 100);
                if (progressRingText) progressRingText.innerText = `${percentage}%`;
                if (progressSubtextEl) progressSubtextEl.innerText = `${currentCompletedMilestones}/${max} milestones completed`;
                if (coachProgressRing) {
                    coachProgressRing.style.background = `radial-gradient(closest-side, var(--bg-sidebar) 79%, transparent 80% 100%), conic-gradient(var(--primary) ${percentage}%, var(--border-color) 0)`;
                }
            }

            resourcesMeta.forEach((res, index) => {
                const recItem = document.createElement('div');
                recItem.className = 'recommendation-item';
                recItem.style.cursor = 'pointer';
                
                let iconClass = 'bg-indigo';
                if (res.type.includes('Lab')) iconClass = 'bg-purple';
                if (res.type.includes('Collaboration')) iconClass = 'bg-emerald';

                recItem.innerHTML = `
                    <div class="item-icon ${iconClass}">${res.icon}</div>
                    <div class="item-info">
                        <h5>${res.title}</h5>
                        <span>${res.type}</span>
                    </div>
                `;

                recItem.addEventListener('click', () => {
                    openResourceModal(res, recItem);
                });

                recListContainer.appendChild(recItem);
            });
        }
    }

    // Close on clicking outside modal content
    if (resModal) {
        resModal.addEventListener('click', (e) => {
            if (e.target === resModal) {
                resModal.style.display = 'none';
            }
        });
    }

    function populateTrajectoryEmployees() {
        if (!cpEmployee) return;
        const currentSel = cpEmployee.value;
        cpEmployee.innerHTML = '';

        // Option 1: Simulated / Custom Profile
        const optCustom = document.createElement('option');
        optCustom.value = 'custom';
        optCustom.innerText = 'Simulated Profile (Custom)';
        cpEmployee.appendChild(optCustom);

        // Option 2: Active logged-in user
        if (currentUserData) {
            const optMe = document.createElement('option');
            optMe.value = 'me';
            optMe.innerText = `${currentUserData.name || 'You'} (Logged-in User)`;
            cpEmployee.appendChild(optMe);
        }

        // Option 3: Other synced enterprise database users
        allDbUsers.forEach(u => {
            if (currentUser && u.uid === currentUser.uid) return;
            if (u.name) {
                const opt = document.createElement('option');
                opt.value = u.uid;
                opt.innerText = `${u.name} (${capitalizeWord(u.department || 'Engineering')})`;
                cpEmployee.appendChild(opt);
            }
        });

        // Restore selection if valid
        if ([...cpEmployee.options].some(o => o.value === currentSel)) {
            cpEmployee.value = currentSel;
        } else {
            cpEmployee.value = currentUserData ? 'me' : 'custom';
        }

        // Trigger change event to update text inputs automatically
        cpEmployee.dispatchEvent(new Event('change'));
    }

    // Helper functions
    function getInitials(name) {
        if (!name) return '??';
        const parts = name.split(/[\s@._\-]+/);
        if (parts.length >= 2) {
            return (parts[0][0] + parts[1][0]).toUpperCase();
        }
        return name.substring(0, 2).toUpperCase();
    }

    function capitalizeWord(w) {
        if (!w) return '';
        return w.split(' ').map(x => x.charAt(0).toUpperCase() + x.slice(1)).join(' ');
    }

    function createEmptyLabel(text) {
        const p = document.createElement('p');
        p.style.cssText = 'color:var(--text-muted);font-size:13px;';
        p.innerText = text;
        return p;
    }
});
