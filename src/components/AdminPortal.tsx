import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Check,
  Database,
  Flag,
  KeyRound,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  db,
  verifyAdminWithGooglePopup,
  verifyAdminWithPassword,
} from '../firebase';
import { seedFirestoreDemoData } from '../services/firestoreDemoSeeder';
import {
  AdminInvite,
  AdminRecord,
  CampusPage,
  CourseClass,
  SchoolSettings,
  UserProfile,
  WorkspaceActionConfirmation,
} from '../types/skoolgrid';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { clampStr, deriveUsernameFromEmail, FIELD_LIMITS } from '../utils/validation';
import { AvatarBadge, VerifiedBadge } from './VerifiedBadge';
import { WhatsAppChatHub } from './WhatsAppChatHub';

type AdminTab = 'approvals' | 'pages' | 'users' | 'admins' | 'channels' | 'settings';

export const SUPER_ADMIN_EMAIL = 'enyiadiubt251133@st.futminna.edu.ng';

interface AdminPortalProps {
  firebaseUser: User;
  currentUser: UserProfile;
  schoolSettings: SchoolSettings;
  accessToken: string | null;
  onReconnectToken: () => Promise<string | null>;
  onInspectWorkspaceUrl: (kind: 'docs' | 'slides' | 'forms', url: string) => void;
  onRequestConfirm: (conf: WorkspaceActionConfirmation) => void;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  firebaseUser,
  currentUser,
  schoolSettings,
  accessToken,
  onReconnectToken,
  onInspectWorkspaceUrl,
  onRequestConfirm,
}) => {
  const isSuperAdmin = firebaseUser.email?.toLowerCase() === SUPER_ADMIN_EMAIL;
  const hasPasswordProvider = firebaseUser.providerData.some((p) => p.providerId === 'password');

  // Password / Identity Gate for Admin Panel Access
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [gatePassword, setGatePassword] = useState('');
  const [gateLoading, setGateLoading] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);

  const [tab, setTab] = useState<AdminTab>('approvals');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [pages, setPages] = useState<CampusPage[]>([]);
  const [classes, setClasses] = useState<CourseClass[]>([]);
  const [admins, setAdmins] = useState<AdminRecord[]>([]);
  const [adminInvites, setAdminInvites] = useState<AdminInvite[]>([]);
  const [searchTerm, setSearchTerm] = useState('');

  // Admin invite / promotion form state
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [addingAdmin, setAddingAdmin] = useState(false);

  // School settings form state
  const [schoolName, setSchoolName] = useState(schoolSettings.schoolName);
  const [activeTerm, setActiveTerm] = useState(schoolSettings.activeTerm);
  const [domainsInput, setDomainsInput] = useState(schoolSettings.approvedDomains.join(', '));
  const [savingSettings, setSavingSettings] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setSchoolName(schoolSettings.schoolName);
    setActiveTerm(schoolSettings.activeTerm);
    setDomainsInput(schoolSettings.approvedDomains.join(', '));
  }, [schoolSettings]);

  useEffect(() => {
    if (!adminUnlocked) return;

    const unsubUsers = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        setUsers(snap.docs.map((d) => d.data() as UserProfile));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    const unsubPages = onSnapshot(
      collection(db, 'pages'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CampusPage, 'id'>),
        }));
        list.sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setPages(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'pages')
    );

    const unsubClasses = onSnapshot(
      query(collection(db, 'classes'), where('isActive', '==', true)),
      (snap) => {
        setClasses(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CourseClass, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'classes')
    );

    const adminsQuery = isSuperAdmin
      ? collection(db, 'admins')
      : query(collection(db, 'admins'), where('addedBy', '==', currentUser.uid));

    const unsubAdmins = onSnapshot(
      adminsQuery,
      async (snap) => {
        const list = snap.docs.map((d) => d.data() as AdminRecord);
        if (!isSuperAdmin && !list.some((a) => a.uid === currentUser.uid)) {
          try {
            const selfDoc = await getDoc(doc(db, 'admins', currentUser.uid));
            if (selfDoc.exists()) {
              list.unshift(selfDoc.data() as AdminRecord);
            }
          } catch {
            // ignore
          }
        }
        setAdmins(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'admins')
    );

    const invitesQuery = isSuperAdmin
      ? collection(db, 'adminInvites')
      : query(collection(db, 'adminInvites'), where('addedBy', '==', currentUser.uid));

    const unsubInvites = onSnapshot(
      invitesQuery,
      (snap) => {
        setAdminInvites(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminInvite, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'adminInvites')
    );

    return () => {
      unsubUsers();
      unsubPages();
      unsubClasses();
      unsubAdmins();
      unsubInvites();
    };
  }, [adminUnlocked, isSuperAdmin, currentUser.uid]);

  const handlePasswordUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gatePassword) return;
    setGateLoading(true);
    setGateError(null);
    try {
      await verifyAdminWithPassword(firebaseUser, gatePassword);
      setGatePassword('');
      setAdminUnlocked(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Verification failed.';
      if (msg.includes('wrong-password') || msg.includes('invalid-credential')) {
        setGateError('Incorrect password. Enter the password for your SKOOL GRID admin account.');
      } else {
        setGateError(msg);
      }
    } finally {
      setGateLoading(false);
    }
  };

  const handleGoogleUnlock = async () => {
    setGateLoading(true);
    setGateError(null);
    try {
      await verifyAdminWithGooglePopup(firebaseUser);
      setAdminUnlocked(true);
    } catch (err) {
      setGateError(err instanceof Error ? err.message : 'Google re-authentication failed.');
    } finally {
      setGateLoading(false);
    }
  };

  if (!adminUnlocked) {
    return (
      <div className="max-w-md mx-auto px-6 py-16">
        <div className="bg-white border border-slate-200 rounded-xl p-7 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">Admin Panel Security Check</h1>
              <p className="text-xs text-slate-500">
                Confirm your credentials for {firebaseUser.email}
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            Access to the SKOOL GRID Admin Console is restricted to authorized administrators and
            requires identity re-verification for this session.
          </p>

          {gateError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {gateError}
            </div>
          )}

          {hasPasswordProvider ? (
            <form onSubmit={handlePasswordUnlock} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Account Password
                </label>
                <input
                  type="password"
                  required
                  value={gatePassword}
                  onChange={(e) => setGatePassword(e.target.value)}
                  placeholder="Enter your SKOOL GRID password"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <button
                type="submit"
                disabled={gateLoading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
              >
                <KeyRound className="w-4 h-4" />
                {gateLoading ? 'Verifying...' : 'Unlock Admin Panel'}
              </button>
            </form>
          ) : (
            <button
              type="button"
              disabled={gateLoading}
              onClick={() => void handleGoogleUnlock()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
            >
              <ShieldCheck className="w-4 h-4" />
              {gateLoading ? 'Verifying...' : 'Confirm Identity with Google'}
            </button>
          )}
        </div>
      </div>
    );
  }

  const pendingStaff = users.filter((u) => u.role === 'staff' && !u.verified);
  const pendingPages = pages.filter((p) => p.status === 'pending');
  const reviewedPages = pages.filter((p) => p.status !== 'pending');

  const filteredUsers = users.filter((u) => {
    const q = searchTerm.toLowerCase().replace(/^@/, '');
    const uname = (u.username || deriveUsernameFromEmail('', u.displayName)).toLowerCase();
    return (
      u.displayName.toLowerCase().includes(q) ||
      uname.includes(q) ||
      u.emailDomain.toLowerCase().includes(q) ||
      (u.department || '').toLowerCase().includes(q)
    );
  });

  const handleVerifyStaff = async (u: UserProfile, verify: boolean) => {
    const path = `users/${u.uid}`;
    try {
      await updateDoc(doc(db, 'users', u.uid), {
        verified: verify,
        ...(verify ? { verifiedTick: true } : {}),
        updatedAt: serverTimestamp(),
      });
      setNotice(
        verify ? `Verified ${u.displayName} as Lecturer.` : `Revoked staff verification for ${u.displayName}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleToggleUserPurpleTick = async (u: UserProfile) => {
    const path = `users/${u.uid}`;
    try {
      const next = !u.verifiedTick;
      await updateDoc(doc(db, 'users', u.uid), {
        verifiedTick: next,
        updatedAt: serverTimestamp(),
      });
      setNotice(
        next
          ? `Granted purple verification tick to ${u.displayName}.`
          : `Removed purple verification tick from ${u.displayName}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleToggleMute = async (u: UserProfile) => {
    const path = `users/${u.uid}`;
    try {
      await updateDoc(doc(db, 'users', u.uid), {
        muted: !u.muted,
        updatedAt: serverTimestamp(),
      });
      setNotice(`${u.displayName} ${!u.muted ? 'muted' : 'unmuted'} in channels & feed.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleToggleSuspend = async (u: UserProfile) => {
    const path = `users/${u.uid}`;
    try {
      await updateDoc(doc(db, 'users', u.uid), {
        suspended: !u.suspended,
        updatedAt: serverTimestamp(),
      });
      setNotice(`${u.displayName} ${!u.suspended ? 'suspended' : 'restored'}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleReviewPage = async (
    pg: CampusPage,
    status: 'approved' | 'rejected',
    grantTick?: boolean
  ) => {
    const path = `pages/${pg.id}`;
    try {
      await updateDoc(doc(db, 'pages', pg.id), {
        status,
        verifiedTick: typeof grantTick === 'boolean' ? grantTick : pg.verifiedTick,
        updatedAt: serverTimestamp(),
      });
      setNotice(
        status === 'approved'
          ? `Approved "${pg.name}" (@${pg.handle})${grantTick ? ' with purple tick' : ''}.`
          : `Marked page "${pg.name}" as rejected.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleTogglePagePurpleTick = async (pg: CampusPage) => {
    const path = `pages/${pg.id}`;
    try {
      const next = !pg.verifiedTick;
      await updateDoc(doc(db, 'pages', pg.id), {
        verifiedTick: next,
        updatedAt: serverTimestamp(),
      });
      setNotice(
        next
          ? `Granted purple tick to ${pg.name} (@${pg.handle}).`
          : `Removed purple tick from ${pg.name}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = newAdminEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setNotice('Enter a valid school email address for the new admin.');
      return;
    }

    setAddingAdmin(true);
    try {
      if (newAdminUid.trim()) {
        const targetUid = newAdminUid.trim();
        await setDoc(doc(db, 'admins', targetUid), {
          uid: targetUid,
          email: clampStr(cleanEmail, FIELD_LIMITS.email),
          displayName: clampStr(newAdminName || cleanEmail.split('@')[0], FIELD_LIMITS.displayName),
          addedBy: currentUser.uid,
          level: 'admin',
          createdAt: serverTimestamp(),
        });
        setNotice(
          `Granted immediate Admin Portal access to ${cleanEmail}. They will unlock it using their account password.`
        );
      } else {
        await addDoc(collection(db, 'adminInvites'), {
          email: clampStr(cleanEmail, FIELD_LIMITS.email),
          addedBy: currentUser.uid,
          addedByEmail: clampStr(firebaseUser.email || '', FIELD_LIMITS.email),
          createdAt: serverTimestamp(),
        });
        setNotice(
          `Authorized ${cleanEmail} as Admin. As soon as they log in with their verified email & password, the Admin button activates for them.`
        );
      }
      setNewAdminEmail('');
      setNewAdminUid('');
      setNewAdminName('');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'admins / adminInvites');
    } finally {
      setAddingAdmin(false);
    }
  };

  const handleRevokeAdmin = async (adm: AdminRecord) => {
    if (adm.email.toLowerCase() === SUPER_ADMIN_EMAIL) {
      setNotice('The primary super-admin account cannot be revoked from the UI.');
      return;
    }
    try {
      await deleteDoc(doc(db, 'admins', adm.uid));
      setNotice(`Revoked admin access for ${adm.email}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `admins/${adm.uid}`);
    }
  };

  const handleDeleteInvite = async (inv: AdminInvite) => {
    try {
      await deleteDoc(doc(db, 'adminInvites', inv.id));
      setNotice(`Cancelled pending admin invite for ${inv.email}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `adminInvites/${inv.id}`);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedDomains = domainsInput
      .split(',')
      .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
      .filter(Boolean)
      .slice(0, 25);

    if (parsedDomains.length === 0) {
      setNotice('Please provide at least one approved email domain.');
      return;
    }

    setSavingSettings(true);
    try {
      await setDoc(doc(db, 'settings', 'school'), {
        schoolName: clampStr(schoolName, FIELD_LIMITS.schoolName),
        activeTerm: clampStr(activeTerm, FIELD_LIMITS.activeTerm),
        approvedDomains: parsedDomains,
        updatedAt: serverTimestamp(),
        updatedBy: currentUser.uid,
      });
      setNotice('School settings and approved email domains updated.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/school');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Admin Governance Console</h1>
          <p className="text-sm text-slate-500 mt-0.5 tabular-nums">
            {pendingStaff.length} pending staff · {pendingPages.length} pending pages ·{' '}
            {users.length} users · {admins.length} delegated admins
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'approvals', label: `Staff (${pendingStaff.length})` },
              { id: 'pages', label: `Pages & Ticks (${pendingPages.length})` },
              { id: 'users', label: 'Users' },
              { id: 'admins', label: 'Admin Team' },
              { id: 'channels', label: 'Channels' },
              { id: 'settings', label: 'Domains & Seed' },
            ] as { id: AdminTab; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="font-semibold text-emerald-800 ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {tab === 'approvals' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Pending Staff Verification Requests
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              New lecturer accounts remain restricted until verified here. Approving also grants a
              purple verified tick.
            </p>
          </div>
          {pendingStaff.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              No pending staff verification requests.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {pendingStaff.map((u) => (
                <div key={u.uid} className="p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{u.displayName}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      @{u.username || deriveUsernameFromEmail('', u.displayName)} · @{u.emailDomain}{' '}
                      · {u.school || 'FUTMINNA'} · {u.department || 'No department'} · ID:{' '}
                      {u.academicId || 'N/A'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleVerifyStaff(u, true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve Lecturer
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'pages' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Pending Student Page Applications
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Students can apply to create Campus Pages. Approve them here and optionally grant
                  the Twitter-style purple tick.
                </p>
              </div>
              <span className="text-xs font-semibold text-amber-700 tabular-nums">
                {pendingPages.length} awaiting review
              </span>
            </div>

            {pendingPages.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No pending campus page applications right now.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {pendingPages.map((pg) => (
                  <div key={pg.id} className="p-5 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <AvatarBadge name={pg.name} src={pg.avatarUrl} tone="violet" />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900">{pg.name}</p>
                        <p className="text-xs font-mono text-slate-500">
                          @{pg.handle} · {pg.category} · Applicant: {pg.ownerName}
                        </p>
                        <p className="text-xs text-slate-600 mt-1">{pg.description}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleReviewPage(pg, 'approved', true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-violet-700 rounded-lg hover:bg-violet-800"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Approve + Purple Tick
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleReviewPage(pg, 'approved', false)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Approve Only
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleReviewPage(pg, 'rejected', false)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-50"
                      >
                        <X className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Active &amp; Reviewed Campus Pages
              </h2>
              <Flag className="w-4 h-4 text-slate-400" />
            </div>
            {reviewedPages.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No reviewed pages yet. Seed Campus Wave and FUTMINNA IEEE from Domains &amp; Seed.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {reviewedPages.map((pg) => (
                  <div key={pg.id} className="p-4 px-6 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <AvatarBadge name={pg.name} src={pg.avatarUrl} tone="violet" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="text-sm font-bold text-slate-900">{pg.name}</span>
                          {pg.verifiedTick && <VerifiedBadge title="Purple Verified Tick" />}
                        </div>
                        <p className="text-xs font-mono text-slate-500">
                          @{pg.handle} · {pg.category} · Status: {pg.status}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleTogglePagePurpleTick(pg)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                          pg.verifiedTick
                            ? 'bg-violet-50 border-violet-200 text-violet-800 hover:bg-violet-100'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {pg.verifiedTick ? 'Revoke Purple Tick' : 'Grant Purple Tick'}
                      </button>
                      {pg.status === 'approved' ? (
                        <button
                          type="button"
                          onClick={() => void handleReviewPage(pg, 'rejected')}
                          className="px-3 py-1.5 text-xs font-medium text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-50"
                        >
                          Suspend Page
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleReviewPage(pg, 'approved')}
                          className="px-3 py-1.5 text-xs font-semibold text-emerald-700 border border-emerald-200 rounded-lg hover:bg-emerald-50"
                        >
                          Restore
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'users' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900">Campus User Directory</h2>
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search @username, name, department..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-6">User &amp; @Handle</th>
                  <th className="py-3 px-4">Role &amp; Status</th>
                  <th className="py-3 px-4">Domain</th>
                  <th className="py-3 px-6 text-right">Moderation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredUsers.map((u) => {
                  const handle = u.username || deriveUsernameFromEmail('', u.displayName);
                  return (
                    <tr key={u.uid}>
                      <td className="py-3.5 px-6">
                        <div className="flex items-center gap-1">
                          <span className="font-semibold text-slate-900">{u.displayName}</span>
                          {u.verifiedTick && <VerifiedBadge />}
                        </div>
                        <p className="text-xs font-mono text-emerald-800">@{handle}</p>
                        <p className="text-xs text-slate-500">
                          {u.currentLevel ? `${u.currentLevel} · ` : ''}
                          {u.department || 'General'} · {u.school || 'FUTMINNA'}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <span className="font-semibold text-slate-800 uppercase">{u.role}</span> ·{' '}
                        {u.suspended ? (
                          <span className="text-rose-700 font-semibold">Suspended</span>
                        ) : u.muted ? (
                          <span className="text-amber-700 font-semibold">Muted</span>
                        ) : u.verified ? (
                          <span className="text-emerald-700">Verified</span>
                        ) : (
                          <span className="text-amber-700">Pending</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-slate-600">
                        @{u.emailDomain}
                      </td>
                      <td className="py-3.5 px-6 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleToggleUserPurpleTick(u)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border ${
                            u.verifiedTick
                              ? 'bg-violet-50 border-violet-200 text-violet-800'
                              : 'border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <Sparkles className="w-3 h-3" />
                          {u.verifiedTick ? 'Tick On' : 'Purple Tick'}
                        </button>
                        {u.role === 'staff' && (
                          <button
                            type="button"
                            onClick={() => void handleVerifyStaff(u, !u.verified)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-slate-300 rounded-md hover:bg-slate-50"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            {u.verified ? 'Unverify' : 'Verify'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleToggleMute(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-slate-300 rounded-md hover:bg-slate-50"
                        >
                          {u.muted ? (
                            <>
                              <Volume2 className="w-3.5 h-3.5 text-emerald-700" />
                              Unmute
                            </>
                          ) : (
                            <>
                              <VolumeX className="w-3.5 h-3.5 text-amber-700" />
                              Mute
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleSuspend(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-slate-300 rounded-md hover:bg-slate-50"
                        >
                          <UserX className="w-3.5 h-3.5 text-rose-700" />
                          {u.suspended ? 'Restore' : 'Suspend'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setNewAdminUid(u.uid);
                            setNewAdminName(u.displayName);
                            setTab('admins');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-slate-300 rounded-md hover:bg-slate-50"
                          title="Add as delegated Admin"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-slate-700" />
                          Admin
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'admins' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAddAdmin}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div>
              <h2 className="text-base font-semibold text-slate-900">Add Delegated Admin</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Only listed admins see the Admin Portal button. Added admins unlock the panel using
                their own account password.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Admin School Email
              </label>
              <input
                type="email"
                required
                maxLength={FIELD_LIMITS.email}
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                placeholder="colleague@st.futminna.edu.ng"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Display Name (optional)
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.displayName}
                value={newAdminName}
                onChange={(e) => setNewAdminName(e.target.value)}
                placeholder="Name for admin roster"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Existing User UID (optional — leave blank for automatic email claim on login)
              </label>
              <input
                type="text"
                value={newAdminUid}
                onChange={(e) => setNewAdminUid(e.target.value)}
                placeholder="Auto-claimed when they log in if empty"
                className="w-full px-3.5 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>

            <button
              type="submit"
              disabled={addingAdmin}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
            >
              <UserPlus className="w-4 h-4" />
              {addingAdmin ? 'Authorizing...' : 'Grant Admin Access'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">Authorized Admins</h2>
                <span className="text-xs font-mono text-emerald-800">
                  Primary: {SUPER_ADMIN_EMAIL}
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                <div className="p-4 px-6 flex items-center justify-between gap-3 bg-emerald-50/40">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{SUPER_ADMIN_EMAIL}</p>
                    <p className="text-xs text-emerald-800">Bootstrapped Super-Admin (Protected)</p>
                  </div>
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                </div>

                {admins.map((adm) => (
                  <div key={adm.uid} className="p-4 px-6 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {adm.displayName || adm.email}
                      </p>
                      <p className="text-xs font-mono text-slate-500">
                        {adm.email} · {adm.level}
                      </p>
                    </div>
                    {adm.email.toLowerCase() !== SUPER_ADMIN_EMAIL && (
                      <button
                        type="button"
                        onClick={() => void handleRevokeAdmin(adm)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-rose-700 border border-rose-200 rounded-md hover:bg-rose-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {adminInvites.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-6 py-3.5 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Pending Admin Invites (Auto-Activated on Login)
                  </h3>
                </div>
                <div className="divide-y divide-slate-100">
                  {adminInvites.map((inv) => (
                    <div key={inv.id} className="p-4 px-6 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-mono text-slate-900">{inv.email}</p>
                        <p className="text-xs text-slate-500">
                          Awaiting verified sign-in to claim admin role
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteInvite(inv)}
                        className="px-2.5 py-1 text-xs font-medium text-rose-700 border border-rose-200 rounded-md hover:bg-rose-50"
                      >
                        Cancel
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'channels' && (
        <WhatsAppChatHub
          currentUser={currentUser}
          isAdmin={true}
          classes={classes}
          directoryUsers={users}
          dmThreads={[]}
          onInspectWorkspaceUrl={onInspectWorkspaceUrl}
        />
      )}

      {tab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveSettings}
            className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Approved School Email Domains &amp; Term
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Institution Name
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.schoolName}
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Active Academic Term / Semester
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.activeTerm}
                value={activeTerm}
                onChange={(e) => setActiveTerm(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Approved Email Domains (comma-separated)
              </label>
              <input
                type="text"
                required
                value={domainsInput}
                onChange={(e) => setDomainsInput(e.target.value)}
                placeholder="futminna.edu.ng"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
              <p className="text-xs text-slate-500 mt-1">
                Users signing up with an unlisted domain are blocked at registration.
              </p>
            </div>
            <button
              type="submit"
              disabled={savingSettings}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors"
            >
              {savingSettings ? 'Saving...' : 'Save Institutional Policy'}
            </button>
          </form>

          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2 text-slate-900">
                <Lock className="w-4 h-4 text-emerald-700" />
                <h2 className="text-base font-semibold">Admin Access &amp; Emergency Reset</h2>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                Admin privileges are strictly restricted to{' '}
                <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                  {SUPER_ADMIN_EMAIL}
                </code>{' '}
                and accounts explicitly authorized under{' '}
                <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                  /admins/{'{uid}'}
                </code>
                .
              </p>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-2">
                <p className="font-semibold flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-amber-700" />
                  Emergency Ownership Reset Procedure
                </p>
                <p>
                  To grant, transfer, or revoke Super-Admin access at the infrastructure level,
                  open Firebase Console → Firestore Database → <span className="font-mono">admins</span>{' '}
                  collection or update <span className="font-mono">firestore.rules</span>.
                </p>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <div className="flex items-center gap-2 text-slate-900">
                <Database className="w-4 h-4 text-emerald-700" />
                <h2 className="text-base font-semibold">Populate Live Firestore Social &amp; Academic Feed</h2>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Seeds Campus Wave &amp; FUTMINNA IEEE purple-ticked pages, campus feed posts with
                images, peer tutorials, FUTMINNA courses (CPT 311, CPT 313), and check-in code 4829.
              </p>
              <button
                type="button"
                disabled={seedingDemo}
                onClick={() => {
                  setSeedingDemo(true);
                  void seedFirestoreDemoData(currentUser)
                    .then((res) =>
                      setNotice(
                        `Seeded ${res.coursesCreated} courses, Campus Wave & FUTMINNA IEEE pages/posts, and check-in code ${res.code} into Firestore.`
                      )
                    )
                    .finally(() => setSeedingDemo(false));
                }}
                className="w-full px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-60"
              >
                {seedingDemo
                  ? 'Seeding Firestore...'
                  : 'Seed Campus Wave, IEEE, Feed & Courses'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
