# SkillOS Platform Authentication & Seed Credentials Reference

This document serves as the official authentication guide and credentials reference for the SkillOS upskilling platform. It details role permissions, seeded demo profiles, security bypass tools, and dynamic registration behaviors.

---

## Table of Contents
1. [Overview](#1-overview)
2. [Seeded Demo Accounts](#2-seeded-demo-accounts)
3. [Quick Login](#3-quick-login)
4. [Sandbox Auto-Registration Fallback](#4-sandbox-auto-registration-fallback)
5. [Custom Registration & Onboarding Actions](#5-custom-registration--onboarding-actions)
6. [Credential Recovery & Lookup](#6-credential-recovery-lookup)
7. [Troubleshooting & Account Collisions](#7-troubleshooting--account-collisions)
8. [Authentication Workflow](#8-authentication-workflow)
9. [Role-Based Access Control (RBAC)](#9-role-based-access-control-rbac)
10. [Password Management](#10-password-management)
11. [Security](#11-security)
12. [Firestore Collections Map](#12-firestore-collections-map)
13. [Developer Guide](#13-developer-guide)
14. [Troubleshooting](#14-troubleshooting)
15. [Best Practices](#15-best-practices)

---

## 1. Overview
This reference guide details the core security architectures, directory configurations, and authentication mechanics powering the SkillOS platform. 

### Why this document exists
As an enterprise-ready system, SkillOS operates a multi-layered security ecosystem across six separate administrative and user portals. This documentation serves as a centralized single source of truth to maintain transparency, prevent login issues, and guide technical teams through platform inspection.

### Who should use this document
* **Developers**: To align on Firebase Auth integration standards, Firestore security rules, and user provisioning/seeding logic.
* **Testers & QA Engineers**: To quickly retrieve role-specific test profiles, verify boundary conditions, and test credential recovery flows.
* **Administrators**: To understand user onboarding procedures, temporary credential structures, and Role-Based Access Control (RBAC) scopes.

### Key Contents
SkillOS integrates **Firebase Authentication** alongside **Cloud Firestore** for secure, role-based resource segmentation. The platform comprises six discrete portals mapped to specific organizational user profiles. Access is restricted using route guards that check matching role directories in `/users/{uid}`. This document summarizes:
* Seeded demo credentials for manual login validation.
* Custom, automated sandboxed registration logic.
* In-app password generation, copying, and recovery mechanisms.
* Common authentication collisions and how to resolve them.

---

## 2. Seeded Demo Accounts
The platform is pre-populated with default corporate accounts mapped to core organizational divisions, squads, and permissions.

> [!IMPORTANT]
> **Default Authentication Password:** All seeded demo profiles listed below utilize the password: `password123`

| Name | Email | Role | Department | Team | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **System Administrator** | `admin@company.com` | Administrator | IT & Security | Security Operations | Seeded |
| **CEO User** | `ceo@company.com` | CEO / Founder | Executive Board | Board of Directors | Seeded |
| **CHRO User** | `chro@company.com` | CHRO Executive | HR & Recruiting | HR Leadership | Seeded |
| **LD User** | `ld@company.com` | L&D Coordinator | HR & Recruiting | L&D Administration | Seeded |
| **Team Lead User** | `teamlead@company.com` | Team Lead | Engineering | Alpha Squad | Seeded |
| **Alex Mercer** | `alex.mercer@company.com` | Employee | Engineering | Alpha Squad | Seeded |

### Portal Gateway Gates
To access these dashboards, open their respective login pages in your browser:
* **System Administrator Portal**: [admin-login.html](file:///e:/SkillOS/admin-login.html)
* **CEO / Founder Portal**: [ceo-login.html](file:///e:/SkillOS/ceo-login.html)
* **CHRO Executive Portal**: [chro-login.html](file:///e:/SkillOS/chro-login.html)
* **L&D Coordinator Portal**: [ld-login.html](file:///e:/SkillOS/ld-login.html)
* **Team Lead / Manager Portal**: [teamlead-login.html](file:///e:/SkillOS/teamlead-login.html)
* **Employee Portal**: [employee-login.html](file:///e:/SkillOS/employee-login.html)

---

## 3. Quick Login
To facilitate rapid manual testing, validation, and debugging, developers can use these options to bypass login friction:

### One-Click Demo Login
Each login portal gateway includes a glassmorphic **Quick Demo Login** button. Clicking this button automatically signs you in using pre-seeded sandbox accounts without requiring any keyboard inputs.

| Role | Email | Password | Login Page |
| :--- | :--- | :--- | :--- |
| **System Administrator** | `admin@company.com` | `password123` | [admin-login.html](file:///e:/SkillOS/admin-login.html) |
| **CEO / Founder** | `ceo@company.com` | `password123` | [ceo-login.html](file:///e:/SkillOS/ceo-login.html) |
| **CHRO Executive** | `chro@company.com` | `password123` | [chro-login.html](file:///e:/SkillOS/chro-login.html) |
| **L&D Coordinator** | `ld@company.com` | `password123` | [ld-login.html](file:///e:/SkillOS/ld-login.html) |
| **Team Lead / Manager** | `teamlead@company.com` | `password123` | [teamlead-login.html](file:///e:/SkillOS/teamlead-login.html) |
| **Employee** | `alex.mercer@company.com` | `password123` | [employee-login.html](file:///e:/SkillOS/employee-login.html) |

### Programmatic Bypass Options
For automated testing or debugging interface components in offline/local environments:
* You can bypass the active authentication router gates by appending `?demo=true` or `?offline=true` query parameters directly to any dashboard URL (e.g. `ceo-dashboard.html?demo=true`).

---

## 4. Sandbox Auto-Registration Fallback
To ensure a frictionless testing and demonstration experience, the login systems utilize an automatic fallback registration mechanism.

> [!NOTE]
> **Automatic Account Provisioning:**
> If you enter a new, unregistered email address in the email field of the login screen and click **Sign In**:
> 1. The system catches the authentication exception code.
> 2. It auto-generates a completely unique, random password for the user.
> 3. It registers the account in Firebase Authentication.
> 4. It seeds their default profile in Firestore (`/users`) with the expected role and saves their unique password under the `tempPassword` field.
> 5. It alerts the user to copy/save this unique password for future logins.

---

## 5. Custom Registration & Onboarding Actions
For manual user creation, passwords are auto-generated to maintain high entropy and uniqueness:

* **Self-Registration (Login Screens)**: Toggling to the **Register** view automatically seeds a random 10-character password in the password input. The field type shifts to `text` so the user can easily see and copy it.
* **Onboarding Panels**: Adding users via [ld-add-people.html](file:///e:/SkillOS/ld-add-people.html) or [admin-add-people.html](file:///e:/SkillOS/admin-add-people.html) generates a temporary password. On submission success, a glassmorphic modal locks the view, presenting the login details along with a **Copy Password & Close** action.

---

## 6. Credential Recovery & Lookup
If a user forgets their password:
1. Click **Forgot Password?** on the login card.
2. In the custom modal, enter the registered email.
3. The system initiates an authenticated database read query and retrieves the user's name, role, and password directly on-screen.

---

## 7. Troubleshooting & Account Collisions

> [!WARNING]
> **Google Sign-In Provider Collisions:**
> If an email has been registered using the **Continue with Google** provider, Firebase Authentication will restrict password-based logins or password registrations on that email to prevent account hijacking.
> * If you see an error saying `"This email is already registered..."`, you must log in using the **Continue with Google** button instead.

---

## 8. Authentication Workflow
This section outlines the step-by-step lifecycle of an authentication session, from login submission to secure logout.

1. **Credentials Entry**: The user inputs their corporate email and password on their respective portal gateway login screen and submits the form.
2. **Firebase Auth Verification**: The client app triggers `signInWithEmailAndPassword()`. Firebase Auth verifies the credentials against the user database. If credentials match, Firebase Auth issues a secure JSON Web Token (JWT) session.
3. **Firestore Profile Retrieval**: The client app queries Firestore `/users/{uid}` matching the authenticated user's unique ID (`uid`) to retrieve their profile parameters (name, department, skills, and role).
4. **Role Validation & Clearance**: The authentication script checks that the user's role in Firestore matches the target portal clearance (e.g., verifying that a user logging into `admin-login.html` holds the `admin` role).
5. **Dashboard Redirection**: If validation succeeds, a success notification triggers, and the client routes the user to their designated dashboard (e.g., `admin-dashboard.html`).
6. **Session Persistence**: The session state is maintained persistently by Firebase Auth (stored locally in indexedDB/localStorage). On page load, `onAuthStateChanged()` checks for an active session. If active, it fetches user data automatically; if missing or invalid, it redirects them back to their login portal.
7. **Logout Flow**: When the user clicks the "Logout" button, `signOut()` is called, destroying the client session tokens, and the user is redirected to `portal.html`.

---

## 9. Role-Based Access Control (RBAC)
SkillOS implements Role-Based Access Control (RBAC) to ensure organizational compliance, system security, and correct dataset visibility. Below is the reference map of dashboards, permissions, accessible modules, and restrictions for each user role:

### ⚙️ Admin
* **Dashboard**: `admin-dashboard.html`
* **Permissions**: Global read and write access across all Firestore collections.
* **Accessible Modules**: User provisioning & directories directory, custom squads & team rosters, corporate department setup.
* **Restrictions**: Cannot claim certificates or take employee curriculum assessments.

### 📈 CEO
* **Dashboard**: `ceo-dashboard.html`
* **Permissions**: Organization-wide read permissions.
* **Accessible Modules**: Enterprise ROI tracker, upskilling metrics dashboards, strategic revenue indices, company-wide mission directives.
* **Restrictions**: Cannot onboard new employees directly or edit personal security directories.

### 💼 CHRO
* **Dashboard**: `chro-dashboard.html`
* **Permissions**: Division-level read/write permissions for organizational talent.
* **Accessible Modules**: succession planning metrics, skills heatmaps, division-wide directive creation.
* **Restrictions**: Locked from global system database configs or backend platform security parameters.

### 🎓 L&D Coordinator
* **Dashboard**: `ld-dashboard.html`
* **Permissions**: Curriculum design write access and personnel onboarding rights.
* **Accessible Modules**: Curriculum builder, lesson & quiz sheet creator, personnel onboarding desk, learning analytics audits.
* **Restrictions**: Cannot configure global team structures or inspect CHRO succession plans.

### 👥 Team Lead
* **Dashboard**: `teamlead-dashboard.html`
* **Permissions**: Squad-level manager write permissions.
* **Accessible Modules**: Squad roster management (adding/releasing members), capability tracker, team announcements broadcaster, team directives desk.
* **Restrictions**: Locked from accessing corporate ROI indicators or company-wide succession trackers.

### 👤 Employee
* **Dashboard**: `employee-dashboard.html`
* **Permissions**: Self-profile read and update access.
* **Accessible Modules**: AI Career pathing (ARIA), radar gap visualization, assigned directive list, certificate vault, lessons & interactive quiz sheets.
* **Restrictions**: Absolutely restricted from viewing other employees' data, managing rosters, or publishing directives.

---

## 10. Password Management
SkillOS uses robust password management strategies across pre-seeded accounts, dynamically created profiles, and active sessions.

### Default Passwords
All pre-seeded demo accounts (e.g. `ceo@company.com`, `admin@company.com`) utilize the default password `password123`. This standard credentials setup allows for rapid access during sandbox evaluations and initial deployment checks.

### Temporary Passwords & Autogeneration
When onboarding new users via L&D (`ld-add-people.html`) or Admin (`admin-add-people.html`) directories, the system automatically generates a unique 12-character high-entropy temporary password. 
* Upon creation, a dedicated modal locks the view, prompting the coordinator to save the password and copy it to their clipboard.
* This password is authenticated in Firebase Auth and mirrored in Firestore under `/users/{uid}/tempPassword` for future administrative reference.

### Forgot Password Flow
If a user forgets their credentials:
1. They can click the **Forgot Password?** action link located below the password entry field.
2. They enter their registered corporate email into the glassmorphic modal.
3. The application runs a secure, programmatically authenticated Firebase app instance to query `/users` where `email == userEmail`.
4. It displays their temporary password (`tempPassword`) directly on-screen, permitting recovery without requiring active SMTP server integrations.

### First Login Password Change
During production deployment, the initial onboarding flow prompts users to change their temporary password upon their first successful gate entrance. The `/users/{uid}/tempPassword` field is then flagged as deprecated or updated to maintain data isolation.

### Firebase Authentication Password Handling
All password operations leverage industry-standard security protocols:
* **Hashing**: Firebase Auth securely hashes passwords on Google's cloud servers before writing them to the authentication database. Plaintext passwords are never stored in Firebase Auth directly.
* **Firestore Sync**: Temporary credentials written during sandbox onboarding under `/users/{uid}/tempPassword` are protected by Firestore security rules, allowing only the user themselves or authorized coordinators (Admin, L&D) to query the fields.

---

## 11. Security
SkillOS implements a multi-tier security framework to protect corporate data assets, user profiles, and administrative scopes.

### Firebase Authentication
User verification is handled via **Firebase Authentication**, which manages session tokens, federated OAuth providers (Google Sign-In), and secure email/password credential storage. All sensitive credential checks run server-side on Google's cloud infrastructure.

### Firestore Security Rules
Access to the Cloud Firestore database is governed by robust schema rules configured in `firestore.rules`. These security rules dictate that:
* Guest users cannot query the user directory.
* Employees can only view their own user profile documents.
* Write operations to `/users/{uid}` require that the authenticated user ID matches the document ID (`request.auth.uid == uid`), preventing cross-profile tampering.

### Session Validation
Client-side routers use `onAuthStateChanged()` listeners to check for valid tokens. If a token expires, is revoked, or is missing entirely, the active session is terminated, and the user is redirected to the login gateway.

### Role Verification
Upon login or session validation, the client retrieves the user's role from Firestore (`/users/{uid}/role`) and validates it against the clearance required by the target dashboard. Role parameters are checked continuously to prevent privilege escalation.

### Protected Routes
Dashboard pages are wrapped in route guards (`setupDashboardGuard`). If a logged-in user attempts to bypass navigation and access a dashboard without the correct role designation (e.g. an employee accessing `admin-dashboard.html`), the guard redirects them back to their authorized role portal.

### Unauthorized Access Prevention
To block unauthorized operations:
* System APIs, Firestore query snapshots, and event handlers are bound directly to active auth contexts.
* Database write operations (such as broadcasting announcements, assigning directives, or onboarding new users) fail automatically if the user's Firestore security token is invalid or lacks the required RBAC clearance level.

---

## 12. Firestore Collections Map
SkillOS leverages specific Cloud Firestore database collections to support platform authentication, profile mapping, and notifications.

### `/users`
* **Purpose**: Stores comprehensive personnel profiles, including role designations, department links, skills arrays, and temporary passwords.
* **Key Fields**:
  * `uid` (string): The Firebase Authentication unique identifier.
  * `name` (string): User's full name.
  * `email` (string): Primary corporate email address.
  * `role` (string): User permissions level (`admin`, `ceo`, `chro`, `ld`, `teamlead`, `employee`).
  * `department` (string): The ID of the corporate division/department they belong to.
  * `tempPassword` (string): The auto-generated temporary password set during onboarding or auto-registration.
  * `skills` (array of strings): List of verified competencies.
  * `certifications` (array of strings): List of earned certifications.
  * `targetRole` (string): Designated career path goal.
  * `learningProgress` (number): Percent value of coursework completed.

### `/departments`
* **Purpose**: Defines corporate structures and custom team roster groups.
* **Key Fields**:
  * `name` (string): Name of the division or team squad (e.g. "Alpha Squad").
  * `leaderId` (string): The Firestore user ID (`uid`) of the manager or team lead.
  * `isTeam` (boolean): Flag indicating if the document is a custom team roster (squad) rather than a top-level division.
  * `parentDeptLink` (string): Links a team squad to its parent corporate department.

### `/notifications`
* **Purpose**: Coordinates real-time announcement feeds, broadcasts, and alert notifications.
* **Key Fields**:
  * `senderId` (string): User ID of the coordinator posting the announcement.
  * `senderName` (string): Display name of the sender.
  * `title` (string): Header title of the alert.
  * `message` (string): Body text of the notification.
  * `scope` (string): Targets the audience scope (`org`, `department`, `team`, or specific user ID).
  * `targetDept` (string): Specific department identifier targeted.
  * `createdAt` (timestamp): Database server time when published.

---

## 13. Developer Guide
This guide provides actionable technical instructions for managing users, roles, and credential configurations.

### How to Create New Users
Coordinators can onboard personnel using portal UI interfaces, or developers can provision them programmatically:
1. **Programmatic Creation**: Call `createUserWithEmailAndPassword(auth, email, password)`.
2. **Firestore Initialization**: Once auth succeeds, create the document under `/users/{uid}` containing their basic metadata, setting the target role and department.

### How to Assign Roles
Roles dictate clearance scopes. To assign or modify a user's role:
* **Admin Dashboard**: Go to the admin users management view and edit the user's role dropdown, which writes the updated `role` value directly to Firestore.
* **Firestore console / manual update**: Locate the user document in `/users/{uid}` and modify the `role` field to one of the authorized RBAC strings (e.g. `chro`, `teamlead`, `employee`).

### How to Seed Demo Accounts
Seeded accounts are populated on deployment or database initialization. To seed new accounts:
1. Deploy user registers through the Firebase Auth dashboard.
2. In Firestore, create matching documents in the `users` collection using the auth UIDs.
3. Keep passwords standardized to `password123` during early sandboxed developer testing, ensuring they are saved under the `tempPassword` field in each Firestore document.

### How to Update Credentials
* **Auth Credentials**: Users can reset or update passwords using the Firebase Auth `updatePassword` API.
* **Firestore Reference**: Ensure that any administrative password updates or temporary resets are synced to the user's Firestore document under `/users/{uid}/tempPassword` so they remain retrievable via the Forgot Password helper.

### How to Remove Users
To delete an account completely from the system:
1. **Firebase Auth**: Delete the user account from the Firebase Authentication dashboard to block any future session logins.
2. **Firestore Profile Cleanup**: Delete the corresponding document in `/users/{uid}`.
3. **Squad Roster Cleanup**: If the deleted user is an employee, remove their UID from any squad lists in `/departments` to update department rosters.

### Best Practices for Maintaining Authentication
* **Never expose plaintext passwords in queries**: Only store auto-generated temporary passwords in the Firestore document under `/users/{uid}/tempPassword` for demo recovery purposes. Standard users should change their password on first login.
* **Always enforce Firestore security rules**: Ensure that `firestore.rules` blocks write operations to `/users/{uid}` unless the authenticated UID matches the target profile UID.
* **Synchronous cleanup**: Always delete both the Firebase Auth account and the Firestore profile document in a single workflow to prevent orphaned database records.

---

## 14. Troubleshooting
This section details common authentication errors and their recommended solutions.

### Invalid email/password
* **Symptom**: User gets a console warning `auth/invalid-credential` or a toast alert stating that credentials do not match.
* **Solution**: 
  1. Confirm the credentials mapping in the [Seeded Demo Accounts](#2-seeded-demo-accounts) table.
  2. If using a custom account, verify the password via the [Forgot Password](#6-credential-recovery-lookup) on-screen recovery modal.
  3. Check if the email was registered using Google Sign-In; if so, you must use the **Continue with Google** login.

### Missing Firestore role
* **Symptom**: Login succeeds, but the user is redirected to a generic fallback page or gets an access error due to role mismatch.
* **Solution**: Check the user profile document in Firestore `/users/{uid}`. Verify that the `role` field exists and is set to one of the valid RBAC string scopes matching the target portal clearance (e.g. `employee`, `teamlead`, `ld`, `chro`, `ceo`, `admin`).

### Permission denied
* **Symptom**: Console throws a `Missing or insufficient permissions` exception when loading directories or assigning task scopes.
* **Solution**: 
  1. Verify the client's current session state.
  2. Check `firestore.rules` to ensure the current authenticated user's metadata satisfies read/write restrictions (such as verifying that coordinators belong to the designated editor scopes).

### Session expired
* **Symptom**: User is working inside a dashboard and is suddenly redirected back to their portal gateway login screen.
* **Solution**: Firebase tokens expire after 1 hour of inactivity. Log back into the gateway to issue a new authentication token and renew the session.

### Dashboard redirect failure
* **Symptom**: Form verification completes successfully, but the browser remains stuck on the login gate without routing.
* **Solution**: 
  1. Inspect the browser console for JavaScript import exceptions.
  2. Confirm that the redirect destination mapping in the `ROLE_DASHBOARDS` map inside `js/auth.js` matches the dashboard filename exactly.

### Password reset issues
* **Symptom**: Clicking Forgot Password for a custom account returns "No registered account found".
* **Solution**: 
  1. Verify that the email spelling matches the profile record in Firestore `/users`.
  2. Confirm that the account has been initialized once through registration or onboarding so its profile document is present in the database.

---

## 15. Best Practices
To maintain platform integrity and security standards, developers and administrators should adhere to the following best practices:

* **Never Hardcode Passwords**: Never store raw password strings in script files, environment configurations, or frontend layouts. Standardize temporary passwords inside database documents only, ensuring that production configurations enforce password resets immediately.
* **Leverage Firebase Authentication**: Always utilize the standard Firebase Authentication SDK API methods (`signInWithEmailAndPassword`, `createUserWithEmailAndPassword`) for user verification. Do not design custom server authentication wrappers.
* **Validate Roles on Every Login**: Ensure that client route guards check the Firestore `/users/{uid}/role` field on every authentication gate transition to ensure correct privilege clearance.
* **Restrict Firestore Access**: Regularly audit and maintain Firestore security rules in `firestore.rules`. Block all direct guest access to the database and limit profile updates strictly to matching authenticated users (`request.auth.uid == uid`).
* **Keep Demo Credentials Updated**: Periodically review the seeded accounts and coordinate any changes directly with this credentials reference file so team members and reviewers always have active, valid logins.
* **Remove Unused Accounts**: Regularly purge inactive sandbox test accounts from both the Firebase Auth dashboard and Firestore collections to minimize the data footprint and reduce unauthorized entry points.








