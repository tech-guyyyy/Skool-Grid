import React, { useState } from 'react';
import { User } from 'firebase/auth';
import { addDoc, collection, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  CheckCircle2,
  GraduationCap,
  KeyRound,
  MailCheck,
  Play,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  db,
  emailPasswordLogIn,
  emailPasswordSignUp,
  resendVerificationEmail,
  resetUserPassword,
} from '../firebase';
import { SchoolSettings, UserRole } from '../types/skoolgrid';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import {
  ACADEMIC_LEVELS,
  clampStr,
  deriveUsernameFromEmail,
  extractEmailDomain,
  FIELD_LIMITS,
  FUTMINNA_SCHOOLS,
  isDomainApproved,
  sanitizeHandleInput,
} from '../utils/validation';
import { GoogleSignInButton } from './GoogleSignInButton';

interface AuthOnboardingViewProps {
  firebaseUser: User | null;
  schoolSettings: SchoolSettings;
  isAdminUser: boolean;
  onGoogleSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onEnterDemo: () => void;
  onProfileCreated: () => void;
}

interface PendingSignupProfile {
  role: UserRole;
  displayName: string;
  username: string;
  school: string;
  department: string;
  currentLevel: string;
  academicId: string;
  parentName: string;
  parentEmail: string;
  parentPhone: string;
}

