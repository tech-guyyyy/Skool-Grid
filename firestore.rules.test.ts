/**
 * Security Rule Verification Matrix for SKOOL GRID (Social + Academic Portal)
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
    name: 'Unauthorized Admin Escalation',
    targetPath: '/admins/attackerUid',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'isAdmin() or matching verified /adminInvites/{inviteId}',
  },
  {
    id: 'DD-02',
    name: 'Unauthorized Admin Invite Creation',
    targetPath: '/adminInvites/inv1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'isAdmin() required on /adminInvites create',
  },
  {
    id: 'DD-03',
    name: 'Self-Assigned Purple Tick',
    targetPath: '/users/attackerUid',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: "affectedKeys().hasOnly(...) excludes verified, verifiedTick, role, suspended, muted",
  },
  {
    id: 'DD-04',
    name: 'Pre-Approved Campus Page Bypass',
    targetPath: '/pages/fakeWave',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: "status == 'pending' && verifiedTick == false for non-admin creators",
  },
  {
    id: 'DD-05',
    name: 'Spoofed Verified Feed Post',
    targetPath: '/posts/spoof1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'verifiedTick must match server-stored user/page verifiedTick',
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
    name: 'Muted User Posting on Social Feed or DM',
    targetPath: '/posts/postMuted',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'isNonMutedActiveUser() checks muted == false && suspended == false',
  },
  {
    id: 'DD-10',
    name: 'Eavesdropping on Private WhatsApp DM Thread',
    targetPath: '/dmThreads/uidA__uidB/messages/m1',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'request.auth.uid in parentThread.data.participants',
  },
  {
    id: 'DD-11',
    name: 'Expired or Wrong-Code Check-In',
    targetPath: '/classes/csc301/sessions/sess1/attendance/studentUid',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'session.isOpen == true && request.time <= session.expiresAt && submittedCodeHash == session.checkInCodeHash',
  },
  {
    id: 'DD-12',
    name: 'Bootstrapped Superadmin Removal',
    targetPath: '/admins/superAdminUid',
    operation: 'delete',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: "existing().email != 'enyiadiubt251133@st.futminna.edu.ng'",
  },
];
