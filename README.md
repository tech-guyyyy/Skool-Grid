# SKOOL GRID

**SKOOL GRID** is a Firebase-powered academic operations platform built for **Federal University of Technology, Minna (FUTMINNA)** and institutional campuses. It unifies role-routed **Student**, **Staff (Lecturer)**, and **Admin** portals with live timed class check-ins, WhatsApp-style course channels, academic level progression tracking, parent/student score notifications, and **Google Workspace** integrations.

---

## Key Features

### 1. Institutional Authentication & Role Routing
- **Dual Auth Methods**: Supports **Email & Password** (`createUserWithEmailAndPassword` / `signInWithEmailAndPassword` with email verification & password reset) alongside **Google Sign-In**.
- **FUTMINNA Email Enforcement**: Validates institutional emails ending in `@futminna.edu.ng` (including subdomains such as `@st.futminna.edu.ng`) against an Admin-managed allowlist in Firestore (`settings/school`).
- **Academic Profile & Level Progression**: Captures **Full Name**, **School** (e.g., SICT, SEET, SIPET, SPS, SAAT, SET), **Department**, **Matric/Staff ID**, and **Current Level** (`100 Level` through `500 Level` / `Postgraduate`). Students track and update their level across semesters with an immutable `levelHistory` timeline.
- **Role Security**: Students activate immediately (`verified: true`); Staff/Lecturer signups enter a `verified: false` pending queue until approved by an Admin.

### 2. Staff (Lecturer) Portal
- **Courses, Lecture Scheduling & Assignments**: Create courses, schedule dated lecture sessions with venues or Google Meet links, and publish assignments with strict due dates/times and linked Google Docs/Forms.
- **Live Class Check-In Controller**: Open 15-minute attendance windows generating a cryptographic 4-digit check-in code and scannable QR code (`qrcode.react`). Codes are SHA-256 hashed before storage in Firestore so students cannot inspect codes from client payloads.
- **WhatsApp-Style Class Channels**: Manage per-course feeds for announcements, lecture materials, and Q&A, with instant **Broadcast Only** vs **Open Discussion** toggles and message pinning.
- **Grading & Parent Score Alerts**: Grade submissions, record CA/Exam scores, publish results, and send student + guardian score alerts via **Gmail** (gated by explicit user confirmation dialogs).

### 3. Student Portal
- **One-Tap Live Check-In**: Active lecture sessions appear at the top of the dashboard; enter the 4-digit code or scanned QR payload to record verified attendance before expiry.
- **Timetable & Assignment Tracker**: Chronological lecture schedule with live countdowns and assignment deadlines with inline submission tracking.
- **Class Channels & Course Catalog**: Browse active courses, enroll with parent/guardian contact info, preview attached Google Docs/Slides/Forms, and join class Q&A.
- **Level Tracker & Published Results**: View published CA/Exam scores, read academic alerts, and advance academic standing across levels.

### 4. Admin Governance & Emergency Reset
- **Staff Verification Queue**: Approve or revoke pending lecturer accounts.
- **User & Channel Moderation**: Mute, unmute, suspend, or restore users and moderate/delete messages in any course channel.
- **Domain Policy Management**: Configure approved institutional email domains and active semester terms.
- **Console-Locked Admin Reset**: `/admins/{uid}` is strictly locked from all client writes in `firestore.rules`, allowing instant ownership transfer or emergency reset directly from the Firebase Console.

### 5. Google Workspace Integrations
- **Google Meet**: Provision live virtual lecture rooms directly from course creation.
- **Google Calendar**: Sync lecture sessions to personal or lecturer calendars.
- **Google Docs, Slides & Forms**: Preview attached briefs, slide decks, and quiz forms/responses inside the Workspace Hub.
- **Gmail**: Dispatch student and guardian grade notifications with confirmation modals.
- **Google Chat**: Bridge course announcements to Google Chat spaces (requires Business/Enterprise Google Workspace and Cloud Console Chat app configuration).

### 6. Interactive Demo Mode & Firestore Seeder
- **Zero-Auth Demo Sandbox**: Click **Launch Interactive Demo** on the Sign Up / Log In page to explore simulated FUTMINNA courses, live check-in code `4829`, active class channels, grading, level progression, and Admin moderation across Student, Staff, and Admin views.
- **Live Firestore Seeder**: Signed-in Admins can seed sample courses, lecture sessions, channel messages, and assignments directly into Firestore from the Admin Portal.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, `qrcode.react`
- **Backend & Persistence**: Firebase Authentication, Cloud Firestore, hardened Firestore Security Rules (`@firebase/eslint-plugin-security-rules`)
- **Workspace APIs**: Google Calendar v3, Gmail v1, Meet v2, Docs v1, Slides v1, Forms v1, Chat v1 (client-side OAuth Bearer token cached strictly in memory)

---

## Firestore Data Model

```text
admins/{adminId}                                      # Console-only admin records
settings/school                                       # Approved domains & active term
users/{userId}                                        # Non-PII profile (role, school, dept, currentLevel)
users/{userId}/private/contact                        # Isolated PII (email, parentName, parentEmail, parentPhone)
users/{userId}/levelHistory/{entryId}                 # Academic level progression history
classes/{classId}                                     # Course metadata & broadcastOnly flag
classes/{classId}/members/{memberId}                  # Enrolled students
classes/{classId}/messages/{msgId}                    # Class channel feed (announcements, materials, chat)
classes/{classId}/sessions/{sessionId}                # Lecture sessions (checkInCodeHash, expiresAt)
classes/{classId}/sessions/{sessionId}/secret/code    # Lecturer-only plaintext 4-digit check-in code
classes/{classId}/sessions/{sessionId}/attendance/{uid}
assignments/{assignmentId}                            # Coursework & Google Doc/Form links
submissions/{submissionId}                            # Student assignment submissions
grades/{gradeId}                                      # CA, Assignment, and Exam grades
notifications/{notificationId}                        # In-app schedule, assignment, and grade alerts
```

---

## Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Firebase
Ensure `firebase-applet-config.json` is populated with your Firebase Web SDK configuration and `firestoreDatabaseId`.

In the **Firebase Console**:
1. Enable **Google** and **Email/Password** providers under **Authentication → Sign-in method**.
2. Deploy `firestore.rules` to your Firestore database.
3. Optional: Add admin UID documents under `/admins/{uid}` in Firestore Data for emergency super-admin management.

### 3. Run Development Server
```bash
npm run dev
```
The app runs at `http://localhost:3000`.

### 4. Verify Build, Types & Security Rules
```bash
npm run lint
npm run build
npx eslint firestore.rules
```

---

## Security Notes

- Review and tailor `firestore.rules` to your institution's compliance requirements before broad production deployment.
- Google Workspace OAuth access tokens are stored strictly in memory (`src/firebase.ts`) and cleared on sign-out.
- Mutating Google Workspace calls (Gmail sends, Calendar event creation, Meet room provisioning, Chat posts) require explicit confirmation via `WorkspaceConfirmModal`.