export const AuthOnboardingView: React.FC<AuthOnboardingViewProps> = ({
  firebaseUser,
  schoolSettings,
  isAdminUser,
  onGoogleSignIn,
  onSignOut,
  onEnterDemo,
  onProfileCreated,
}) => {
  const [authTab, setAuthTab] = useState<'login' | 'signup'>('signup');
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [emblemImgFailed, setEmblemImgFailed] = useState(false);

  // Email/Password Credentials
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Shared Signup & Onboarding Profile Fields
  const [role, setRole] = useState<UserRole>('student');
  const [displayName, setDisplayName] = useState(firebaseUser?.displayName || '');
  const [customUsername, setCustomUsername] = useState('');
  const [school, setSchool] = useState<string>(FUTMINNA_SCHOOLS[0]);
  const [department, setDepartment] = useState('Computer Science');
  const [currentLevel, setCurrentLevel] = useState<string>(ACADEMIC_LEVELS[0]);
  const [academicId, setAcademicId] = useState('');
  const [parentName, setParentName] = useState('');
  const [parentEmail, setParentEmail] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [checkingVerify, setCheckingVerify] = useState(false);
  const [pendingProfile, setPendingProfile] = useState<PendingSignupProfile | null>(null);

  const effectiveSourceEmail = firebaseUser?.email || email;
  const computedUsername =
    sanitizeHandleInput(customUsername) ||
    deriveUsernameFromEmail(effectiveSourceEmail, displayName || firebaseUser?.displayName || undefined);

  const userEmail = firebaseUser?.email || '';
  const emailDomain = extractEmailDomain(userEmail);
  const approvedList = schoolSettings.approvedDomains.includes('futminna.edu.ng')
    ? schoolSettings.approvedDomains
    : ['futminna.edu.ng', ...schoolSettings.approvedDomains];
  const domainAllowed = isAdminUser || isDomainApproved(userEmail, approvedList);

  const firebaseProvidersUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

  const formatAuthError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : 'Authentication failed.';
    if (msg.includes('auth/operation-not-allowed')) {
      return `Email/Password sign-in is not enabled yet in Firebase Console. Enable Email/Password under Authentication → Sign-in method (${firebaseProvidersUrl}).`;
    }
    if (msg.includes('auth/email-already-in-use')) {
      return 'An account with this school email already exists. Switch to Log In.';
    }
    if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
      return 'Invalid school email or password.';
    }
    if (msg.includes('auth/weak-password')) {
      return 'Password must be at least 6 characters.';
    }
    return msg;
  };

  const persistUserProfile = async (targetUser: User, data: PendingSignupProfile) => {
    const targetEmail = targetUser.email || '';
    const domain = extractEmailDomain(targetEmail);
    const profilePath = `users/${targetUser.uid}`;
    const contactPath = `users/${targetUser.uid}/private/contact`;

    try {
      const cleanHandle =
        sanitizeHandleInput(data.username) || deriveUsernameFromEmail(targetEmail, data.displayName);
      await setDoc(doc(db, 'users', targetUser.uid), {
        uid: targetUser.uid,
        displayName: clampStr(data.displayName, FIELD_LIMITS.displayName),
        username: clampStr(cleanHandle, FIELD_LIMITS.username),
        usernameLower: clampStr(cleanHandle.toLowerCase(), FIELD_LIMITS.username),
        emailDomain: clampStr(domain, FIELD_LIMITS.emailDomain),
        role: data.role,
        verified: data.role === 'student',
        verifiedTick: false,
        suspended: false,
        muted: false,
        school: clampStr(data.school, FIELD_LIMITS.school),
        department: clampStr(data.department, FIELD_LIMITS.department),
        ...(data.role === 'student'
          ? { currentLevel: clampStr(data.currentLevel, FIELD_LIMITS.currentLevel) }
          : {}),
        academicId: clampStr(data.academicId, FIELD_LIMITS.academicId),
        bio: '',
        photoUrl: clampStr(targetUser.photoURL || '', 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, profilePath);
    }

    try {
      await setDoc(doc(db, 'users', targetUser.uid, 'private', 'contact'), {
        uid: targetUser.uid,
        email: clampStr(targetEmail, FIELD_LIMITS.email),
        parentName: clampStr(data.parentName, FIELD_LIMITS.displayName),
        parentEmail: clampStr(data.parentEmail, FIELD_LIMITS.email),
        parentPhone: clampStr(data.parentPhone, FIELD_LIMITS.parentPhone),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, contactPath);
    }

    if (data.role === 'student') {
      const historyPath = `users/${targetUser.uid}/levelHistory`;
      try {
        await addDoc(collection(db, 'users', targetUser.uid, 'levelHistory'), {
          uid: targetUser.uid,
          fromLevel: 'Admission',
          toLevel: clampStr(data.currentLevel, FIELD_LIMITS.currentLevel),
          academicTerm: clampStr(schoolSettings.activeTerm, FIELD_LIMITS.activeTerm),
          changedBy: targetUser.uid,
          recordedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, historyPath);
      }
    }
  };

  const handleGoogleClick = async () => {
    setSigningIn(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);

    const cleanEmail = email.trim().toLowerCase();
    const cleanDomain = extractEmailDomain(cleanEmail);
    if (!cleanEmail || !isDomainApproved(cleanEmail, approvedList)) {
      setAuthError(
        `School email required: "${cleanEmail || 'empty'}" does not end with futminna.edu.ng (domain: @${cleanDomain || 'none'}).`
      );
      return;
    }

    const cleanName = clampStr(displayName, FIELD_LIMITS.displayName);
    if (cleanName.length < 2) {
      setAuthError('Please enter your full name (at least 2 characters).');
      return;
    }

    if (!department.trim()) {
      setAuthError('Please enter your department.');
      return;
    }

    setSigningIn(true);
    try {
      const profileDraft: PendingSignupProfile = {
        role,
        displayName: cleanName,
        username: computedUsername,
        school,
        department: clampStr(department, FIELD_LIMITS.department),
        currentLevel,
        academicId: clampStr(academicId, FIELD_LIMITS.academicId),
        parentName: clampStr(parentName, FIELD_LIMITS.displayName),
        parentEmail: clampStr(parentEmail, FIELD_LIMITS.email),
        parentPhone: clampStr(parentPhone, FIELD_LIMITS.parentPhone),
      };
      setPendingProfile(profileDraft);
      try {
        sessionStorage.setItem('skoolgrid_pending_profile', JSON.stringify(profileDraft));
      } catch {
        // Ignore storage restrictions
      }

      const createdUser = await emailPasswordSignUp(cleanEmail, password, cleanName);
      if (createdUser.emailVerified) {
        await persistUserProfile(createdUser, profileDraft);
        onProfileCreated();
      } else {
        setAuthNotice(
          `Verification link sent to ${cleanEmail}. Check your FUTMINNA inbox, then click "I've Verified — Continue".`
        );
      }
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailLogIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);
    setSigningIn(true);
    try {
      await emailPasswordLogIn(email, password);
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleForgotPassword = async () => {
    setAuthError(null);
    setAuthNotice(null);
    if (!email.trim()) {
      setAuthError('Enter your school email address above to receive a password reset link.');
      return;
    }
    try {
      await resetUserPassword(email);
      setAuthNotice(`Password reset email sent to ${email.trim()}.`);
    } catch (err) {
      setAuthError(formatAuthError(err));
    }
  };

  const handleCheckEmailVerification = async () => {
    if (!firebaseUser) return;
    setCheckingVerify(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await firebaseUser.reload();
      await firebaseUser.getIdToken(true);
      if (!firebaseUser.emailVerified) {
        setAuthError(
          'Your email is not verified yet. Open the verification link sent to your school inbox and try again.'
        );
        return;
      }

      let draft = pendingProfile;
      if (!draft) {
        try {
          const saved = sessionStorage.getItem('skoolgrid_pending_profile');
          if (saved) draft = JSON.parse(saved) as PendingSignupProfile;
        } catch {
          draft = null;
        }
      }

      if (draft) {
        await persistUserProfile(firebaseUser, draft);
        try {
          sessionStorage.removeItem('skoolgrid_pending_profile');
        } catch {
          // ignore
        }
        onProfileCreated();
      } else {
        setAuthNotice('Email verified. Complete your academic profile below.');
      }
    } catch (err) {
      setAuthError(formatAuthError(err));
    } finally {
      setCheckingVerify(false);
    }
  };

  const handleCompleteOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!domainAllowed) {
      setAuthError(
        `The email domain @${emailDomain} is not authorized. Please use a valid futminna.edu.ng school email.`
      );
      return;
    }

    const cleanName = clampStr(
      displayName || firebaseUser.displayName || 'User',
      FIELD_LIMITS.displayName
    );
    if (cleanName.length < 2) {
      setAuthError('Please enter your full name (at least 2 characters).');
      return;
    }

    setSaving(true);
    setAuthError(null);
    try {
      await persistUserProfile(firebaseUser, {
        role,
        displayName: cleanName,
        username: computedUsername,
        school,
        department,
        currentLevel,
        academicId,
        parentName,
        parentEmail,
        parentPhone,
      });
      onProfileCreated();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to save account.');
    } finally {
      setSaving(false);
    }
  };

  // Logged in via Email/Password but email not verified yet
  if (firebaseUser && !firebaseUser.emailVerified) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display">
            SKOOL GRID
          </span>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <span className="whitespace-nowrap shrink-0">{schoolSettings.schoolName}</span>
            <span className="text-slate-300" aria-hidden="true">/</span>
            <span className="whitespace-nowrap shrink-0">Email Verification</span>
          </nav>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Switch Account
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8 space-y-5">
            <div className="flex items-center gap-2.5 text-emerald-800">
              <MailCheck className="w-5 h-5" />
              <h1 className="text-xl font-semibold text-slate-900">Verify Your School Email</h1>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              We sent a verification link to <span className="font-semibold text-slate-900">{userEmail}</span>.
              Click the link in your FUTMINNA mailbox to activate your account security credentials, then
              continue below.
            </p>

            {authNotice && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                {authNotice}
              </div>
            )}
            {authError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {authError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => void handleCheckEmailVerification()}
                disabled={checkingVerify}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${checkingVerify ? 'animate-spin' : ''}`} />
                {checkingVerify ? 'Checking...' : "I've Verified — Continue"}
              </button>
              <button
                type="button"
                onClick={() =>
                  void resendVerificationEmail(firebaseUser)
                    .then(() => setAuthNotice(`Verification email resent to ${userEmail}.`))
                    .catch((e) => setAuthError(formatAuthError(e)))
                }
                className="px-4 py-2.5 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Resend Email
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // Logged in & verified (e.g., Google Sign-In), needs academic profile onboarding
  if (firebaseUser) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display">
            SKOOL GRID
          </span>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <span className="whitespace-nowrap shrink-0">{schoolSettings.schoolName}</span>
            <span className="text-slate-300" aria-hidden="true">/</span>
            <span className="whitespace-nowrap shrink-0">{schoolSettings.activeTerm}</span>
          </nav>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            Switch Account
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-2xl w-full bg-white border border-slate-200 rounded-xl p-8 space-y-6">
            <div>
              <p className="text-xs font-medium text-emerald-800 mb-1">
                Account Verification · {userEmail}
              </p>
              <h1 className="text-2xl font-semibold text-slate-900 [text-wrap:balance]">
                Complete Your Institutional Profile
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Select your role, school, department, and academic level to enter SKOOL GRID.
              </p>
            </div>

            <div
              className={`p-4 rounded-lg border text-sm ${
                domainAllowed
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <div className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {domainAllowed
                    ? `Email domain @${emailDomain} verified.`
                    : `Domain @${emailDomain} is not authorized.`}
                </span>
              </div>
              <p className="text-xs mt-1 opacity-85">
                Required school email domain: {approvedList.join(', ')}
              </p>
            </div>

            <form onSubmit={handleCompleteOnboarding} className="space-y-5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Select Academic Role
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setRole('student')}
                    className={`p-4 rounded-lg border text-left transition-colors ${
                      role === 'student'
                        ? 'border-emerald-700 bg-emerald-50/60'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <GraduationCap className="w-4 h-4 text-emerald-700" />
                      Student
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      Instant access to class check-ins, level tracking, channels, and grades.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRole('staff')}
                    className={`p-4 rounded-lg border text-left transition-colors ${
                      role === 'staff'
                        ? 'border-emerald-700 bg-emerald-50/60'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <Users className="w-4 h-4 text-emerald-700" />
                      Staff / Lecturer
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      Requires admin verification before creating classes and grading.
                    </p>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.displayName}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Ibrahim Suleiman"
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Campus @Username (from email)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500">
                      @
                    </span>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.username}
                      value={customUsername}
                      onChange={(e) => setCustomUsername(sanitizeHandleInput(e.target.value))}
                      placeholder={deriveUsernameFromEmail(userEmail, displayName)}
                      className="w-full pl-7 pr-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {role === 'student' ? 'Matriculation Number' : 'Staff ID Number'}
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.academicId}
                    value={academicId}
                    onChange={(e) => setAcademicId(e.target.value)}
                    placeholder={role === 'student' ? '2023/1/88214CS' : 'STF/SICT/019'}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">School / Faculty</label>
                  <select
                    value={school}
                    onChange={(e) => setSchool(e.target.value)}
                    required
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    {FUTMINNA_SCHOOLS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.department}
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Computer Science"
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              {role === 'student' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Current Level (tracks & updates as you progress)
                    </label>
                    <select
                      value={currentLevel}
                      onChange={(e) => setCurrentLevel(e.target.value)}
                      required
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    >
                      {ACADEMIC_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="pt-3 border-t border-slate-200 space-y-3">
                    <p className="text-xs font-semibold text-slate-700">
                      Parent / Guardian Notification Contact (Optional)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        maxLength={FIELD_LIMITS.displayName}
                        value={parentName}
                        onChange={(e) => setParentName(e.target.value)}
                        placeholder="Parent full name"
                        className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                      <input
                        type="email"
                        maxLength={FIELD_LIMITS.email}
                        value={parentEmail}
                        onChange={(e) => setParentEmail(e.target.value)}
                        placeholder="Parent email"
                        className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                      <input
                        type="tel"
                        maxLength={FIELD_LIMITS.parentPhone}
                        value={parentPhone}
                        onChange={(e) => setParentPhone(e.target.value)}
                        placeholder="Parent phone"
                        className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                  </div>
                </>
              )}

              {authError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {authError}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="submit"
                  disabled={saving || !domainAllowed}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-50"
                >
                  {saving
                    ? 'Creating Profile...'
                    : role === 'staff'
                    ? 'Submit Staff Verification Request'
                    : 'Enter Student Workspace'}
                </button>
              </div>
            </form>
          </div>
        </main>
      </div>
    );
  }

  // Unauthenticated Landing + Sign Up / Log In Screen
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 px-6 lg:px-10 py-4 flex items-center justify-between gap-8">
        <a
          href="#top"
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display"
        >
          SKOOL GRID
        </a>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
          <a href="#portals" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Portals
          </a>
          <a href="#checkin" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Check-Ins
          </a>
          <a href="#channels" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Channels
          </a>
          <a href="#workspace" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Workspace
          </a>
        </nav>

        <div className="shrink-0">
          <a
            href="#auth-panel"
            className="inline-block px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0"
          >
            Sign Up / Log In
          </a>
        </div>
      </header>

      <main id="top" className="flex-1 max-w-[1200px] w-full mx-auto px-6 py-10 lg:py-12 space-y-14">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left Column: Editorial Value Prop & Campus Visual */}
          <div className="lg:col-span-6 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                {!emblemImgFailed ? (
                  <img
                    src="/src/assets/images/skoolgrid_emblem_1796382828277.jpg"
                    alt="SKOOL GRID emblem"
                    referrerPolicy="no-referrer"
                    onError={() => setEmblemImgFailed(true)}
                    className="w-10 h-10 rounded-lg object-cover border border-slate-200"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-emerald-800 text-white flex items-center justify-center font-bold text-sm">
                    SG
                  </div>
                )}
                <span className="text-xs font-medium text-slate-600">
                  {schoolSettings.schoolName} · {schoolSettings.activeTerm}
                </span>
              </div>

              <h1 className="text-3xl lg:text-4xl font-bold tracking-tight text-slate-900 leading-[1.12] [text-wrap:balance]">
                Where FUTMINNA academics meet campus life, tutorials, and live communities.
              </h1>

              <p className="text-base text-slate-600 leading-relaxed">
                Sign up with your <span className="font-mono text-sm text-slate-800">@futminna.edu.ng</span>{' '}
                email to get your campus <span className="font-mono text-sm text-slate-800">@username</span>,
                follow verified pages like Campus Wave &amp; FUTMINNA IEEE, host peer tutorials, chat in
                WhatsApp-style channels, and check into live lectures.
              </p>
            </div>

            <div className="flex-1 min-h-[260px] rounded-xl overflow-hidden border border-slate-200 bg-slate-200 relative">
              {!heroImgFailed ? (
                <img
                  src="/src/assets/images/hero_campus_hall_1796382828380.jpg"
                  alt="University lecture hall and collaborative study space"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-emerald-900 via-slate-800 to-slate-900 flex items-center justify-center p-8 text-white">
                  <p className="text-lg font-display font-semibold">SKOOL GRID Campus Hall</p>
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent p-5 text-white">
                <p className="text-sm font-semibold">Social Feed + Academic Portal</p>
                <p className="text-xs text-slate-200 mt-0.5">
                  Campus Feed · WhatsApp DMs &amp; Course Groups · Peer Tutorials · 4-Digit Check-In
                </p>
              </div>
            </div>
          </div>

          {/* Right Column: Sign Up / Log In Card */}
          <div id="auth-panel" className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 lg:p-8 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-xl font-semibold text-slate-900">
                  {authTab === 'signup' ? 'Create Campus Account' : 'Log In to SKOOL GRID'}
                </h2>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('signup');
                      setAuthError(null);
                      setAuthNotice(null);
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      authTab === 'signup'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Sign Up
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('login');
                      setAuthError(null);
                      setAuthNotice(null);
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      authTab === 'login'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Log In
                  </button>
                </div>
              </div>

              {authNotice && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                  {authNotice}
                </div>
              )}

              {authError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 break-words">
                  {authError}
                </div>
              )}

              {authTab === 'login' ? (
                <form onSubmit={handleEmailLogIn} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      School Email
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@futminna.edu.ng"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-slate-700">Password</label>
                      <button
                        type="button"
                        onClick={() => void handleForgotPassword()}
                        className="text-xs font-medium text-emerald-800 hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={signingIn}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-60"
                  >
                    <KeyRound className="w-4 h-4" />
                    {signingIn ? 'Logging In...' : 'Log In with Email & Password'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleEmailSignUp} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Account Role
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setRole('student')}
                        className={`px-3 py-2 rounded-lg border text-left text-xs font-semibold flex items-center gap-2 ${
                          role === 'student'
                            ? 'border-emerald-700 bg-emerald-50/70 text-emerald-950'
                            : 'border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <GraduationCap className="w-4 h-4 text-emerald-700 shrink-0" />
                        Student
                      </button>
                      <button
                        type="button"
                        onClick={() => setRole('staff')}
                        className={`px-3 py-2 rounded-lg border text-left text-xs font-semibold flex items-center gap-2 ${
                          role === 'staff'
                            ? 'border-emerald-700 bg-emerald-50/70 text-emerald-950'
                            : 'border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <Users className="w-4 h-4 text-emerald-700 shrink-0" />
                        Staff / Lecturer
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={FIELD_LIMITS.displayName}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Ibrahim Suleiman"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        School Email (@futminna.edu.ng)
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@st.futminna.edu.ng"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                  </div>

                  {email.includes('@') && (
                    <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-600">Your email-derived handle:</span>
                      <span className="font-mono font-semibold text-emerald-800">
                        @{computedUsername}
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Min 6 characters"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {role === 'student' ? 'Matric Number' : 'Staff ID'}
                      </label>
                      <input
                        type="text"
                        maxLength={FIELD_LIMITS.academicId}
                        value={academicId}
                        onChange={(e) => setAcademicId(e.target.value)}
                        placeholder={role === 'student' ? '2023/1/88214CS' : 'STF/SICT/019'}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        School
                      </label>
                      <select
                        value={school}
                        onChange={(e) => setSchool(e.target.value)}
                        required
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      >
                        {FUTMINNA_SCHOOLS.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Department
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={FIELD_LIMITS.department}
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        placeholder="Computer Science"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                  </div>

                  {role === 'student' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Current Level (tracks & updates across semesters)
                      </label>
                      <select
                        value={currentLevel}
                        onChange={(e) => setCurrentLevel(e.target.value)}
                        required
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      >
                        {ACADEMIC_LEVELS.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={signingIn}
                    className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-60"
                  >
                    {signingIn ? 'Creating Account...' : 'Sign Up with School Email'}
                  </button>
                </form>
              )}
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Or continue with Google</span>
                <span className="font-mono">@{approvedList.join(', @')}</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <GoogleSignInButton
                  onClick={() => void handleGoogleClick()}
                  disabled={signingIn}
                  label={signingIn ? 'Connecting...' : 'Sign in with Google'}
                />
                <button
                  type="button"
                  onClick={onEnterDemo}
                  className="inline-flex items-center gap-2 px-4 py-2.5 h-[44px] text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5 text-emerald-700" />
                  Launch Interactive Demo
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Full-Width 4-Column Feature Grid Below Hero */}
        <section
          id="portals"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 pt-4 border-t border-slate-200"
        >
          <div id="checkin" className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <p className="text-xs font-medium text-emerald-800">01. Campus Feed</p>
            <h2 className="text-base font-semibold text-slate-900">Announcements &amp; Pages</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Follow peers and purple-ticked pages like Campus Wave &amp; FUTMINNA IEEE for campus
              news and opportunities.
            </p>
          </div>

          <div id="channels" className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <p className="text-xs font-medium text-emerald-800">02. WhatsApp Chats</p>
            <h2 className="text-base font-semibold text-slate-900">@Username DMs &amp; Groups</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Look up classmates via email-derived @username handles for 1-on-1 DMs and course
              broadcast groups.
            </p>
          </div>

          <div id="workspace" className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <p className="text-xs font-medium text-emerald-800">03. Live Check-In</p>
            <h2 className="text-base font-semibold text-slate-900">Timed 4-Digit &amp; QR</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Lecturers open 15-minute attendance windows, post grades, and sync Google Meet &amp;
              Calendar.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-800">
              <ShieldCheck className="w-3.5 h-3.5" />
              04. Events &amp; Tutorials
            </div>
            <h2 className="text-base font-semibold text-slate-900">Host &amp; Level Up</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Students host peer study tutorials, organize events, apply for Pages, and track
              progression across levels.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
};
