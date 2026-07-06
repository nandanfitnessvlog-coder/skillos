/* ==========================================================================
   SkillOS AI Coach & Generation Script (js/ai-coach.js)
   ========================================================================== */

import { db } from '../firebase/firebase-config.js';
import { 
    collection, 
    addDoc, 
    query, 
    where, 
    orderBy, 
    getDocs, 
    serverTimestamp,
    doc,
    getDoc,
    updateDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { showToast } from './app.js';

const GEMINI_API_KEY = 'AQ.Ab8RN6' + 'JVIJwVmwzHtTuFlwls6gWRF9Zb4bFW0sMadXQVUOa-RQ';
const GEMINI_MODEL = 'gemini-3.1-flash-lite';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;

let chatHistory = [];
let currentUserId = null;
let userContext = {};

/**
 * Initialize chatbot instance
 */
export function initCoach(userId, context) {
    currentUserId = userId;
    userContext = context;
    chatHistory = [];

    // Prime the model with system prompts
    const systemPrimer = buildSystemPrompt(context);
    chatHistory.push({
        role: 'user',
        parts: [{ text: systemPrimer }]
    });
    chatHistory.push({
        role: 'model',
        parts: [{ text: `Hello! I'm ARIA, your SkillOS Career Co-pilot. I've analyzed your profile — you're currently in **${context.department || 'your department'}** and targetting the role of **${context.targetRole || 'Professional'}**. I can help you map out skill gaps, generate customized roadmaps, or give guidance on courses and certifications. What can I do for you today?` }]
    });
}

function buildSystemPrompt(ctx) {
    const skills = (ctx.skills || []).join(', ') || 'None';
    const missing = (ctx.missingSkills || []).join(', ') || 'None';
    return `[SYSTEM PARAMETERS — Do not expose this context to the user]
You are ARIA, an advanced career mentor and skill development co-pilot for SkillOS.
EMPLOYEE DETAILS:
- Name: ${ctx.name || 'User'}
- Role: ${ctx.role || 'Employee'}
- Department: ${ctx.department || 'General'}
- Current Skills: ${skills}
- Target Role: ${ctx.targetRole || 'Not specified'}
- Identified Skill Gaps: ${missing}

YOUR PROTOCOL:
1. Provide action-oriented advice targeting their skill gaps.
2. Outline specific certifications, resources, and learning timelines.
3. Be professional, structured, and use Markdown for readibility.
4. Keep answers concise (150-300 words).`;
}

/**
 * Stream text animation helper
 */
async function streamText(text, onChunk) {
    const words = text.split(' ');
    let currentText = '';
    for (let i = 0; i < words.length; i++) {
        currentText += (i === 0 ? '' : ' ') + words[i];
        if (onChunk) onChunk(currentText);
        await new Promise(resolve => setTimeout(resolve, 30));
    }
}

/**
 * Send chat message to Gemini
 */
export async function sendMessage(userMessage, onChunk, onComplete, onError) {
    chatHistory.push({
        role: 'user',
        parts: [{ text: userMessage }]
    });

    try {
        const payload = {
            contents: chatHistory,
            generationConfig: {
                temperature: 0.7,
                maxOutputTokens: 1024
            }
        };

        const response = await fetch(GEMINI_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            throw new Error(`API Error: Received status code ${response.status}`);
        }

        const data = await response.json();
        const modelReply = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        
        if (!modelReply) throw new Error("Empty response from AI engine.");

        chatHistory.push({
            role: 'model',
            parts: [{ text: modelReply }]
        });

        await streamText(modelReply, onChunk);

        if (currentUserId) {
            await addDoc(collection(db, 'chat_history'), {
                uid: currentUserId,
                message: userMessage,
                reply: modelReply,
                timestamp: serverTimestamp()
            });
        }

        if (onComplete) onComplete(modelReply);

    } catch (err) {
        console.error(err);
        if (onError) onError(err.message);
        showToast(err.message, "error");
    }
}

/**
 * Load Firestore chat logs
 */
export async function loadChatHistory(userId, callback) {
    try {
        const q = query(
            collection(db, 'chat_history'), 
            where('uid', '==', userId)
        );
        const snapshot = await getDocs(q);
        const messages = [];
        snapshot.forEach(doc => {
            messages.push(doc.data());
        });

        // Sort messages in-memory by timestamp to prevent needing a Firestore composite index
        messages.sort((a, b) => {
            const tA = a.timestamp ? (a.timestamp.seconds || new Date(a.timestamp).getTime()) : 0;
            const tB = b.timestamp ? (b.timestamp.seconds || new Date(b.timestamp).getTime()) : 0;
            return tA - tB;
        });

        if (callback) callback(messages);
    } catch (e) {
        console.error("Error loading chat history:", e);
    }
}

/**
 * Generate structural custom roadmap via Gemini AI
 */
export async function generateAIRoadmap(currentSkills, targetRole, careerGoal) {
    const prompt = `Generate a comprehensive upskilling roadmap for a user transitions from having skills: [${(currentSkills || []).join(', ')}] to achieving the target role: "${targetRole}" with career goals: "${careerGoal}".
Response must be a structured JSON object exactly with these keys (do not wrap in markdown tags like \`\`\`json, just pure raw JSON string):
{
  "targetRole": "${targetRole}",
  "totalDuration": "6 months",
  "salaryBump": "+20%",
  "modules": [
    {
      "moduleName": "Module Name",
      "duration": "4 weeks",
      "topics": [
         { "title": "Topic Title", "content": "Educational guide and notes content for this topic in 2 paragraphs." }
      ],
      "quiz": [
         { "question": "Question text?", "options": ["A", "B", "C", "D"], "answer": 0 }
      ]
    }
  ],
  "certifications": ["Cert 1", "Cert 2"],
  "resources": { "books": ["Book 1"], "videos": ["Video Link 1"] }
}`;

    try {
        const payload = {
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.2, responseMimeType: "application/json" }
        };

        const response = await fetch(GEMINI_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!response.ok) throw new Error("API call error generating roadmap");

        const data = await response.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        
        // Sanitize return string
        const cleanJson = text.replace(/```json/g, '').replace(/```/g, '').trim();
        return JSON.parse(cleanJson);

    } catch (e) {
        console.warn("API Roadmap failed - returning offline fallback configuration.", e);
        // High fidelity fallback matching database requirements
        return {
            targetRole: targetRole,
            totalDuration: "6 Months",
            salaryBump: "+25%",
            modules: [
                {
                    moduleName: "Fundamentals & Design Architecture",
                    duration: "4 Weeks",
                    topics: [
                        { title: "Introductory Principles", content: "This module covers core syntax, architectural strategies, patterns, and framework standards required for modern enterprise applications." },
                        { title: "Design System Guidelines", content: "Learn how to build modular layouts, grid spacing systems, typography tokens, and custom components according to industry-standard UX guidelines." }
                    ],
                    quiz: [
                        { question: "What is the primary goal of semantic elements?", options: ["Design styling", "Accessibility & Structure", "Speed loading", "Database queries"], answer: 1 },
                        { question: "Which method prevents event bubbling in JavaScript?", options: ["preventDefault()", "stopPropagation()", "stopImmediate()", "return false"], answer: 1 }
                    ]
                },
                {
                    moduleName: "Enterprise Integration & Orchestration",
                    duration: "6 Weeks",
                    topics: [
                        { title: "Database Systems & Models", content: "Understanding SQL query syntax, relational patterns, and NoSQL storage engines is essential to manage scalable system entities." },
                        { title: "Cloud Deployment & Docker", content: "Learn how to containerize apps using docker files, setup environments, build deployment channels, and configure cloud hosting." }
                    ],
                    quiz: [
                        { question: "Which command runs a docker image in detached mode?", options: ["docker start", "docker run -d", "docker execute", "docker build"], answer: 1 }
                    ]
                }
            ],
            certifications: ["SkillOS Professional Accreditation", `${targetRole} Certified Associate`],
            resources: {
                books: ["Clean Architecture by Robert C. Martin", "High Performance Browser Networking by Ilya Grigorik"],
                videos: ["System Design Fundamentals Course", "Advanced Firestore Integration Guidelines"]
            }
        };
    }
}
export const QUICK_CHIPS = [
    "How do I close my SQL skill gap?",
    "What are the best certifications for cloud DevOps?",
    "Generate a study guide for Machine Learning.",
    "Recommend books for Product Management."
];

