/* ==========================================================================
   SkillOS Authentication Controller (auth.js)
   Handles: Login, Signup (with role/dept), Forgot Password, session redirect.
   Uses Firebase Auth + Firestore to persist user profiles on registration.
   ========================================================================== */

import { auth, db }              from "./firebase/firebase-config.js";
import { signInWithEmailAndPassword,
         createUserWithEmailAndPassword,
         sendPasswordResetEmail,
         onAuthStateChanged,
         GoogleAuthProvider,
         signInWithPopup }       from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, setDoc, getDoc,
         serverTimestamp }          from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ---------------------------------------------------------------------------
// DOM Ready
// ---------------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
    let authMode = 'login'; // 'login' | 'signup'

    // --------------------------------------------------------
    // ELEMENT REFS
    // --------------------------------------------------------
    const tabLoginBtn         = document.getElementById('tab-login-btn');
    const tabSignupBtn        = document.getElementById('tab-signup-btn');
    const groupConfirmPw      = document.getElementById('group-confirm-password');
    const groupFullname       = document.getElementById('group-fullname');
    const groupRole           = document.getElementById('group-role');
    const groupDept           = document.getElementById('group-department');
    const authSubmitText      = document.getElementById('auth-submit-text');
    const authSubmitIcon      = document.getElementById('auth-submit-icon');
    const btnAuthSubmit       = document.getElementById('btn-auth-submit');
    const authForm            = document.getElementById('form-auth');
    const authErrorEl         = document.getElementById('auth-error-message');
    const linkForgotWrap      = document.getElementById('link-forgot-wrap');
    const authTermsText       = document.getElementById('auth-terms-text');
    const demoModeContainer   = document.getElementById('demo-mode-container');

    // Password toggles (handled dynamically below)

    // Cards
    const cardAuth            = document.getElementById('card-auth');
    const cardForgot          = document.getElementById('card-forgot');

    // Forgot password
    const btnShowForgot       = document.getElementById('btn-show-forgot');
    const btnBackToLogin      = document.getElementById('btn-back-to-login');
    const formForgot          = document.getElementById('form-forgot');
    const forgotEmailInput    = document.getElementById('forgot-email');
    const forgotErrorEl       = document.getElementById('forgot-error');
    const forgotSuccessEl     = document.getElementById('forgot-success');
    const btnForgotSubmit     = document.getElementById('btn-forgot-submit');

    // --------------------------------------------------------
    // THEME — load from localStorage on auth page
    // --------------------------------------------------------
    const savedTheme = localStorage.getItem('skillos-theme') || 'dark-theme';
    document.body.classList.remove('light-theme', 'dark-theme');
    document.body.classList.add(savedTheme);

    // --------------------------------------------------------
    // TAB SWITCHING
    // --------------------------------------------------------
    function switchToLogin() {
        authMode = 'login';
        tabLoginBtn?.classList.add('active');
        tabSignupBtn?.classList.remove('active');
        setVisible(groupFullname,     false);
        setVisible(groupConfirmPw,    false);
        setVisible(groupRole,         false);
        setVisible(groupDept,         false);
        setVisible(linkForgotWrap,    true);
        setVisible(authTermsText,     false);
        setVisible(demoModeContainer, true);
        if (authSubmitText) authSubmitText.innerText = 'Sign In';
        if (authSubmitIcon) authSubmitIcon.className = 'fa-solid fa-right-to-bracket';
        clearAuthError();
    }

    function switchToSignup() {
        authMode = 'signup';
        tabSignupBtn?.classList.add('active');
        tabLoginBtn?.classList.remove('active');
        setVisible(groupFullname,     true);
        setVisible(groupConfirmPw,    true);
        setVisible(groupRole,         true);
        setVisible(groupDept,         true);
        setVisible(linkForgotWrap,    false);
        setVisible(authTermsText,     true);
        setVisible(demoModeContainer, false);
        if (authSubmitText) authSubmitText.innerText = 'Create Account';
        if (authSubmitIcon) authSubmitIcon.className = 'fa-solid fa-user-plus';
        clearAuthError();
    }

    tabLoginBtn?.addEventListener('click', switchToLogin);
    tabSignupBtn?.addEventListener('click', switchToSignup);

    // --------------------------------------------------------
    // PASSWORD VISIBILITY TOGGLES
    // --------------------------------------------------------
    document.querySelectorAll('.toggle-password').forEach(btn => {
        btn.addEventListener('click', () => {
            const input = btn.previousElementSibling;
            if (input && input.tagName === 'INPUT') {
                const isHidden = input.type === 'password';
                input.type = isHidden ? 'text' : 'password';
                const icon = btn.querySelector('i');
                if (icon) {
                    icon.className = isHidden ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye';
                }
            }
        });
    });

    // --------------------------------------------------------
    // FORGOT PASSWORD CARD NAVIGATION
    // --------------------------------------------------------
    btnShowForgot?.addEventListener('click', () => {
        cardAuth.style.display   = 'none';
        cardForgot.style.display = 'flex';
        cardForgot.classList.add('animate-slide-up');
    });

    btnBackToLogin?.addEventListener('click', () => {
        cardForgot.style.display = 'none';
        cardAuth.style.display   = 'flex';
        clearForgotMessages();
    });

    // --------------------------------------------------------
    // FORGOT PASSWORD FORM SUBMIT
    // --------------------------------------------------------
    formForgot?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = forgotEmailInput?.value.trim();
        if (!email) return;

        clearForgotMessages();
        const origHTML = btnForgotSubmit.innerHTML;
        setBtnLoading(btnForgotSubmit, 'Sending...');

        try {
            await sendPasswordResetEmail(auth, email);
            showForgotSuccess(`✓ Reset link sent to ${email}. Please check your inbox (and spam folder).`);
            forgotEmailInput.value = '';
        } catch (err) {
            console.error('[Auth] Forgot password error:', err);
            showForgotError(friendlyError(err.code));
        } finally {
            btnForgotSubmit.innerHTML = origHTML;
            btnForgotSubmit.disabled  = false;
        }
    });

    // --------------------------------------------------------
    // MAIN AUTH FORM SUBMIT (Login / Register)
    // --------------------------------------------------------
    authForm?.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearAuthError();

        const email       = document.getElementById('auth-email')?.value.trim();
        const password    = document.getElementById('auth-password')?.value;
        const confirmPw   = document.getElementById('auth-confirm-password')?.value;
        const fullName    = document.getElementById('auth-fullname')?.value.trim();
        const role        = document.getElementById('auth-role')?.value || 'employee';
        const department  = document.getElementById('auth-department')?.value || 'engineering';

        // Validation
        if (!email || !password) {
            showAuthError('Please fill in all required fields.');
            return;
        }

        if (authMode === 'signup') {
            if (!fullName) {
                showAuthError('Please enter your full name.');
                return;
            }
            if (password.length < 6) {
                showAuthError('Password must be at least 6 characters.');
                return;
            }
            if (password !== confirmPw) {
                showAuthError('Passwords do not match. Please re-check.');
                return;
            }
        }

        // Loading state
        const origHTML = btnAuthSubmit.innerHTML;
        setBtnLoading(btnAuthSubmit, authMode === 'login' ? 'Authenticating...' : 'Creating Account...');

        try {
            if (authMode === 'login') {
                // ---- LOGIN ----
                await signInWithEmailAndPassword(auth, email, password);
                // onAuthStateChanged handles redirect

            } else {
                // ---- SIGNUP ----
                const cred = await createUserWithEmailAndPassword(auth, email, password);
                const uid  = cred.user.uid;

                // Write user profile to Firestore
                await setDoc(doc(db, 'users', uid), {
                    uid:             uid,
                    name:            fullName,
                    email:           email,
                    role:            role,          // admin | manager | employee
                    department:      department,
                    skills:          [],            // populated in Profile tab
                    certifications:  [],
                    targetRole:      '',
                    learningProgress: 0,
                    createdAt:       serverTimestamp(),
                    updatedAt:       serverTimestamp(),
                    avatarColor:     randomAvatarColor(),
                });

                // onAuthStateChanged handles redirect
            }

        } catch (err) {
            console.error('[Auth] Error:', err);
            showAuthError(friendlyError(err.code));
            btnAuthSubmit.innerHTML = origHTML;
            btnAuthSubmit.disabled  = false;
        }
    });

    // --------------------------------------------------------
    // GOOGLE SIGN-IN HANDLER
    // --------------------------------------------------------
    const btnGoogleLogin = document.getElementById('btn-google-login');
    btnGoogleLogin?.addEventListener('click', async () => {
        clearAuthError();
        const origHTML = btnGoogleLogin.innerHTML;
        btnGoogleLogin.disabled = true;
        btnGoogleLogin.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Connecting...`;

        try {
            const provider = new GoogleAuthProvider();
            provider.setCustomParameters({ prompt: 'select_account' });
            
            const cred = await signInWithPopup(auth, provider);
            const user = cred.user;
            const uid = user.uid;

            // Capture custom signup values (role, department) if the user clicked Google Login on register tab
            let selectedRole = 'employee';
            let selectedDept = 'engineering';
            if (authMode === 'signup') {
                selectedRole = document.getElementById('auth-role')?.value || 'employee';
                selectedDept = document.getElementById('auth-department')?.value || 'engineering';
            }

            try {
                // Check if user document already exists in Firestore
                const userDocRef = doc(db, 'users', uid);
                const userDoc = await getDoc(userDocRef);

                if (!userDoc.exists()) {
                    await setDoc(userDocRef, {
                        uid:             uid,
                        name:            user.displayName || user.email.split('@')[0],
                        email:           user.email,
                        role:            selectedRole,          
                        department:      selectedDept,       
                        skills:          [],
                        certifications:  [],
                        targetRole:      '',
                        learningProgress: 0,
                        createdAt:       serverTimestamp(),
                        updatedAt:       serverTimestamp(),
                        avatarColor:     randomAvatarColor(),
                    });
                }
            } catch (dbErr) {
                console.warn("[Auth] Failed to write profile in Firestore. User will log in and dashboard will handle fallback.", dbErr);
            }

        } catch (err) {
            console.error('[Auth] Google Sign-In Error:', err);
            showAuthError(friendlyError(err.code) || err.message);
        } finally {
            if (btnGoogleLogin) {
                btnGoogleLogin.disabled = false;
                btnGoogleLogin.innerHTML = origHTML;
            }
        }
    });

    // --------------------------------------------------------
    // AUTH STATE OBSERVER → redirect if already signed in
    // --------------------------------------------------------
    onAuthStateChanged(auth, (user) => {
        if (user) {
            window.location.href = 'dashboard.html';
        }
    });

    // --------------------------------------------------------
    // HELPERS
    // --------------------------------------------------------
    function setVisible(el, show) {
        if (el) el.style.display = show ? 'flex' : 'none';
    }

    function showAuthError(msg) {
        if (authErrorEl) {
            authErrorEl.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i> ${msg}`;
            authErrorEl.style.display = 'flex';
        }
    }

    function clearAuthError() {
        if (authErrorEl) {
            authErrorEl.innerText     = '';
            authErrorEl.style.display = 'none';
        }
    }

    function showForgotError(msg) {
        if (forgotErrorEl) {
            forgotErrorEl.innerHTML   = `<i class="fa-solid fa-circle-exclamation"></i> ${msg}`;
            forgotErrorEl.style.display = 'flex';
        }
    }

    function showForgotSuccess(msg) {
        if (forgotSuccessEl) {
            forgotSuccessEl.innerHTML   = msg;
            forgotSuccessEl.style.display = 'flex';
        }
    }

    function clearForgotMessages() {
        if (forgotErrorEl)   { forgotErrorEl.style.display   = 'none'; forgotErrorEl.innerText   = ''; }
        if (forgotSuccessEl) { forgotSuccessEl.style.display = 'none'; forgotSuccessEl.innerText = ''; }
    }

    function setBtnLoading(btn, text) {
        btn.disabled  = true;
        btn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> ${text}`;
    }

    function randomAvatarColor() {
        const colors = ['#10b981','#6366f1','#8b5cf6','#f59e0b','#ec4899','#06b6d4','#f97316'];
        return colors[Math.floor(Math.random() * colors.length)];
    }

    function friendlyError(code) {
        const map = {
            'auth/user-not-found':        'No account found for this email. Try registering.',
            'auth/wrong-password':        'Incorrect password. Please try again.',
            'auth/invalid-credential':    'Invalid email or password. Please verify your credentials.',
            'auth/email-already-in-use':  'This email is already registered. Sign in instead.',
            'auth/invalid-email':         'Please enter a valid corporate email address.',
            'auth/weak-password':         'Password must be at least 6 characters.',
            'auth/too-many-requests':     'Too many failed attempts. Please wait a few minutes.',
            'auth/network-request-failed':'Network error. Check your connection and try again.',
            'auth/user-disabled':         'This account has been disabled. Contact your admin.',
        };
        return map[code] || 'An unexpected error occurred. Please try again.';
    }
});
