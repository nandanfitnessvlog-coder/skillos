/* ==========================================================================
   SkillOS Notifications System (js/notifications.js)
   Shared JS module (pure data layer operations, no UI or alerts)
   ========================================================================== */

import { db } from '../firebase/firebase-config.js';
import {
    collection,
    doc,
    addDoc,
    getDoc,
    getDocs,
    query,
    where,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

/**
 * Creates a notification record for a specific user.
 *
 * @param {string} userId - Recipient user UID.
 * @param {string} type - Notification category (e.g., 'new_assignment', 'due_soon').
 * @param {string} message - Notification text content.
 * @param {string} [relatedId] - Associated entity document ID.
 * @returns {Promise<string>} Created document ID.
 */
export async function createNotification(userId, type, message, relatedId = '') {
    if (!userId || !type || !message) {
        throw new Error("Missing required notification properties: userId, type, or message.");
    }

    const notificationDoc = {
        userId,
        type,
        message,
        relatedId,
        read: false,
        timestamp: serverTimestamp()
    };

    const docRef = await addDoc(collection(db, 'notifications'), notificationDoc);
    return docRef.id;
}

/**
 * Automatically resolves target employee UIDs and schedules notifications when an assignment is published.
 *
 * @param {string} assignmentId - The published assignment document ID.
 * @returns {Promise<void>}
 */
export async function triggerOnAssignmentPublish(assignmentId) {
    if (!assignmentId) throw new Error("Assignment ID is required.");

    // 1. Fetch assignment details
    const assignDoc = await getDoc(doc(db, 'assignments', assignmentId));
    if (!assignDoc.exists()) {
        throw new Error(`Assignment with ID ${assignmentId} not found.`);
    }
    const assignment = assignDoc.data();
    if (assignment.status !== 'published') {
        console.warn(`Assignment ${assignmentId} is not in 'published' status. Skipping trigger.`);
        return;
    }

    const scope = assignment.assignedTo?.scope;
    const targetIds = assignment.assignedTo?.targetIds || [];
    let employeeUids = [];

    // 2. Resolve employee UIDs matching scopes
    if (scope === 'org') {
        const q = query(collection(db, 'users'), where('role', '==', 'employee'));
        const snap = await getDocs(q);
        employeeUids = snap.docs.map(doc => doc.id);
    } else if (scope === 'employee') {
        employeeUids = targetIds;
    } else if (scope === 'department') {
        if (targetIds.length > 0) {
            const q = query(
                collection(db, 'users'),
                where('role', '==', 'employee'),
                where('department', 'in', targetIds)
            );
            const snap = await getDocs(q);
            employeeUids = snap.docs.map(doc => doc.id);
        }
    } else if (scope === 'team') {
        if (targetIds.length > 0) {
            const q = query(
                collection(db, 'users'),
                where('role', '==', 'employee'),
                where('department', 'in', targetIds)
            );
            const snap = await getDocs(q);
            employeeUids = snap.docs.map(doc => doc.id);
        }
    }

    // 3. Dispatch notifications
    const message = `A new assignment has been published: ${assignment.title || 'Untitled'}`;
    const promises = employeeUids.map(uid =>
        createNotification(uid, 'new_assignment', message, assignmentId)
    );
    await Promise.all(promises);
}

/**
 * Dispatches due-soon alerts to employees who have not yet finished an assignment.
 * Intended for serverless / scheduled cloud environment trigger operations.
 *
 * @param {string} assignmentId - The target assignment document ID.
 * @returns {Promise<void>}
 */
export async function triggerOnDueSoon(assignmentId) {
    if (!assignmentId) throw new Error("Assignment ID is required.");

    // 1. Fetch assignment details
    const assignDoc = await getDoc(doc(db, 'assignments', assignmentId));
    if (!assignDoc.exists()) {
        throw new Error(`Assignment with ID ${assignmentId} not found.`);
    }
    const assignment = assignDoc.data();

    const scope = assignment.assignedTo?.scope;
    const targetIds = assignment.assignedTo?.targetIds || [];
    let employeeUids = [];

    // 2. Resolve target employee UIDs
    if (scope === 'org') {
        const q = query(collection(db, 'users'), where('role', '==', 'employee'));
        const snap = await getDocs(q);
        employeeUids = snap.docs.map(doc => doc.id);
    } else if (scope === 'employee') {
        employeeUids = targetIds;
    } else if (scope === 'department') {
        if (targetIds.length > 0) {
            const q = query(
                collection(db, 'users'),
                where('role', '==', 'employee'),
                where('department', 'in', targetIds)
            );
            const snap = await getDocs(q);
            employeeUids = snap.docs.map(doc => doc.id);
        }
    } else if (scope === 'team') {
        if (targetIds.length > 0) {
            const q = query(
                collection(db, 'users'),
                where('role', '==', 'employee'),
                where('department', 'in', targetIds)
            );
            const snap = await getDocs(q);
            employeeUids = snap.docs.map(doc => doc.id);
        }
    }

    // 3. Fetch submissions and identify completed employees
    const subQuery = query(
        collection(db, 'assignmentSubmissions'),
        where('assignmentId', '==', assignmentId)
    );
    const subSnap = await getDocs(subQuery);
    const completedUids = [];
    subSnap.docs.forEach(doc => {
        const sub = doc.data();
        if (sub.status === 'submitted' || sub.status === 'graded') {
            completedUids.push(sub.employeeId);
        }
    });

    // Filter list to keep only pending employees
    const pendingUids = employeeUids.filter(uid => !completedUids.includes(uid));

    // 4. Send reminder notifications
    const message = `Reminder: Assignment "${assignment.title || 'Untitled'}" is due soon. Please submit your answers.`;
    const promises = pendingUids.map(uid =>
        createNotification(uid, 'due_soon', message, assignmentId)
    );
    await Promise.all(promises);
}