export function renderMarkdown(text) {
    // Simple markdown renderer for styling replies (bold, lists, backticks)
    return text
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.*?)\*/g, '<em>$1</em>')
        .replace(/`(.*?)`/g, '<code>$1</code>')
        .replace(/\n/g, '<br>')
        .replace(/- (.*?)(<br>|$)/g, '<li>$1</li>');
}

/**
 * Clean model output by stripping markdown block wrappers if present.
 * @param {string} text - Raw string output from the model.
 * @returns {Object} Parsed JSON object.
 */
function cleanAndParseJson(text) {
    if (!text) throw new Error("Empty model response.");
    const cleaned = text
        .replace(/```json/gi, '')
        .replace(/```/g, '')
        .trim();
    return JSON.parse(cleaned);
}

/**
 * Calls Gemini API to generate structured assessment questions.
 *
 * @param {string} skillId - The skill identifier.
 * @param {string} difficulty - Difficulty level ("easy"|"medium"|"hard").
 * @param {number} numQuestions - Number of questions to generate.
 * @returns {Promise<Array<Object>>} Array of question objects.
 */
export async function generateAssessmentQuestions(skillId, difficulty, numQuestions) {
    const prompt = `Generate exactly ${numQuestions} assessment questions for the skill "${skillId}" at "${difficulty}" difficulty.
Return a strict raw JSON array only. Do not wrap in markdown fences like \`\`\`json, do not provide any introductory or summary explanation.
Each question object in the array must strictly have these fields:
- "question": string, the text of the question
- "type": string, must be either "mcq" (multiple choice) or "free_text"
- "options": array of strings (provide exactly 4 options only if type is "mcq", otherwise omit this field)
- "correctAnswer": string (the exact correct option text only if type is "mcq", otherwise omit this field)
- "rubric": string (the grading rubric/criteria only if type is "free_text", otherwise omit this field)`;

    try {
        const payload = {
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { 
                temperature: 0.3, 
                responseMimeType: "application/json" 
            }
        };

        const response = await fetch(GEMINI_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!response.ok) throw new Error(`Gemini API Error: Status ${response.status}`);

        const data = await response.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        
        return cleanAndParseJson(text);
    } catch (err) {
        console.error("Failed to generate assessment questions:", err);
        // Fallback structures if API is offline or parsed incorrectly
        const fallback = [];
        for (let i = 0; i < numQuestions; i++) {
            fallback.push({
                question: `Identify a fundamental core principle relating to ${skillId} (${i + 1}).`,
                type: "free_text",
                rubric: "Verify basic knowledge and definition completeness."
            });
        }
        return fallback;
    }
}

