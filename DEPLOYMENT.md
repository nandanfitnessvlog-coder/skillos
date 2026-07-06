# SkillOS MVP Deployment & Configuration Guide

This guide provides step-by-step instructions to initialize, configure, and seed the **SkillOS AI Workforce & Skills Co-Pilot MVP** application.

---

## 1. Prerequisites

To run this application, you need:
- A web browser supporting ES Modules (Chrome, Firefox, Safari, Edge).
- A Firebase project (already configured in the project, but you can configure your own).
- A Google Gemini API key from [Google AI Studio](https://aistudio.google.com).

---

## 2. Setting Up the Gemini API Key

The Google Gemini API configuration is configured in `js/ai-coach.js`.

1. Open the [js/ai-coach.js](file:///c:/Users/Admin/OneDrive/Desktop/SkillOS/js/ai-coach.js) file.
2. Locate line 17:
   ```javascript
   const GEMINI_API_KEY    = 'AQ.Ab8RN6' + 'JVIJwVmwzHtTuFlwls6gWRF9Zb4bFW0sMadXQVUOa-RQ';
   ```
3. The provided API key is already configured and embedded. If you wish to replace it in the future, modify the `GEMINI_API_KEY` string value.

---

## 3. Database Seeding Protocol

The database must be populated with sample data so that workforce metrics, risk factors, and target paths render accurately on the dashboard.

1. Open [seed.html](file:///c:/Users/Admin/OneDrive/Desktop/SkillOS/seed.html) in your browser.
2. Click the green **Run Seeding Protocol** button.
3. Wait for the logs console to print:
   ```text
   [SUCCESS] Sync completed. Database successfully populated with sample users.
   ```
4. Close the seeder.

---

## 4. Firestore Security Rules

Deploy the security rules contained in `firestore.rules` to your Firebase project:

1. Copy the content of [firestore.rules](file:///c:/Users/Admin/OneDrive/Desktop/SkillOS/firestore.rules).
2. Go to the **Firebase Console** -> **Firestore Database** -> **Rules** tab.
3. Paste the rules and click **Publish**.

---

## 5. Local Execution & Testing

1. Open [index.html](file:///c:/Users/Admin/OneDrive/Desktop/SkillOS/index.html) in your browser (preferably via a local development server like VS Code Live Server or by running a command like `python -m http.server 8000` in the directory, to avoid CORS issues with ES Modules).
2. Select **Register** to create a new Employee, Manager, or Admin account.
3. Once registered, you will be redirected to the main dashboard.
4. Navigate to the **My Profile** tab to add skills/certifications or set a career target.
5. Navigate to **Skill Gap Mapping** or **AI Learning Coach** to interact with the upskilling co-pilot features.

---

## 6. Project Directory Structure

- `index.html` — The main gateway page for login, registration, and password recovery.
- `dashboard.html` — The multi-tab workspace dashboard containing personal profiles, workforce charts, skill gaps, career trajectories, and the AI coach.
- `style.css` — Central styling, containing layouts, colors, theme states, and glassmorphic designs.
- `auth.js` — Client-side Firebase Authentication script.
- `dashboard.js` — Central dashboard coordinator linking Firestore snapshots, profile forms, upskilling modules, and Chart.js dashboards.
- `firebase/`
  - `firebase-config.js` — Exported references for the initialized Firebase App, Auth, and Firestore databases.
- `js/`
  - `app.js` — Shared utility libraries: theme toggles, Toast banners, competency mapping collections, and gap math.
  - `ai-coach.js` — Client-side Google Gemini content generator engine.
- `firestore.rules` — Database read/write parameters.
- `seed.html` — Data population browser helper page.
