/* ==========================================================================
   SkillOS Analytics Engine (js/analytics.js)
   Shared JS module (pure mathematics/computations, no DOM or charts)
   ========================================================================== */

import { db } from '../firebase/firebase-config.js';
import {
    collection,
    getDocs,
    query,
    where
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Helper: Standardizes Firestore timestamps, ISO strings, or JS Dates to milliseconds
const toMs = (dateField) => {
    if (!dateField) return 0;
    if (typeof dateField.toDate === 'function') {
        return dateField.toDate().getTime();
    }
    if (dateField.seconds !== undefined) {
        return dateField.seconds * 1000;
    }
    return new Date(dateField).getTime();
};

/**
 * Computes the completion percentage of assignments for a specific department.
 * "Readiness" is the percentage of applicable assignments that have been submitted or graded.
 *
 * @param {string} departmentId - Name/ID of the department.
 * @returns {Promise<number>} Readiness percentage (0 to 100). Returns 100 if no assignments are active.
 */
export async function getDepartmentReadiness(departmentId) {
    if (!departmentId) throw new Error("Department ID is required.");

    // 1. Fetch all employees in this department
    const empQuery = query(
        collection(db, 'users'), 
        where('role', '==', 'employee'), 
        where('department', '==', departmentId)
    );
    const empSnap = await getDocs(empQuery);
    const employees = empSnap.docs.map(doc => ({ uid: doc.id, ...doc.data() }));

    if (employees.length === 0) return 100;

    // 2. Fetch all published assignments
    const assignmentsSnap = await getDocs(
        query(collection(db, 'assignments'), where('status', '==', 'published'))
    );
    const assignments = assignmentsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    // 3. Fetch all submissions
    const submissionsSnap = await getDocs(collection(db, 'assignmentSubmissions'));
    const submissions = submissionsSnap.docs.map(doc => doc.data());

    // Create a fast lookup map: employeeId_assignmentId -> submissionStatus
    const subLookup = new Map();
    submissions.forEach(sub => {
        subLookup.set(`${sub.employeeId}_${sub.assignmentId}`, sub.status);
    });

    let totalAssigned = 0;
    let completedCount = 0;

    // 4. Resolve scopes for each employee and check submission statuses
    employees.forEach(emp => {
        const team = emp.team || '';

        assignments.forEach(assign => {
            const scope = assign.assignedTo?.scope;
            const targetIds = assign.assignedTo?.targetIds || [];
            let isAssigned = false;

            if (scope === 'org') {
                isAssigned = true;
            } else if (scope === 'employee' && targetIds.includes(emp.uid)) {
                isAssigned = true;
            } else if (scope === 'department' && targetIds.includes(departmentId)) {
                isAssigned = true;
            } else if (scope === 'team' && targetIds.includes(team)) {
                isAssigned = true;
            }

            if (isAssigned) {
                totalAssigned++;
                const status = subLookup.get(`${emp.uid}_${assign.id}`);
                if (status === 'submitted' || status === 'graded') {
                    completedCount++;
                }
            }
        });
    });

    if (totalAssigned === 0) return 100;
    return Math.round((completedCount / totalAssigned) * 100);
}

/**
 * Computes the organization-wide readiness index.
 * Calculates a weighted average based on employee population in each department.
 *
 * @returns {Promise<number>} Weighted org readiness percentage.
 */
export async function getOrgReadinessIndex() {
    // 1. Fetch all employees to identify active departments and employee distribution
    const empQuery = query(collection(db, 'users'), where('role', '==', 'employee'));
    const empSnap = await getDocs(empQuery);
    const employees = empSnap.docs.map(doc => doc.data());

    if (employees.length === 0) return 100;

    // Group employees count by department
    const deptDistribution = {};
    employees.forEach(emp => {
        const dept = emp.department || 'general';
        deptDistribution[dept] = (deptDistribution[dept] || 0) + 1;
    });

    let weightedSum = 0;
    let totalPopulation = 0;

    // 2. Calculate department readiness and apply weight
    const departments = Object.keys(deptDistribution);
    for (const dept of departments) {
        const population = deptDistribution[dept];
        const readiness = await getDepartmentReadiness(dept);
        
        weightedSum += readiness * population;
        totalPopulation += population;
    }

    if (totalPopulation === 0) return 100;
    return Math.round(weightedSum / totalPopulation);
}

/**
 * Identifies departments whose readiness is below a threshold for assignments due within 7 days.
 * Includes past-due assignments that remain incomplete.
 *
 * @param {number} [threshold=50] - At-risk completion threshold (0 to 100).
 * @returns {Promise<Array<Object>>} List of at-risk departments with metrics.
 */
export async function getAtRiskDepartments(threshold = 50) {
    const now = Date.now();
    const sevenDaysFromNow = now + 7 * 24 * 60 * 60 * 1000;

    // 1. Fetch all employees to build department-employee mapping
    const empQuery = query(collection(db, 'users'), where('role', '==', 'employee'));
    const empSnap = await getDocs(empQuery);
    const employees = empSnap.docs.map(doc => ({ uid: doc.id, ...doc.data() }));

    if (employees.length === 0) return [];

    // Group UIDs by department
    const deptGroups = {};
    employees.forEach(emp => {
        const dept = emp.department || 'general';
        if (!deptGroups[dept]) deptGroups[dept] = [];
        deptGroups[dept].push(emp);
    });

    // 2. Fetch published assignments due within the next 7 days (or past-due)
    const assignmentsSnap = await getDocs(
        query(collection(db, 'assignments'), where('status', '==', 'published'))
    );
    const nearAssignments = assignmentsSnap.docs
        .map(doc => ({ id: doc.id, ...doc.data() }))
        .filter(assign => {
            if (!assign.dueDate) return false;
            const dueMs = toMs(assign.dueDate);
            return dueMs <= sevenDaysFromNow; // anything due in 7 days or past-due
        });

    if (nearAssignments.length === 0) return [];

    // 3. Fetch submissions
    const submissionsSnap = await getDocs(collection(db, 'assignmentSubmissions'));
    const submissions = submissionsSnap.docs.map(doc => doc.data());
    
    const subLookup = new Map();
    submissions.forEach(sub => {
        subLookup.set(`${sub.employeeId}_${sub.assignmentId}`, sub.status);
    });

    const atRiskList = [];

    // 4. Calculate critical readiness for each department
    const departments = Object.keys(deptGroups);
    for (const dept of departments) {
        const deptEmps = deptGroups[dept];
        let totalAssigned = 0;
        let completedCount = 0;

        deptEmps.forEach(emp => {
            const team = emp.team || '';

            nearAssignments.forEach(assign => {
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
                    totalAssigned++;
                    const status = subLookup.get(`${emp.uid}_${assign.id}`);
                    if (status === 'submitted' || status === 'graded') {
                        completedCount++;
                    }
                }
            });
        });

        const readiness = totalAssigned > 0 ? Math.round((completedCount / totalAssigned) * 100) : 100;

        if (readiness < threshold) {
            atRiskList.push({
                department: dept,
                readiness: readiness,
                totalAssignedNearTerm: totalAssigned,
                completedNearTerm: completedCount,
                threshold
            });
        }
    }

    return atRiskList;
}

