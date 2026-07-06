import { initializeApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword } from 'firebase/auth';
import { getFirestore, doc, setDoc, serverTimestamp } from 'firebase/firestore';

const firebaseConfig = {
    apiKey:            "AIzaSyA2kCZn62srx56uBgPOcSlwURkAZZiYryk",
    authDomain:        "skillos-bcf53.firebaseapp.com",
    projectId:         "skillos-bcf53",
    storageBucket:     "skillos-bcf53.firebasestorage.app",
    messagingSenderId: "640690397557",
    appId:             "1:640690397557:web:fbc483917807ed2058b33c",
    measurementId:     "G-Y5BFP62L3M"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const sampleUsers = [
    {
        name: 'Alex Mercer',
        email: 'alex.mercer@company.com',
        role: 'employee',
        department: 'engineering',
        targetRole: 'Full Stack Developer',
        skills: ['JavaScript', 'React', 'REST APIs', 'Git', 'HTML/CSS', 'TypeScript'],
        certifications: ['AWS Solutions Architect Associate'],
        avatarColor: '#10b981'
    },
    {
        name: 'Sophia Chen',
        email: 'sophia.chen@company.com',
        role: 'employee',
        department: 'data',
        targetRole: 'Data Scientist',
        skills: ['SQL', 'Python', 'Excel Advanced', 'Tableau', 'Statistics', 'Pandas'],
        certifications: ['Google Data Analytics Certificate', 'Tableau Desktop Specialist'],
        avatarColor: '#6366f1'
    },
    {
        name: 'Marcus Brody',
        email: 'marcus.brody@company.com',
        role: 'manager',
        department: 'marketing',
        targetRole: 'Product Manager',
        skills: ['Salesforce', 'Negotiation', 'CRM', 'Presentation Skills', 'Content Strategy'],
        certifications: ['HubSpot Certified Specialist', 'Professional Scrum Master I'],
        avatarColor: '#f59e0b'
    },
    {
        name: 'Sarah Jenkins',
        email: 'sarah.jenkins@company.com',
        role: 'admin',
        department: 'hr',
        targetRole: 'CHRO / HR Leader',
        skills: ['Team Leadership', 'Coaching', 'Emotional Intelligence', 'Strategic Thinking', 'Conflict Resolution'],
        certifications: ['SHRM-CP Senior Professional', 'HRCI Senior Professional (SPHR)'],
        avatarColor: '#8b5cf6'
    }
];

async function seed() {
    console.log("Starting backend Firebase seeding protocol...");
    
    try {
        for (const user of sampleUsers) {
            let uid = '';
            console.log(`[Auth] Registering: ${user.email}...`);
            
            try {
                const cred = await createUserWithEmailAndPassword(auth, user.email, 'password123');
                uid = cred.user.uid;
                console.log(`[Auth] Account created successfully. UID: ${uid}`);
            } catch (authErr) {
                if (authErr.code === 'auth/email-already-in-use') {
                    console.log(`[Auth] Account already exists. Retrieving existing UID...`);
                    const cred = await signInWithEmailAndPassword(auth, user.email, 'password123');
                    uid = cred.user.uid;
                    console.log(`[Auth] UID retrieved: ${uid}`);
                } else {
                    throw authErr;
                }
            }

            console.log(`[Firestore] Writing user profile to users/${uid}...`);
            const docRef = doc(db, 'users', uid);
            await setDoc(docRef, {
                uid: uid,
                name: user.name,
                email: user.email,
                role: user.role,
                department: user.department,
                targetRole: user.targetRole,
                skills: user.skills,
                certifications: user.certifications,
                avatarColor: user.avatarColor,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            });
            console.log(`[Firestore] Successfully seeded profile for ${user.name}.\n`);
        }
        
        // Seed Dynamic Departments
        console.log("[Firestore] Syncing dynamic departments collection...");
        const defaultDepts = [
            { id: 'engineering', name: 'Engineering', multiplier: 700 },
            { id: 'data', name: 'Data & Analytics', multiplier: 875 },
            { id: 'marketing', name: 'Marketing & Sales', multiplier: 800 },
            { id: 'finance', name: 'Finance & Ops', multiplier: 750 },
            { id: 'hr', name: 'HR & Recruiting', multiplier: 600 },
            { id: 'it', name: 'IT Security', multiplier: 650 },
            { id: 'executive', name: 'Executive Board', multiplier: 1000 }
        ];
        for (const dept of defaultDepts) {
            await setDoc(doc(db, 'departments', dept.id), {
                name: dept.name,
                multiplier: dept.multiplier,
                createdAt: serverTimestamp()
            });
            console.log(`[Firestore] Seeded department: ${dept.name}`);
        }

        // Seed system configuration
        console.log("[Firestore] Seeding global system configuration...");
        await setDoc(doc(db, 'system', 'config'), {
            currency: 'INR',
            updatedAt: serverTimestamp()
        }, { merge: true });
        console.log("[Firestore] Successfully set global currency to INR!");

        console.log("✓ Firebase Auth & Firestore seeding complete!");
        process.exit(0);
    } catch (err) {
        console.error("❌ Seeding execution failure:", err);
        process.exit(1);
    }
}

seed();
