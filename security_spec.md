# SKOOL GRID Security Specification (Phase 0)

## 1. Data Invariants
1. **Admin Immutability**: `/admins/{adminId}` can NEVER be created, updated, or deleted from any client SDK. Emergency admin reset happens exclusively in Firebase Console.
2. **Role & Verification Integrity**: A user signing up via `/users/{userId}` can only choose `role: 'student'` (`verified: true`) or `role: 'staff'` (`verified: false`). A user can NEVER self-verify as staff, un-suspend themselves, or un-mute themselves.
3. **PII Isolation**: User email and parent/guardian contact info live in `/users/{userId}/private/contact`, readable only by the owner or Admin (and enrolled class lecturers via `/classes/{classId}/members/{memberId}` for their own class roster).
4. **Broadcast-Only Channel Enforcement**: When `classes/{classId}.broadcastOnly == true`, students cannot post to `/classes/{classId}/messages`. Suspended or muted students cannot post at any time.
5. **Live Check-In Integrity**: Students cannot check into `/classes/{classId}/sessions/{sessionId}/attendance/{studentUid}` unless they are an enrolled active student, `session.isOpen == true`, `request.time <= session.expiresAt`, and `submittedCodeHash == session.checkInCodeHash`. Plaintext `checkInCode` is isolated in `/secret/code` readable only by the lecturer or admin.
6. **Grade Privacy & Terminal Lock**: Students can only read `/grades/{gradeId}` where `studentId == request.auth.uid && published == true`. Submissions locked as `status == 'graded'` cannot be altered by students.

## 2. "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Self-Admin Escalation**: Student writes `{ email: "attacker@school.edu.ng", level: "superadmin" }` to `/admins/attackerUid`.
2. **Self-Verified Staff Signup**: Attacker creates `/users/attackerUid` with `{ role: "staff", verified: true }`.
3. **Self-Unban / Self-Unmute**: Suspended user updates `/users/attackerUid` with `{ suspended: false, muted: false }`.
4. **Ghost Field Injection (Shadow Update)**: User updates `/users/myUid` with `{ displayName: "Real Name", isAdmin: true }`.
5. **Email Spoof Admin Bypass**: Unverified email token (`email_verified: false`) attempts admin read/write.
6. **PII Scrape**: Non-owner student calls `getDoc` on `/users/otherUid/private/contact`.
7. **Unverified Staff Class Creation**: Unverified staff (`verified: false`) attempts to create `/classes/csc999`.
8. **Broadcast Bypass**: Student attempts to post a chat message to `/classes/csc301/messages` while `broadcastOnly == true`.
9. **Muted Student Chatting**: Muted student (`muted: true`) attempts to post to `/classes/csc301/messages`.
10. **Check-In Code Spoof / Expired Check-In**: Student submits wrong `submittedCodeHash` or checks in after `expiresAt`.
11. **Unpublished Grade Snooping**: Student queries or reads `/grades/{gradeId}` where `published == false`.
12. **Post-Grading Submission Tampering**: Student updates `/submissions/{subId}` after lecturer marked `status: "graded"`.
