/* ==========================================================================
   SkillOS Audit Logging & Governance System (js/auditLog.js)
   Shared JS module (pure data layer operations, no UI/DOM)
   ========================================================================== */

import { db } from '../firebase/firebase-config.js';
import {
    collection,
    addDoc,
    getDocs,
    query,
    where,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

/**
 * Creates a log entry for security, compliance, and governance tracking.
 *
 * @param {string} actorUid - User ID of the action performer.
 * @param {string} actorRole - Role of the performer (e.g. 'ld', 'chro', 'teamlead').
 * @param {string} action - Description of action (e.g., 'publish_assignment', 'grade_submission').
 * @param {string} targetType - Type of target ('assignment' | 'submission' | 'user').
 * @param {string} targetId - ID of the target resource.
 * @returns {Promise<string>} Created document ID.
 */
export async function logAction(actorUid, actorRole, action, targetType, targetId) {
    if (!actorUid || !actorRole || !action || !targetType || !targetId) {
        throw new Error("Missing required fields for audit log dispatch.");
    }

    const logEntry = {
        actorUid,
        actorRole,
        action,
        targetType,
        targetId,
        timestamp: serverTimestamp()
    };

    const docRef = await addDoc(collection(db, 'auditLogs'), logEntry);
    return docRef.id;
}

/**
 * Retrieves audit logs based on optional filters. 
 * Resolves sorting and date ranges in-memory to prevent index errors.
 *
 * @param {Object} [filters={}] - Query filters.
 * @param {string} [filters.actorRole] - Filter by role.
 * @param {string} [filters.action] - Filter by actions.
 * @param {string} [filters.targetType] - Filter by target type.
 * @param {any} [filters.startDate] - Date or timestamp lower limit (inclusive).
 * @param {any} [filters.endDate] - Date or timestamp upper limit (inclusive).
 * @returns {Promise<Array<Object>>} Sorted audit log records with document IDs.
 */
export async function getAuditTrail(filters = {}) {
    let q = collection(db, 'auditLogs');
    const queryConstraints = [];

    // Simple constraints that do not require composite indexing
    if (filters.actorRole) {
        queryConstraints.push(where('actorRole', '==', filters.actorRole));
    }
    if (filters.action) {
        queryConstraints.push(where('action', '==', filters.action));
    }
    if (filters.targetType) {
        queryConstraints.push(where('targetType', '==', filters.targetType));
    }

    const finalQuery = queryConstraints.length > 0 ? query(q, ...queryConstraints) : q;
    const snap = await getDocs(finalQuery);
    let logs = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    // Apply date range filtering in-memory
    if (filters.startDate) {
        const startMs = new Date(filters.startDate).getTime();
        logs = logs.filter(log => {
            const logMs = log.timestamp ? (log.timestamp.seconds * 1000 || new Date(log.timestamp).getTime()) : 0;
            return logMs >= startMs;
        });
    }
    if (filters.endDate) {
        const endMs = new Date(filters.endDate).getTime();
        logs = logs.filter(log => {
            const logMs = log.timestamp ? (log.timestamp.seconds * 1000 || new Date(log.timestamp).getTime()) : 0;
            return logMs <= endMs;
        });
    }

    // Sort by timestamp descending
    logs.sort((a, b) => {
        const tA = a.timestamp ? (a.timestamp.seconds || new Date(a.timestamp).getTime()) : 0;
        const tB = b.timestamp ? (b.timestamp.seconds || new Date(b.timestamp).getTime()) : 0;
        return tB - tA;
    });

    return logs;
}
