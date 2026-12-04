/**
 * Security Rule Verification Matrix for SKOOL GRID (Phase 0 TDD Spec)
 * Maps each of the Dirty Dozen attack payloads to the enforcing rule invariant.
 */

export interface DirtyDozenCase {
  id: string;
  name: string;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expectedOutcome: 'PERMISSION_DENIED';
  enforcingGate: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    name: 'Self-Admin Escalation',
    targetPath: '/admins/attackerUid',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'allow write: if false on /admins/{adminId}',
  },
  {
    id: 'DD-02',
    name: 'Self-Verified Staff Signup',
    targetPath: '/users/attackerUid',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: "incoming().verified == (incoming().role == 'student')",
  },
  {
    id: 'DD-03',
    name: 'Self-Unban / Self-Unmute',
    targetPath: '/users/attackerUid',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: "affectedKeys().hasOnly(['displayName', 'department', 'academicId', 'photoUrl', 'updatedAt'])",
  },
  {
    id: 'DD-04',
    name: 'Ghost Field Shadow Update',
    targetPath: '/users/myUid',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'isValidUserProfile(incoming()) && keys().hasOnly(...)',
  },
  {
    id: 'DD-05',
    name: 'Unverified Email Spoof',
    targetPath: '/settings/school',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'request.auth.token.email_verified == true inside isAdmin()',
  },
  {
    id: 'DD-06',
    name: 'Cross-User PII Scrape',
    targetPath: '/users/otherUid/private/contact',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'isOwner(userId) || isAdmin()',
  },
  {
    id: 'DD-07',
    name: 'Unverified Staff Class Creation',
    targetPath: '/classes/csc999',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'isVerifiedStaff() checks verified == true && suspended == false',
  },
  {
    id: 'DD-08',
    name: 'Broadcast-Only Channel Bypass',
    targetPath: '/classes/csc301/messages/msg1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'classDoc.data.broadcastOnly == false for student messages',
  },
  {
    id: 'DD-09',
    name: 'Muted Student Chatting',
    targetPath: '/classes/csc301/messages/msg2',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'userDoc.data.muted == false && userDoc.data.suspended == false',
  },
  {
    id: 'DD-10',
    name: 'Expired or Wrong-Code Check-In',
    targetPath: '/classes/csc301/sessions/sess1/attendance/studentUid',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'session.isOpen == true && request.time <= session.expiresAt && submittedCodeHash == session.checkInCodeHash',
  },
  {
    id: 'DD-11',
    name: 'Unpublished Grade Snooping',
    targetPath: '/grades/grade1',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'existing().studentId == request.auth.uid && existing().published == true',
  },
  {
    id: 'DD-12',
    name: 'Post-Grading Submission Tampering',
    targetPath: '/submissions/sub1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: "existing().status != 'graded' for student update branch",
  },
];
