import { useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { AdminPortal } from './components/AdminPortal';
import { AuthOnboardingView } from './components/AuthOnboardingView';
import { DemoWorkspace } from './components/DemoWorkspace';
import { StaffPortal } from './components/StaffPortal';
import { StudentPortal } from './components/StudentPortal';
import { WorkspaceConfirmModal } from './components/WorkspaceConfirmModal';
import { WorkspaceInspectorModal } from './components/WorkspaceInspectorModal';
import {
  db,
  googleSignIn,
  logoutUser,
  refreshWorkspaceAccessToken,
  subscribeAuthState,
} from './firebase';
import {
  SchoolSettings,
  UserProfile,
  WorkspaceActionConfirmation,
} from './types/skoolgrid';
import { handleFirestoreError, OperationType } from './utils/firestoreError';

const DEFAULT_SETTINGS: SchoolSettings = {
  schoolName: 'Federal University of Technology, Minna (FUTMINNA)',
  activeTerm: 'First Semester 2026/2027',
  approvedDomains: ['futminna.edu.ng'],
  updatedBy: 'system',
};

const BOOTSTRAPPED_ADMIN_EMAIL = 'danielenyia354@gmail.com';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  const [isAdminUser, setIsAdminUser] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettings>(DEFAULT_SETTINGS);
  const [demoMode, setDemoMode] = useState(false);

  // Admin portal view toggle (admins can inspect Staff or Student portals too)
  const [adminViewMode, setAdminViewMode] = useState<'admin' | 'staff' | 'student'>('admin');

  // Workspace modals
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<
    'calendar' | 'gmail' | 'docs' | 'slides' | 'forms' | 'chat'
  >('calendar');
  const [inspectorUrl, setInspectorUrl] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState<WorkspaceActionConfirmation | null>(null);

  useEffect(() => {
    const unsub = subscribeAuthState((user, token) => {
      setFirebaseUser(user);
      setAccessToken(token);
      setAuthReady(true);
      if (!user) {
        setUserProfile(null);
        setIsAdminUser(false);
      }
    });
    return () => unsub();
  }, []);

  // Load admin status, school settings, and user profile once authenticated
  useEffect(() => {
    if (!firebaseUser) return;

    let cancelled = false;
    setProfileLoading(true);

    const checkAdminAndSettings = async () => {
      let adminFlag =
        firebaseUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL &&
        firebaseUser.emailVerified;

      if (!adminFlag) {
        try {
          const adminDoc = await getDoc(doc(db, 'admins', firebaseUser.uid));
          if (adminDoc.exists()) adminFlag = true;
        } catch {
          adminFlag = false;
        }
      }

      if (!cancelled) {
        setIsAdminUser(adminFlag);
      }

      try {
        const settingsSnap = await getDoc(doc(db, 'settings', 'school'));
        if (settingsSnap.exists()) {
          if (!cancelled) setSchoolSettings(settingsSnap.data() as SchoolSettings);
        } else if (adminFlag) {
          await setDoc(doc(db, 'settings', 'school'), {
            ...DEFAULT_SETTINGS,
            updatedAt: serverTimestamp(),
            updatedBy: firebaseUser.uid,
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, 'settings/school');
      }
    };

    void checkAdminAndSettings();

    const settingsUnsub = onSnapshot(
      doc(db, 'settings', 'school'),
      (snap) => {
        if (snap.exists()) {
          setSchoolSettings(snap.data() as SchoolSettings);
        }
      },
      () => {
        // Ignore if not yet initialized
      }
    );

    const profileUnsub = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          setUserProfile(snap.data() as UserProfile);
        } else {
          setUserProfile(null);
        }
        setProfileLoading(false);
      },
      (err) => {
        setProfileLoading(false);
        handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`);
      }
    );

    return () => {
      cancelled = true;
      settingsUnsub();
      profileUnsub();
    };
  }, [firebaseUser]);

  const handleGoogleSignIn = useCallback(async () => {
    const res = await googleSignIn();
    setFirebaseUser(res.user);
    setAccessToken(res.accessToken);
  }, []);

  const handleReconnectToken = useCallback(async (): Promise<string | null> => {
    const token = await refreshWorkspaceAccessToken();
    setAccessToken(token);
    return token;
  }, []);

  const handleSignOut = useCallback(async () => {
    await logoutUser();
    setAccessToken(null);
    setUserProfile(null);
    setIsAdminUser(false);
  }, []);

  const handleInspectWorkspaceUrl = useCallback(
    (kind: 'docs' | 'slides' | 'forms', url: string) => {
      setInspectorTab(kind);
      setInspectorUrl(url);
      setInspectorOpen(true);
    },
    []
  );

  if (demoMode) {
    return <DemoWorkspace onExitDemo={() => setDemoMode(false)} />;
  }

  if (!authReady || (firebaseUser && profileLoading)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-2">
          <p className="text-base font-bold font-display text-slate-900">SKOOL GRID</p>
          <p className="text-xs text-slate-500">Loading academic workspace...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !userProfile) {
    return (
      <AuthOnboardingView
        firebaseUser={firebaseUser}
        schoolSettings={schoolSettings}
        isAdminUser={isAdminUser}
        onGoogleSignIn={handleGoogleSignIn}
        onSignOut={handleSignOut}
        onEnterDemo={() => setDemoMode(true)}
        onProfileCreated={() => {
          // Live listener on users/{uid} automatically transitions the view
        }}
      />
    );
  }

  const activePortal = isAdminUser ? adminViewMode : userProfile.role;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 px-6 lg:px-10 py-3.5 flex items-center justify-between gap-8 sticky top-0 z-30">
        <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display">
          SKOOL GRID
        </span>

        <nav className="flex items-center gap-6 text-sm font-medium text-slate-600 overflow-x-auto">
          {isAdminUser ? (
            <>
              <button
                type="button"
                onClick={() => setAdminViewMode('admin')}
                className={`whitespace-nowrap shrink-0 transition-colors ${
                  adminViewMode === 'admin'
                    ? 'text-emerald-800 font-semibold underline underline-offset-4'
                    : 'hover:text-slate-900'
                }`}
              >
                Admin Portal
              </button>
              <button
                type="button"
                onClick={() => setAdminViewMode('staff')}
                className={`whitespace-nowrap shrink-0 transition-colors ${
                  adminViewMode === 'staff'
                    ? 'text-emerald-800 font-semibold underline underline-offset-4'
                    : 'hover:text-slate-900'
                }`}
              >
                Staff Portal
              </button>
              <button
                type="button"
                onClick={() => setAdminViewMode('student')}
                className={`whitespace-nowrap shrink-0 transition-colors ${
                  adminViewMode === 'student'
                    ? 'text-emerald-800 font-semibold underline underline-offset-4'
                    : 'hover:text-slate-900'
                }`}
              >
                Student Portal
              </button>
            </>
          ) : (
            <span className="text-slate-900 font-semibold whitespace-nowrap shrink-0">
              {userProfile.role === 'staff' ? 'Staff Portal' : 'Student Portal'}
            </span>
          )}

          <button
            type="button"
            onClick={() => {
              setInspectorTab('calendar');
              setInspectorUrl('');
              setInspectorOpen(true);
            }}
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Workspace Hub
          </button>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            Sign Out
          </button>
        </div>
      </header>

      <main className="flex-1">
        {activePortal === 'admin' && isAdminUser && (
          <AdminPortal
            currentUser={userProfile}
            schoolSettings={schoolSettings}
            accessToken={accessToken}
            onReconnectToken={handleReconnectToken}
            onInspectWorkspaceUrl={handleInspectWorkspaceUrl}
            onRequestConfirm={setPendingConfirm}
          />
        )}

        {activePortal === 'staff' && (
          <StaffPortal
            currentUser={userProfile}
            isAdmin={isAdminUser}
            accessToken={accessToken}
            onReconnectToken={handleReconnectToken}
            onInspectWorkspaceUrl={handleInspectWorkspaceUrl}
            onRequestConfirm={setPendingConfirm}
          />
        )}

        {activePortal === 'student' && (
          <StudentPortal
            currentUser={userProfile}
            activeTerm={schoolSettings.activeTerm}
            accessToken={accessToken}
            onReconnectToken={handleReconnectToken}
            onInspectWorkspaceUrl={handleInspectWorkspaceUrl}
            onRequestConfirm={setPendingConfirm}
          />
        )}
      </main>

      <WorkspaceInspectorModal
        open={inspectorOpen}
        initialTab={inspectorTab}
        initialUrl={inspectorUrl}
        accessToken={accessToken}
        onReconnect={handleReconnectToken}
        onClose={() => setInspectorOpen(false)}
      />

      <WorkspaceConfirmModal
        confirmation={pendingConfirm}
        onCancel={() => setPendingConfirm(null)}
      />
    </div>
  );
}