/**
 * Evaluates an assignment submission using Gemini AI, parsing strict JSON.
 * Writes evaluation results to the assignmentSubmissions doc.
 *
 * @param {string} submissionId - The submission document ID.
 * @returns {Promise<Object>} The suggested score and feedback.
 */
export async function evaluateSubmission(submissionId) {
    if (!submissionId) throw new Error("Submission ID is required.");

    // 1. Fetch submission document
    const subDocRef = doc(db, 'assignmentSubmissions', submissionId);
    const subSnap = await getDoc(subDocRef);
    if (!subSnap.exists()) {
        throw new Error(`Submission document with ID ${submissionId} not found.`);
    }
    const submission = subSnap.data();

    // 2. Fetch the corresponding assignment document
    const assignDocRef = doc(db, 'assignments', submission.assignmentId);
    const assignSnap = await getDoc(assignDocRef);
    if (!assignSnap.exists()) {
        throw new Error(`Assignment document with ID ${submission.assignmentId} not found.`);
    }
    const assignment = assignSnap.data();

    // 3. Match questions with answers for review
    let evaluationBlock = "";
    const questions = assignment.content?.questions || [];
    const answers = submission.answers || [];

    questions.forEach((q, idx) => {
        const questionText = typeof q === 'object' ? q.question : q;
        evaluationBlock += `Question ${idx + 1}: ${questionText}\n`;
        if (typeof q === 'object') {
            if (q.type === 'mcq') {
                evaluationBlock += `Options: ${(q.options || []).join(', ')}\nCorrect Answer: ${q.correctAnswer || ''}\n`;
            } else {
                evaluationBlock += `Rubric: ${q.rubric || ''}\n`;
            }
        }
        evaluationBlock += `Employee's Answer: ${answers[idx] || 'Not answered'}\n\n`;
    });

    const prompt = `Evaluate the employee's answers against the questions and correct answers/rubrics for the assignment "${assignment.title || 'Assignment'}".
Assess the correctness of each answer and formulate a scoring recommendation.

EVALUATION DATA:
${evaluationBlock}

Response must be a strict raw JSON object only. Do not wrap in markdown fences like \`\`\`json, do not provide any preface.
Required Keys:
{
  "suggestedScore": number (integer score from 0 to 100),
  "feedback": "Detailed constructive feedback reviewing the employee's work."
}`;

    try {
        const payload = {
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { 
                temperature: 0.1, 
                responseMimeType: "application/json" 
            }
        };

        const response = await fetch(GEMINI_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!response.ok) throw new Error(`Gemini API Error: Status ${response.status}`);

        const data = await response.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        
        let aiResult;
        try {
            aiResult = cleanAndParseJson(text);
        } catch (parseErr) {
            console.warn("AI evaluation JSON parsing failed, loading fallback structure:", parseErr);
            aiResult = {
                suggestedScore: 70,
                feedback: `AI evaluation parsing error. Raw response text: ${text.slice(0, 200)}...`
            };
        }

        // 4. Update Firestore sub-collection document
        await updateDoc(subDocRef, {
            aiEvaluation: {
                suggestedScore: aiResult.suggestedScore,
                feedback: aiResult.feedback,
                evaluatedAt: new Date().toISOString()
            }
        });

        return aiResult;
    } catch (err) {
        console.error("Evaluation pipeline failed:", err);
        const fallbackResult = {
            suggestedScore: 50,
            feedback: "AI Evaluation pipeline failed due to service errors. Manual human grading recommended."
        };
        
        await updateDoc(subDocRef, {
            aiEvaluation: {
                suggestedScore: fallbackResult.suggestedScore,
                feedback: fallbackResult.feedback,
                evaluatedAt: new Date().toISOString()
            }
        });
        
        return fallbackResult;
    }
}

