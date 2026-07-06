/* ==========================================================================
   SkillOS Assignment & Submissions Orchestrator (js/assignments.js)
   Shared JS module (pure data layer and validation logic, no UI/DOM)
   ========================================================================== */

import { db } from '../firebase/firebase-config.js';
import {
    collection,
    doc,
    addDoc,
    getDoc,
    getDocs,
    updateDoc,
    query,
    where,
    orderBy,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

/**
 * Creates a new assignment after performing role-based security checks.
 * L&D and CHRO can create assignments of any scope (including org-wide).
 * Team Leads/Managers can only assign to employees under their direct management.
 *
 * @param {Object} data - The assignment details.
 * @param {string} data.title - Title of the assignment.
 * @param {string} data.type - Assignment type ("skill"|"homework"|"test"|"course").
 * @param {Object} data.assignedTo - Target definition.
 * @param {string} data.assignedTo.scope - Scope ("employee"|"team"|"department"|"org").
 * @param {Array<string>} data.assignedTo.targetIds - List of target IDs (e.g. employee UIDs, department names).
 * @param {Object} data.content - The assignment content.
 * @param {string} data.content.skillId - Associated skill ID.
 * @param {Array<string>} data.content.questions - Array of question strings.
 * @param {Array<string>} data.content.resourceLinks - Supplemental training links.
 * @param {any} data.dueDate - Due date timestamp/object.
 * @param {string} data.priority - Priority ("low"|"medium"|"high").
 * @param {string} data.status - Lifecycle status ("draft"|"published"|"archived").
 * @param {Object} currentUser - The current user profile data from the users collection.
 * @param {string} currentUser.uid - The user's UID.
 * @param {string} currentUser.role - The user's role (e.g. 'ld', 'chro', 'teamlead', 'manager').
 * @returns {Promise<string>} The created assignment document ID.
 */
export async function createAssignment(data, currentUser) {
    if (!currentUser || !currentUser.role) {
        throw new Error("Unauthorized: User profile and role are required.");
    }

    const role = currentUser.role;

    // Role-based validation (second line of defense)
    if (role === 'teamlead' || role === 'manager') {
        if (data.assignedTo.scope !== 'employee') {
            throw new Error("Access Denied: Team Leads can only create assignments scoped directly to employees.");
        }

        // Fetch direct reports to verify ownership of all targetIds
        const reportsQuery = query(collection(db, 'users'), where('managerId', '==', currentUser.uid));
        const reportsSnap = await getDocs(reportsQuery);
        const reportIds = reportsSnap.docs.map(doc => doc.id);

        const invalidTargets = data.assignedTo.targetIds.filter(id => !reportIds.includes(id));
        if (invalidTargets.length > 0) {
            throw new Error("Access Denied: You can only assign tasks to employees under your direct management.");
        }
    } else if (role !== 'ld' && role !== 'chro' && role !== 'ceo' && role !== 'admin') {
        throw new Error(`Access Denied: Role '${role}' is not authorized to create assignments.`);
    }

    const assignmentDoc = {
        ...data,
        createdBy: {
            uid: currentUser.uid,
            role: role
        },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
    };

    const docRef = await addDoc(collection(db, 'assignments'), assignmentDoc);
    return docRef.id;
}

/**
 * Retrieves all assignments created by a specific user.
 *
 * @param {string} uid - The creator's user ID.
 * @returns {Promise<Array<Object>>} List of assignment documents including document IDs.
 */
export async function getAssignmentsCreatedBy(uid) {
    if (!uid) throw new Error("User ID is required.");

    const q = query(
        collection(db, 'assignments'),
        where('createdBy.uid', '==', uid)
    );
    
    const snap = await getDocs(q);
    const list = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    
    // Sort in-memory to prevent requiring composite index in Firebase
    list.sort((a, b) => {
        const tA = a.createdAt?.seconds || 0;
        const tB = b.createdAt?.seconds || 0;
        return tB - tA;
    });
    
    return list;
}

/**
 * Retrieves all published assignments applicable to a specific employee.
 * Dynamically resolves org-wide, team, department, and direct employee assignments.
 *
 * @param {string} employeeId - The employee's user ID.
 * @returns {Promise<Array<Object>>} A distinct list of active assignments, ordered by createdAt descending.
 */
export async function getAssignmentsForEmployee(employeeId) {
    if (!employeeId) throw new Error("Employee ID is required.");

    // Fetch the employee's department and team details for scope resolution (fallback gracefully if not found)
    let dept = 'general';
    let team = '';
    const empDoc = await getDoc(doc(db, 'users', employeeId));
    if (empDoc.exists()) {
        const emp = empDoc.data();
        dept = emp.department || 'general';
        team = emp.department || '';
    }

    const assignmentsMap = new Map();

    const addAssignmentsFromSnap = (snap) => {
        snap.docs.forEach(doc => {
            if (doc.data().status === 'published') {
                assignmentsMap.set(doc.id, { id: doc.id, ...doc.data() });
            }
        });
    };

    // 1. Resolve Org-Wide Scope
    const qOrg = query(
        collection(db, 'assignments'),
        where('status', '==', 'published'),
        where('assignedTo.scope', '==', 'org')
    );
    const snapOrg = await getDocs(qOrg);
    addAssignmentsFromSnap(snapOrg);

    // 2. Resolve Direct Employee targetIds Scope
    const qEmp = query(
        collection(db, 'assignments'),
        where('status', '==', 'published'),
        where('assignedTo.scope', '==', 'employee'),
        where('assignedTo.targetIds', 'array-contains', employeeId)
    );
    const snapEmp = await getDocs(qEmp);
    addAssignmentsFromSnap(snapEmp);

    // 3. Resolve Department Scope
    if (dept) {
        const qDept = query(
            collection(db, 'assignments'),
            where('status', '==', 'published'),
            where('assignedTo.scope', '==', 'department'),
            where('assignedTo.targetIds', 'array-contains', dept)
        );
        const snapDept = await getDocs(qDept);
        addAssignmentsFromSnap(snapDept);
    }

    // 4. Resolve Team Scope
    if (team) {
        const qTeam = query(
            collection(db, 'assignments'),
            where('status', '==', 'published'),
            where('assignedTo.scope', '==', 'team'),
            where('assignedTo.targetIds', 'array-contains', team)
        );
        const snapTeam = await getDocs(qTeam);
        addAssignmentsFromSnap(snapTeam);
    }

    // Convert distinct map items to a sorted array (newest first)
    const list = Array.from(assignmentsMap.values());
    list.sort((a, b) => {
        const tA = a.createdAt?.seconds || 0;
        const tB = b.createdAt?.seconds || 0;
        return tB - tA;
    });

    return list;
}

/**
 * Updates the status of an existing assignment (e.g. draft -> published, or archiving).
 *
 * @param {string} assignmentId - The assignment's document ID.
 * @param {string} status - The target status ("draft"|"published"|"archived").
 * @returns {Promise<void>}
 */
export async function updateAssignmentStatus(assignmentId, status) {
    if (!assignmentId) throw new Error("Assignment ID is required.");
    
    const validStatuses = ["draft", "published", "archived"];
    if (!validStatuses.includes(status)) {
        throw new Error(`Invalid status: ${status}. Must be one of ${validStatuses.join(", ")}`);
    }

    const docRef = doc(db, 'assignments', assignmentId);
    await updateDoc(docRef, {
        status: status,
        updatedAt: serverTimestamp()
    });
}

/**
 * Creates or updates an employee's assignment submission, setting status to "submitted".
 *
 * @param {string} assignmentId - The ID of the assignment.
 * @param {string} employeeId - The UID of the submitting employee.
 * @param {Array<any>} answers - The list of answers submitted.
 * @returns {Promise<string>} The submission document ID.
 */
export async function submitAssignment(assignmentId, employeeId, answers) {
    if (!assignmentId || !employeeId) {
        throw new Error("Missing required submission fields: assignmentId, employeeId.");
    }

    // Check if an existing submission exists for this user + assignment (to prevent duplicates)
    const q = query(
        collection(db, 'assignmentSubmissions'),
        where('assignmentId', '==', assignmentId),
        where('employeeId', '==', employeeId)
    );
    const snap = await getDocs(q);

    const submissionDoc = {
        assignmentId,
        employeeId,
        answers: answers || [],
        status: 'submitted',
        completedAt: serverTimestamp()
    };

    if (!snap.empty) {
        const docId = snap.docs[0].id;
        const docRef = doc(db, 'assignmentSubmissions', docId);
        await updateDoc(docRef, submissionDoc);
        return docId;
    } else {
        const docRef = await addDoc(collection(db, 'assignmentSubmissions'), {
            ...submissionDoc,
            approved: false,
            score: null,
            aiEvaluation: null,
            reviewedBy: null
        });
        return docRef.id;
    }
}

/**
 * Reviews and grades a submission, used by Team Lead or L&D to approve or adjust scores.
 *
 * @param {string} submissionId - The submission document ID.
 * @param {string} reviewerUid - The UID of the reviewer.
 * @param {boolean} approved - Whether the submission is approved.
 * @param {number} overrideScore - The manual grade/score to apply.
 * @returns {Promise<void>}
 */
export async function reviewSubmission(submissionId, reviewerUid, approved, overrideScore) {
    if (!submissionId) throw new Error("Submission ID is required.");
    if (!reviewerUid) throw new Error("Reviewer UID is required.");

    const subDocRef = doc(db, 'assignmentSubmissions', submissionId);
    const subDoc = await getDoc(subDocRef);
    if (!subDoc.exists()) {
        throw new Error(`Submission document with ID ${submissionId} not found.`);
    }

    await updateDoc(subDocRef, {
        approved: approved ?? false,
        score: overrideScore !== undefined ? overrideScore : null,
        reviewedBy: reviewerUid,
        status: 'graded',
        updatedAt: serverTimestamp()
    });

    // Auto-credit skills to employee's profile upon approval + passing score (>= 80%)
    if (approved && overrideScore >= 80) {
        const subData = subDoc.data();
        const employeeId = subData.employeeId;
        const assignmentId = subData.assignmentId;

        if (employeeId && assignmentId) {
            try {
                const assignDocRef = doc(db, 'assignments', assignmentId);
                const assignDoc = await getDoc(assignDocRef);
                if (assignDoc.exists()) {
                    const assignData = assignDoc.data();
                    const title = (assignData.title || '').toLowerCase();
                    const description = (assignData.description || '').toLowerCase();

                    // Get current employee profile
                    const empDocRef = doc(db, 'users', employeeId);
                    const empDoc = await getDoc(empDocRef);
                    if (empDoc.exists()) {
                        const empData = empDoc.data();
                        const currentSkills = empData.skills || [];
                        const targetRole = empData.targetRole;

                        // Master list of all skills for parsing
                        const allSkills = [
                            'Python', 'SQL', 'R', 'Tableau', 'Power BI', 'Excel Advanced', 'Machine Learning', 'Deep Learning', 'Data Wrangling', 'Statistics', 'Pandas', 'NumPy', 'Scikit-learn', 'TensorFlow', 'PyTorch',
                            'JavaScript', 'TypeScript', 'React', 'Node.js', 'Java', 'C++', 'Go', 'Rust', 'Kubernetes', 'Docker', 'AWS', 'Azure', 'GCP', 'CI/CD', 'Terraform', 'REST APIs', 'GraphQL', 'Microservices', 'HTML/CSS',
                            'Product Strategy', 'User Research', 'Wireframing', 'Figma', 'Adobe XD', 'UX Writing', 'A/B Testing', 'Agile', 'Scrum', 'Roadmapping', 'Stakeholder Management', 'OKR Framework',
                            'SEO/SEM', 'Google Analytics', 'HubSpot', 'Salesforce', 'CRM', 'Content Strategy', 'Email Marketing', 'Social Media', 'Copywriting', 'Lead Generation', 'Account Management', 'Negotiation',
                            'Team Leadership', 'Executive Communication', 'Coaching', 'Conflict Resolution', 'Change Management', 'Strategic Thinking', 'Emotional Intelligence', 'Presentation Skills', 'Project Management',
                            'Financial Modeling', 'Excel', 'Budgeting', 'Risk Analysis', 'Supply Chain', 'Lean Six Sigma', 'Process Optimization', 'Vendor Management', 'ERP Systems'
                        ];

                        const matchedSkills = [];
                        allSkills.forEach(skill => {
                            const sLower = skill.toLowerCase();
                            if (title.includes(sLower) || description.includes(sLower)) {
                                matchedSkills.push(skill);
                            }
                        });

                        // Role-specific mapping fallback logic for generic assignments
                        if (matchedSkills.length === 0 && targetRole) {
                            const roleSkills = {
                                'Data Analyst': ['SQL', 'Python', 'Excel Advanced', 'Tableau', 'Statistics', 'Data Wrangling'],
                                'Data Scientist': ['Python', 'Machine Learning', 'SQL', 'Statistics', 'Pandas', 'Scikit-learn'],
                                'ML Engineer': ['Python', 'Machine Learning', 'TensorFlow', 'Docker', 'Kubernetes', 'Scikit-learn'],
                                'Frontend Developer': ['JavaScript', 'TypeScript', 'React', 'HTML/CSS', 'REST APIs', 'Figma'],
                                'Backend Developer': ['Node.js', 'Java', 'REST APIs', 'SQL', 'Docker', 'AWS'],
                                'Full Stack Developer': ['JavaScript', 'React', 'Node.js', 'SQL', 'REST APIs', 'Docker'],
                                'Product Manager': ['Product Strategy', 'Agile', 'Roadmapping', 'Stakeholder Management', 'User Research', 'A/B Testing'],
                                'UX Designer': ['Figma', 'User Research', 'Wireframing', 'UX Writing', 'Adobe XD', 'A/B Testing'],
                                'DevOps Engineer': ['Kubernetes', 'Docker', 'CI/CD', 'Terraform', 'AWS']
                            };
                            const reqs = roleSkills[targetRole] || [];
                            reqs.forEach(skill => {
                                const sLower = skill.toLowerCase();
                                if (title.includes('cloud') && (sLower === 'aws' || sLower === 'azure' || sLower === 'gcp' || sLower === 'docker')) {
                                    matchedSkills.push(skill);
                                } else if (title.includes('data') && (sLower === 'sql' || sLower === 'python' || sLower === 'tableau' || sLower === 'statistics')) {
                                    matchedSkills.push(skill);
                                } else if (title.includes('ml') || title.includes('machine learning') || title.includes('ai')) {
                                    if (sLower === 'machine learning' || sLower === 'python' || sLower === 'scikit-learn' || sLower === 'tensorflow') {
                                        matchedSkills.push(skill);
                                    }
                                }
                            });
                        }

                        // Last resort fallback
                        if (matchedSkills.length === 0) {
                            const found = allSkills.find(s => title.includes(s.toLowerCase()) || s.toLowerCase().includes(title));
                            if (found) {
                                matchedSkills.push(found);
                            } else {
                                const capTitle = title.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
                                matchedSkills.push(capTitle);
                            }
                        }

                        const updatedSkills = Array.from(new Set([...currentSkills, ...matchedSkills]));
                        await updateDoc(empDocRef, {
                            skills: updatedSkills
                        });

                        // Auto-issue a SkillOS Certificate of Completion for the earned skill
                        const firstSkill = matchedSkills[0] || 'Upskilling Completion';
                        const certQ = query(
                            collection(db, 'certificates'),
                            where('uid', '==', employeeId),
                            where('skillName', '==', firstSkill)
                        );
                        const certSnap = await getDocs(certQ);
                        if (certSnap.empty) {
                            await addDoc(collection(db, 'certificates'), {
                                uid: employeeId,
                                skillName: firstSkill,
                                issuedAt: serverTimestamp(),
                                grade: overrideScore,
                                type: 'task'
                            });
                            console.log(`Issued SkillOS Certificate of Completion to employee ${employeeId} for skill: ${firstSkill}`);
                        }
                    }
                }
            } catch (err) {
                console.error("Auto-crediting skills failed:", err);
            }
        }
    }
}

/**
 * Fetches all submissions matching a given assignment ID.
 *
 * @param {string} assignmentId - The ID of the assignment.
 * @returns {Promise<Array<Object>>} List of submission records with document IDs.
 */
export async function getSubmissionsForAssignment(assignmentId) {
    if (!assignmentId) throw new Error("Assignment ID is required.");

    const q = query(
        collection(db, 'assignmentSubmissions'),
        where('assignmentId', '==', assignmentId)
    );
    const snap = await getDocs(q);
    return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}

/**
 * Aggregates submission status counts for all employees managed by a manager.
 * Grouped into not_started, in_progress, submitted, and graded states.
 *
 * @param {string} managerUid - The manager's user ID.
 * @returns {Promise<Object>} Object containing aggregate status counts.
 */
export async function getTeamSubmissionStatus(managerUid) {
    if (!managerUid) throw new Error("Manager UID is required.");

    // 1. Fetch all active employees under this manager
    const employeesQuery = query(
        collection(db, 'users'), 
        where('role', '==', 'employee'), 
        where('managerId', '==', managerUid)
    );
    const employeesSnap = await getDocs(employeesQuery);
    const employees = employeesSnap.docs.map(doc => ({ uid: doc.id, ...doc.data() }));

    const stats = {
        not_started: 0,
        in_progress: 0,
        submitted: 0,
        graded: 0
    };

    if (employees.length === 0) return stats;

    const employeeIds = employees.map(e => e.uid);

    // 2. Fetch all submissions by these employees
    const submissionsSnap = await getDocs(collection(db, 'assignmentSubmissions'));
    const submissions = submissionsSnap.docs
        .map(doc => doc.data())
        .filter(sub => employeeIds.includes(sub.employeeId));

    // Create a fast lookup map: employeeId_assignmentId -> status
    const submissionLookup = new Map();
    submissions.forEach(sub => {
        submissionLookup.set(`${sub.employeeId}_${sub.assignmentId}`, sub.status);
    });

    // 3. Fetch all active published assignments
    const assignmentsSnap = await getDocs(
        query(collection(db, 'assignments'), where('status', '==', 'published'))
    );
    const assignments = assignmentsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    // 4. Cross reference assignments and employee scopes to calculate status aggregates
    employees.forEach(emp => {
        const dept = emp.department || 'general';
        const team = emp.team || '';

        assignments.forEach(assign => {
            const scope = assign.assignedTo?.scope;
            const targetIds = assign.assignedTo?.targetIds || [];
            let isAssigned = false;

            if (scope === 'org') {
                isAssigned = true;
            } else if (scope === 'employee' && targetIds.includes(emp.uid)) {
                isAssigned = true;
            } else if (scope === 'department' && targetIds.includes(dept)) {
                isAssigned = true;
            } else if (scope === 'team' && targetIds.includes(team)) {
                isAssigned = true;
            }

            if (isAssigned) {
                const subStatus = submissionLookup.get(`${emp.uid}_${assign.id}`) || 'not_started';
                if (stats[subStatus] !== undefined) {
                    stats[subStatus]++;
                } else {
                    stats.not_started++;
                }
            }
        });
    });

    return stats;
}

/**
 * Generates an organization-wide submission statistics report grouped by department.
 * Used for CEO & CHRO dashboard aggregation.
 *
 * @returns {Promise<Object>} Aggregated metrics grouped by department name.
 */
export async function getOrgSubmissionStats() {
    // 1. Fetch all active employees
    const employeesQuery = query(collection(db, 'users'), where('role', '==', 'employee'));
    const employeesSnap = await getDocs(employeesQuery);
    const employees = employeesSnap.docs.map(doc => ({ uid: doc.id, ...doc.data() }));

    // 2. Fetch all published assignments
    const assignmentsSnap = await getDocs(
        query(collection(db, 'assignments'), where('status', '==', 'published'))
    );
    const assignments = assignmentsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    // 3. Fetch all submissions
    const submissionsSnap = await getDocs(collection(db, 'assignmentSubmissions'));
    const submissions = submissionsSnap.docs.map(doc => doc.data());

    // Create a fast lookup map: employeeId_assignmentId -> status
    const submissionLookup = new Map();
    submissions.forEach(sub => {
        submissionLookup.set(`${sub.employeeId}_${sub.assignmentId}`, sub.status);
    });

    const orgStats = {};

    // 4. Map cross references grouped by department
    employees.forEach(emp => {
        const dept = emp.department || 'general';
        const team = emp.team || '';

        if (!orgStats[dept]) {
            orgStats[dept] = {
                not_started: 0,
                in_progress: 0,
                submitted: 0,
                graded: 0
            };
        }

        assignments.forEach(assign => {
            const scope = assign.assignedTo?.scope;
            const targetIds = assign.assignedTo?.targetIds || [];
            let isAssigned = false;

            if (scope === 'org') {
                isAssigned = true;
            } else if (scope === 'employee' && targetIds.includes(emp.uid)) {
                isAssigned = true;
            } else if (scope === 'department' && targetIds.includes(dept)) {
                isAssigned = true;
            } else if (scope === 'team' && targetIds.includes(team)) {
                isAssigned = true;
            }

            if (isAssigned) {
                const subStatus = submissionLookup.get(`${emp.uid}_${assign.id}`) || 'not_started';
                if (orgStats[dept][subStatus] !== undefined) {
                    orgStats[dept][subStatus]++;
                } else {
                    orgStats[dept].not_started++;
                }
            }
        });
    });

    return orgStats;
}
