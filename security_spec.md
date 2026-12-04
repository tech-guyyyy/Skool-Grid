# Security Specification — SKOOL GRID (Social + Academic Portal)

## 1. Core Data Invariants
1. **Strict Admin Exclusivity**: Only `enyiadiubt251133@st.futminna.edu.ng` (bootstrapped superadmin) and accounts explicitly recorded in `/admins/{uid}` (or invited via `/adminInvites/{inviteId}`) hold Admin privileges.
2. **Email Verification Gate**: `isSignedIn()` mandates `request.auth != null && request.auth.token.email_verified == true`.
3. **PII Isolation**: User emails and parent/guardian contacts stay isolated under `/users/{uid}/private/contact` (owner or admin only).
4. **Staff & Page Verification Integrity**: New staff accounts default to `verified: false`; new student-created Campus Pages default to `status: 'pending'` and `verifiedTick: false`. Only Admins can approve pages or grant purple verification ticks.
5. **Anti-Spoof Purple Tick**: Feed post creation verifies `verifiedTick` matches the user's or approved page's server-stored `verifiedTick` status.
6. **Master Gate Chat Isolation**: Direct messages under `/dmThreads/{threadId}/messages` are strictly gated to `request.auth.uid in participants`.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. Self-promotion to `/admins/{attackerUid}` without an existing admin or matching verified `/adminInvites/{inviteId}`.
2. Unauthorized user calling `create` on `/adminInvites/{id}`.
3. Self-setting `verifiedTick: true` on `/users/{attackerUid}` update.
4. Creating a Campus Page with pre-set `status: 'approved'` or `verifiedTick: true` as a non-admin student.
5. Publishing a `FeedPost` impersonating a verified page (`authorType: 'page'`) owned by someone else or setting `verifiedTick: true` on an unverified user.
6. Reading another user's `/users/{otherUid}/private/contact`.
7. Creating an unverified staff course `/classes/{id}`.
8. Student posting in a `broadcastOnly: true` class channel.
9. Muted or suspended user creating a FeedPost, CampusEvent, or DirectMessage.
10. Reading or writing `/dmThreads/{threadId}/messages` when `request.auth.uid` is not in `participants`.
11. Student forging attendance with wrong `submittedCodeHash` or expired `expiresAt`.
12. Deleting the bootstrapped superadmin (`enyiadiubt251133@st.futminna.edu.ng`) from `/admins/{uid}`.