/**
 * Returns counts along a completion funnel (assigned -> in_progress -> submitted -> graded).
 * Scoped to org-wide, a specific department, or a specific team.
 *
 * @param {string} scope - Scope filter ("org"|"department"|"team").
 * @param {string} [scopeId] - The specific department name, team name, or null (if scope is 'org').
 * @returns {Promise<Object>} Funnel counts (assigned, in_progress, submitted, graded, not_started).
 */
export async function getCompletionFunnel(scope, scopeId) {
    const validScopes = ["org", "department", "team"];
    if (!validScopes.includes(scope)) {
        throw new Error(`Invalid scope: ${scope}. Must be one of ${validScopes.join(", ")}`);
    }

    // 1. Fetch targeted employees based on scope filters
    let empQuery = query(collection(db, 'users'), where('role', '==', 'employee'));
    if (scope === 'department' && scopeId) {
        empQuery = query(empQuery, where('department', '==', scopeId));
    } else if (scope === 'team' && scopeId) {
        empQuery = query(empQuery, where('team', '==', scopeId));
    }
    
    const empSnap = await getDocs(empQuery);
    const employees = empSnap.docs.map(doc => ({ uid: doc.id, ...doc.data() }));

    const funnel = {
        assigned: 0,
        not_started: 0,
        in_progress: 0,
        submitted: 0,
        graded: 0
    };

    if (employees.length === 0) return funnel;

    // 2. Fetch all published assignments
    const assignmentsSnap = await getDocs(
        query(collection(db, 'assignments'), where('status', '==', 'published'))
    );
    const assignments = assignmentsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    // 3. Fetch submissions
    const submissionsSnap = await getDocs(collection(db, 'assignmentSubmissions'));
    const submissions = submissionsSnap.docs.map(doc => doc.data());

    const subLookup = new Map();
    submissions.forEach(sub => {
        subLookup.set(`${sub.employeeId}_${sub.assignmentId}`, sub.status);
    });

    // 4. Trace the funnel paths
    employees.forEach(emp => {
        const empDept = emp.department || 'general';
        const empTeam = emp.team || '';

        assignments.forEach(assign => {
            const assignScope = assign.assignedTo?.scope;
            const targetIds = assign.assignedTo?.targetIds || [];
            let isAssigned = false;

            if (assignScope === 'org') {
                isAssigned = true;
            } else if (assignScope === 'employee' && targetIds.includes(emp.uid)) {
                isAssigned = true;
            } else if (assignScope === 'department' && targetIds.includes(empDept)) {
                isAssigned = true;
            } else if (assignScope === 'team' && targetIds.includes(empTeam)) {
                isAssigned = true;
            }

            if (isAssigned) {
                funnel.assigned++;
                const status = subLookup.get(`${emp.uid}_${assign.id}`) || 'not_started';
                
                if (status === 'in_progress') {
                    funnel.in_progress++;
                } else if (status === 'submitted') {
                    funnel.submitted++;
                } else if (status === 'graded') {
                    funnel.graded++;
                } else {
                    funnel.not_started++;
                }
            }
        });
    });

    return funnel;
}