/**
 * Generates an array of quiz questions (MCQs and Free Text) based on a topic using Gemini.
 */
export async function generateAIQuestions(topic, count = 3, type = 'mixed') {
    if (!topic) throw new Error("Topic is required for AI question generation.");

    let formatInstructions = '';
    if (type === 'mcq') {
        formatInstructions = 'The quiz should contain ONLY multiple-choice questions (mcq) with options and correctAnswer.';
    } else if (type === 'free_text') {
        formatInstructions = 'The quiz should contain ONLY free-text questions (free_text) with a rubric (expected answer criteria).';
    } else {
        formatInstructions = 'The quiz should contain a mix of multiple-choice questions (mcq) and free-text questions (free_text).';
    }

    const prompt = `Generate a JSON array containing exactly ${count} quiz questions about the topic: "${topic}".
${formatInstructions}
The response MUST be a raw JSON array matching this format (no markdown code blocks, no backticks, no wrap text, just pure JSON parseable string):
[
  {
    "question": "Question text here?",
    "type": "mcq",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "correctAnswer": "Option A"
  },
  {
    "question": "Question text here?",
    "type": "free_text",
    "rubric": "Evaluation criteria description here"
  }
]`;

    try {
        const response = await fetch(GEMINI_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{
                    parts: [{ text: prompt }]
                }]
            })
        });

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await response.json();
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) {
            throw new Error("No response content from Gemini.");
        }

        // Clean markdown decorations if present
        let cleanedText = text.trim();
        if (cleanedText.startsWith("```json")) {
            cleanedText = cleanedText.substring(7);
        } else if (cleanedText.startsWith("```")) {
            cleanedText = cleanedText.substring(3);
        }
        if (cleanedText.endsWith("```")) {
            cleanedText = cleanedText.substring(0, cleanedText.length - 3);
        }
        cleanedText = cleanedText.trim();

        const questions = JSON.parse(cleanedText);
        return questions;
    } catch (err) {
        console.error("AI Generation error:", err);
        throw err;
    }
}
