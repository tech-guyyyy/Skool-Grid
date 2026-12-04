import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Check, Database, Lock, Search, ShieldAlert, UserCheck, UserX, Volume2, VolumeX } from 'lucide-react';
import { db } from '../firebase';
import { seedFirestoreDemoData } from '../services/firestoreDemoSeeder';
import {
  CourseClass,
  SchoolSettings,
  UserProfile,
  WorkspaceActionConfirmation,
} from '../types/skoolgrid';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { clampStr, FIELD_LIMITS } from '../utils/validation';
import { ClassChannelPanel } from './ClassChannelPanel';

type AdminTab = 'approvals' | 'users' | 'channels' | 'settings';

interface AdminPortalProps {
  currentUser: UserProfile;
  schoolSettings: SchoolSettings;
  accessToken: string | null;
  onReconnectToken: () => Promise<string | null>;
  onInspectWorkspaceUrl: (kind: 'docs' | 'slides' | 'forms', url: string) => void;
  onRequestConfirm: (conf: WorkspaceActionConfirmation) => void;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  currentUser,
  schoolSettings,
  accessToken,
  onReconnectToken,
  onInspectWorkspaceUrl,
  onRequestConfirm,
}) => {
  const [tab, setTab] = useState<AdminTab>('approvals');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [classes, setClasses] = useState<CourseClass[]>([]);
  const [searchTerm, setSearchTerm] = useState('');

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
    const unsubUsers = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        setUsers(snap.docs.map((d) => d.data() as UserProfile));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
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

    return () => {
      unsubUsers();
      unsubClasses();
    };
  }, []);

  const pendingStaff = users.filter((u) => u.role === 'staff' && !u.verified);
  const filteredUsers = users.filter((u) => {
    const q = searchTerm.toLowerCase();
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.emailDomain.toLowerCase().includes(q) ||
      (u.department || '').toLowerCase().includes(q)
    );
  });

  const handleVerifyStaff = async (u: UserProfile, verify: boolean) => {
    const path = `users/${u.uid}`;
    try {
      await updateDoc(doc(db, 'users', u.uid), {
        verified: verify,
        updatedAt: serverTimestamp(),
      });
      setNotice(
        verify ? `Verified ${u.displayName} as Lecturer.` : `Revoked staff verification for ${u.displayName}.`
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
      setNotice(`${u.displayName} ${!u.muted ? 'muted' : 'unmuted'} in class channels.`);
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
            {pendingStaff.length} pending staff · {users.length} registered users · {classes.length}{' '}
            active channels
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'approvals', label: `Staff Approvals (${pendingStaff.length})` },
              { id: 'users', label: 'User Moderation' },
              { id: 'channels', label: 'Channel Moderation' },
              { id: 'settings', label: 'Domains & Reset' },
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
              New lecturer accounts remain restricted until verified here.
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
                      @{u.emailDomain} · {u.school || 'FUTMINNA'} · {u.department || 'No department'} · ID:{' '}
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

      {tab === 'users' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900">Campus User Directory</h2>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search name, domain, department..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-6">User</th>
                  <th className="py-3 px-4">Role & Status</th>
                  <th className="py-3 px-4">Domain</th>
                  <th className="py-3 px-6 text-right">Moderation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredUsers.map((u) => (
                  <tr key={u.uid}>
                    <td className="py-3.5 px-6">
                      <p className="font-semibold text-slate-900">{u.displayName}</p>
                      <p className="text-xs text-slate-500">
                        {u.currentLevel ? `${u.currentLevel} · ` : ''}
                        {u.department || 'General'} · {u.school || 'FUTMINNA'}
                        {u.academicId ? ` · ${u.academicId}` : ''}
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
                    <td className="py-3.5 px-6 text-right space-x-2 whitespace-nowrap">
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'channels' && (
        <ClassChannelPanel
          classes={classes}
          currentUser={currentUser}
          isAdmin={true}
          accessToken={accessToken}
          onReconnectToken={onReconnectToken}
          onInspectWorkspaceUrl={onInspectWorkspaceUrl}
          onRequestConfirm={onRequestConfirm}
        />
      )}

      {tab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveSettings}
            className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Approved School Email Domains & Term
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
                <h2 className="text-base font-semibold">Firestore Admin Reset Control</h2>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                The <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">/admins/{'{uid}'}</code>{' '}
                collection is strictly locked from all client SDK writes in{' '}
                <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">firestore.rules</code>.
              </p>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-2">
                <p className="font-semibold flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-amber-700" />
                  Emergency Ownership Reset Procedure
                </p>
                <p>
                  To grant, transfer, or revoke Super-Admin access, open Firebase Console → Firestore
                  Database → <span className="font-mono">admins</span> collection and add or delete
                  the target user UID document, or update Firestore Security Rules directly.
                </p>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <div className="flex items-center gap-2 text-slate-900">
                <Database className="w-4 h-4 text-emerald-700" />
                <h2 className="text-base font-semibold">Populate Live Firestore Demo Feed</h2>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Writes sample FUTMINNA courses (CPT 311, CPT 313), live check-in session (code 4829),
                channel announcements, and an assignment directly into Firestore.
              </p>
              <button
                type="button"
                disabled={seedingDemo}
                onClick={() => {
                  setSeedingDemo(true);
                  void seedFirestoreDemoData(currentUser)
                    .then((res) =>
                      setNotice(
                        `Seeded ${res.coursesCreated} live demo courses and check-in code ${res.code} into Firestore.`
                      )
                    )
                    .finally(() => setSeedingDemo(false));
                }}
                className="w-full px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-60"
              >
                {seedingDemo ? 'Seeding Firestore...' : 'Seed Demo Courses & Feed to Firestore'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
