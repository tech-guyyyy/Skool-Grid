import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ArrowUpRight,
  Bell,
  BookOpen,
  CalendarPlus,
  CheckCircle2,
  Clock,
  ExternalLink,
  GraduationCap,
  KeyRound,
  Video,
} from 'lucide-react';
import { db } from '../firebase';
import { createCalendarEvent } from '../services/workspaceApi';
import {
  AppNotification,
  Assignment,
  AssignmentSubmission,
  ClassMember,
  ClassSession,
  CourseClass,
  GradeRecord,
  LevelProgressionEntry,
  UserPrivateContact,
  UserProfile,
  WorkspaceActionConfirmation,
} from '../types/skoolgrid';
import { hashCheckInCode } from '../utils/crypto';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { ACADEMIC_LEVELS, clampStr, FIELD_LIMITS } from '../utils/validation';
import { ClassChannelPanel } from './ClassChannelPanel';

type StudentTab = 'dashboard' | 'channels' | 'catalog' | 'results' | 'progression';

interface StudentPortalProps {
  currentUser: UserProfile;
  activeTerm: string;
  accessToken: string | null;
  onReconnectToken: () => Promise<string | null>;
  onInspectWorkspaceUrl: (kind: 'docs' | 'slides' | 'forms', url: string) => void;
  onRequestConfirm: (conf: WorkspaceActionConfirmation) => void;
}

export const StudentPortal: React.FC<StudentPortalProps> = ({
  currentUser,
  activeTerm,
  accessToken,
  onReconnectToken,
  onInspectWorkspaceUrl,
  onRequestConfirm,
}) => {
  const [tab, setTab] = useState<StudentTab>('dashboard');
  const [allClasses, setAllClasses] = useState<CourseClass[]>([]);
  const [enrolledClassIds, setEnrolledClassIds] = useState<Set<string>>(new Set());
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [submissions, setSubmissions] = useState<Record<string, AssignmentSubmission>>({});
  const [grades, setGrades] = useState<GradeRecord[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [privateContact, setPrivateContact] = useState<UserPrivateContact | null>(null);
  const [levelHistory, setLevelHistory] = useState<LevelProgressionEntry[]>([]);
  const [selectedNextLevel, setSelectedNextLevel] = useState<string>(
    currentUser.currentLevel || ACADEMIC_LEVELS[0]
  );
  const [updatingLevel, setUpdatingLevel] = useState(false);

  // Check-in inputs keyed by sessionId
  const [codeInputs, setCodeInputs] = useState<Record<string, string>>({});
  const [checkedInSessions, setCheckedInSessions] = useState<Set<string>>(new Set());
  const [checkInMessage, setCheckInMessage] = useState<string | null>(null);
  const [checkInError, setCheckInError] = useState<string | null>(null);

  // Assignment submission drawer state
  const [activeSubmitAssign, setActiveSubmitAssign] = useState<Assignment | null>(null);
  const [submitUrl, setSubmitUrl] = useState('');
  const [submitNotes, setSubmitNotes] = useState('');
  const [submittingAssign, setSubmittingAssign] = useState(false);

  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  // Load private contact for enrollment parent alerts
  useEffect(() => {
    const contactPath = `users/${currentUser.uid}/private/contact`;
    void getDoc(doc(db, 'users', currentUser.uid, 'private', 'contact'))
      .then((snap) => {
        if (snap.exists()) setPrivateContact(snap.data() as UserPrivateContact);
      })
      .catch((err) => handleFirestoreError(err, OperationType.GET, contactPath));
  }, [currentUser.uid]);

  // Listen to active courses
  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'classes'), where('isActive', '==', true)),
      (snap) => {
        setAllClasses(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CourseClass, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'classes')
    );
    return () => unsub();
  }, []);

  // Check membership for each active course
  useEffect(() => {
    if (allClasses.length === 0) {
      setEnrolledClassIds(new Set());
      return;
    }

    const unsubs = allClasses.map((cls) =>
      onSnapshot(
        query(collection(db, 'classes', cls.id, 'members'), where('uid', '==', currentUser.uid)),
        (snap) => {
          setEnrolledClassIds((prev) => {
            const next = new Set(prev);
            if (!snap.empty) next.add(cls.id);
            else next.delete(cls.id);
            return next;
          });
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `classes/${cls.id}/members`)
      )
    );

    return () => unsubs.forEach((u) => u());
  }, [allClasses, currentUser.uid]);

  const enrolledClasses = useMemo(
    () => allClasses.filter((c) => enrolledClassIds.has(c.id)),
    [allClasses, enrolledClassIds]
  );

  // Listen to sessions & attendance for enrolled classes
  useEffect(() => {
    if (enrolledClasses.length === 0) {
      setSessions([]);
      return;
    }

    const unsubs: (() => void)[] = [];
    const sessionBuckets: Record<string, ClassSession[]> = {};

    enrolledClasses.forEach((cls) => {
      const sPath = `classes/${cls.id}/sessions`;
      const unsub = onSnapshot(
        query(collection(db, 'classes', cls.id, 'sessions'), orderBy('date', 'asc')),
        (snap) => {
          sessionBuckets[cls.id] = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ClassSession, 'id'>),
          }));
          setSessions(Object.values(sessionBuckets).flat());
        },
        (err) => handleFirestoreError(err, OperationType.LIST, sPath)
      );
      unsubs.push(unsub);
    });

    return () => unsubs.forEach((u) => u());
  }, [enrolledClasses]);

  // Listen to assignments, submissions, published grades, notifications
  useEffect(() => {
    const unsubA = onSnapshot(
      query(collection(db, 'assignments'), where('isActive', '==', true)),
      (snap) => {
        setAssignments(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Assignment, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'assignments')
    );

    const unsubSub = onSnapshot(
      query(collection(db, 'submissions'), where('studentId', '==', currentUser.uid)),
      (snap) => {
        const map: Record<string, AssignmentSubmission> = {};
        snap.docs.forEach((d) => {
          const item = { id: d.id, ...(d.data() as Omit<AssignmentSubmission, 'id'>) };
          map[item.assignmentId] = item;
        });
        setSubmissions(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'submissions')
    );

    const unsubG = onSnapshot(
      query(
        collection(db, 'grades'),
        where('studentId', '==', currentUser.uid),
        where('published', '==', true)
      ),
      (snap) => {
        setGrades(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GradeRecord, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'grades')
    );

    const unsubN = onSnapshot(
      query(collection(db, 'notifications'), where('recipientId', '==', currentUser.uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AppNotification, 'id'>),
        }));
        list.sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setNotifications(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );

    const historyPath = `users/${currentUser.uid}/levelHistory`;
    const unsubL = onSnapshot(
      query(
        collection(db, 'users', currentUser.uid, 'levelHistory'),
        where('uid', '==', currentUser.uid)
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<LevelProgressionEntry, 'id'>),
        }));
        list.sort((a, b) => (b.recordedAt?.toMillis() || 0) - (a.recordedAt?.toMillis() || 0));
        setLevelHistory(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, historyPath)
    );

    return () => {
      unsubA();
      unsubSub();
      unsubG();
      unsubN();
      unsubL();
    };
  }, [currentUser.uid]);

  // Check if student already checked into open sessions
  useEffect(() => {
    const open = sessions.filter((s) => s.isOpen);
    if (open.length === 0) return;
    open.forEach((s) => {
      void getDoc(
        doc(db, 'classes', s.classId, 'sessions', s.id, 'attendance', currentUser.uid)
      ).then((snap) => {
        if (snap.exists()) {
          setCheckedInSessions((prev) => new Set(prev).add(s.id));
        }
      });
    });
  }, [sessions, currentUser.uid]);

  if (currentUser.suspended) {
    return (
      <div className="max-w-xl mx-auto py-16 px-6">
        <div className="bg-white border border-rose-200 rounded-xl p-8 space-y-3">
          <h2 className="text-lg font-semibold text-rose-800">Student Account Suspended</h2>
          <p className="text-sm text-slate-600">
            Your access to SKOOL GRID class channels and check-ins has been temporarily suspended by
            Administration. Contact your department coordinator for reinstatement.
          </p>
        </div>
      </div>
    );
  }

  const enrolledAssignments = useMemo(() => {
    return assignments
      .filter((a) => enrolledClassIds.has(a.classId))
      .sort((a, b) => new Date(a.dueDateTime).getTime() - new Date(b.dueDateTime).getTime());
  }, [assignments, enrolledClassIds]);

  const openSessions = useMemo(
    () =>
      sessions.filter(
        (s) => s.isOpen && (!s.expiresAt || s.expiresAt.toMillis() > nowMs)
      ),
    [sessions, nowMs]
  );

  const handleEnroll = async (cls: CourseClass) => {
    const memberPath = `classes/${cls.id}/members/${currentUser.uid}`;
    const payload: ClassMember = {
      uid: currentUser.uid,
      classId: cls.id,
      lecturerId: cls.lecturerId,
      displayName: clampStr(currentUser.displayName, FIELD_LIMITS.displayName),
      academicId: clampStr(currentUser.academicId || '', FIELD_LIMITS.academicId),
      studentEmail: clampStr(privateContact?.email || '', FIELD_LIMITS.email),
      parentName: clampStr(privateContact?.parentName || '', FIELD_LIMITS.displayName),
      parentEmail: clampStr(privateContact?.parentEmail || '', FIELD_LIMITS.email),
    };
    try {
      await setDoc(doc(db, 'classes', cls.id, 'members', currentUser.uid), {
        ...payload,
        joinedAt: serverTimestamp(),
      });
      setCheckInMessage(`Enrolled in ${cls.code} — ${cls.title}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, memberPath);
    }
  };

  const handleCheckIn = async (e: React.FormEvent, session: ClassSession) => {
    e.preventDefault();
    setCheckInError(null);
    setCheckInMessage(null);

    let rawInput = (codeInputs[session.id] || '').trim();
    if (rawInput.startsWith('skoolgrid-checkin:')) {
      const parts = rawInput.split(':');
      rawInput = parts[parts.length - 1] || '';
    }

    if (rawInput.length < 4) {
      setCheckInError('Enter the 4-digit check-in code provided by your lecturer.');
      return;
    }

    const submittedHash = await hashCheckInCode(session.id, rawInput);
    if (session.checkInCodeHash && submittedHash !== session.checkInCodeHash) {
      setCheckInError('Incorrect check-in code. Verify the code projected by your lecturer.');
      return;
    }

    const attPath = `classes/${session.classId}/sessions/${session.id}/attendance/${currentUser.uid}`;
    try {
      await setDoc(
        doc(db, 'classes', session.classId, 'sessions', session.id, 'attendance', currentUser.uid),
        {
          uid: currentUser.uid,
          classId: session.classId,
          sessionId: session.id,
          lecturerId: session.lecturerId,
          studentName: clampStr(currentUser.displayName, FIELD_LIMITS.displayName),
          academicId: clampStr(currentUser.academicId || '', FIELD_LIMITS.academicId),
          submittedCodeHash: submittedHash,
          checkedInAt: serverTimestamp(),
        }
      );
      setCheckedInSessions((prev) => new Set(prev).add(session.id));
      setCheckInMessage(`Attendance recorded for ${session.topic}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, attPath);
    }
  };

  const handleSubmitAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSubmitAssign) return;
    const subId = `${activeSubmitAssign.id}_${currentUser.uid}`;
    const subPath = `submissions/${subId}`;
    setSubmittingAssign(true);
    try {
      const existingSub = submissions[activeSubmitAssign.id];
      if (existingSub) {
        await updateDoc(doc(db, 'submissions', subId), {
          responseUrl: clampStr(submitUrl, FIELD_LIMITS.url),
          notes: clampStr(submitNotes, FIELD_LIMITS.notes),
          status: 'submitted',
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'submissions', subId), {
          assignmentId: activeSubmitAssign.id,
          classId: activeSubmitAssign.classId,
          lecturerId: activeSubmitAssign.lecturerId,
          studentId: currentUser.uid,
          studentName: clampStr(currentUser.displayName, FIELD_LIMITS.displayName),
          academicId: clampStr(currentUser.academicId || '', FIELD_LIMITS.academicId),
          responseUrl: clampStr(submitUrl, FIELD_LIMITS.url),
          notes: clampStr(submitNotes, FIELD_LIMITS.notes),
          status: 'submitted',
          submittedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setActiveSubmitAssign(null);
      setSubmitUrl('');
      setSubmitNotes('');
      setCheckInMessage(`Submission recorded for ${activeSubmitAssign.title}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, subPath);
    } finally {
      setSubmittingAssign(false);
    }
  };

  const handleAddLectureToCalendar = (s: ClassSession) => {
    const cls = enrolledClasses.find((c) => c.id === s.classId);
    const startIso = new Date(`${s.date}T${s.startTime}:00`).toISOString();
    const endIso = new Date(`${s.date}T${s.endTime}:00`).toISOString();

    onRequestConfirm({
      title: 'Save Lecture to Google Calendar?',
      description: `Adds ${cls?.code || 'Lecture'} to your personal Google Calendar.`,
      details: [`${s.topic}`, `${s.date} · ${s.startTime}–${s.endTime}`],
      confirmLabel: 'Save Event',
      onConfirm: async () => {
        const token = accessToken || (await onReconnectToken());
        if (!token) throw new Error('Workspace sign-in required.');
        await createCalendarEvent(token, {
          summary: `${cls?.code || 'Class'}: ${s.topic}`,
          description: s.meetLink ? `Google Meet: ${s.meetLink}` : 'SKOOL GRID Lecture',
          location: s.venue || s.meetLink || '',
          startIso,
          endIso,
        });
        setCheckInMessage('Lecture added to your Google Calendar.');
      },
    });
  };

  const handleMarkNotificationRead = async (n: AppNotification) => {
    if (n.read) return;
    const path = `notifications/${n.id}`;
    try {
      await updateDoc(doc(db, 'notifications', n.id), { read: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const formatCountdown = (dateStr: string, timeStr: string) => {
    const target = new Date(`${dateStr}T${timeStr}:00`).getTime();
    const diff = target - nowMs;
    if (Number.isNaN(target)) return '';
    if (diff <= 0 && diff > -2 * 3600 * 1000) return 'In progress';
    if (diff <= 0) return 'Completed';
    const hrs = Math.floor(diff / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    if (hrs > 24) return `In ${Math.floor(hrs / 24)}d`;
    if (hrs > 0) return `In ${hrs}h ${mins}m`;
    return `In ${mins}m`;
  };

  const handleUpdateAcademicLevel = async (targetLevel: string) => {
    const currentLvl = currentUser.currentLevel || ACADEMIC_LEVELS[0];
    if (!targetLevel || targetLevel === currentLvl) return;

    setUpdatingLevel(true);
    setCheckInError(null);
    const userPath = `users/${currentUser.uid}`;
    const historyPath = `users/${currentUser.uid}/levelHistory`;

    try {
      await updateDoc(doc(db, 'users', currentUser.uid), {
        currentLevel: clampStr(targetLevel, FIELD_LIMITS.currentLevel),
        updatedAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'users', currentUser.uid, 'levelHistory'), {
        uid: currentUser.uid,
        fromLevel: clampStr(currentLvl, FIELD_LIMITS.currentLevel),
        toLevel: clampStr(targetLevel, FIELD_LIMITS.currentLevel),
        academicTerm: clampStr(activeTerm, FIELD_LIMITS.activeTerm),
        changedBy: currentUser.uid,
        recordedAt: serverTimestamp(),
      });
      setSelectedNextLevel(targetLevel);
      setCheckInMessage(`Academic level updated from ${currentLvl} to ${targetLevel}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${userPath} / ${historyPath}`);
    } finally {
      setUpdatingLevel(false);
    }
  };

  const currentLevelIdx = ACADEMIC_LEVELS.indexOf(
    (currentUser.currentLevel || '100 Level') as (typeof ACADEMIC_LEVELS)[number]
  );
  const nextSuggestedLevel =
    currentLevelIdx >= 0 && currentLevelIdx < ACADEMIC_LEVELS.length - 1
      ? ACADEMIC_LEVELS[currentLevelIdx + 1]
      : null;

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Student Workspace</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {currentUser.displayName} · {currentUser.currentLevel || '100 Level'} ·{' '}
            {currentUser.department || 'Department'} · {currentUser.school || 'FUTMINNA'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'dashboard', label: 'Schedule & Check-In' },
              { id: 'channels', label: 'Class Channels' },
              { id: 'catalog', label: 'Course Catalog' },
              {
                id: 'results',
                label: unreadCount > 0 ? `Results & Alerts (${unreadCount})` : 'Results & Alerts',
              },
              { id: 'progression', label: 'Level Tracker' },
            ] as { id: StudentTab; label: string }[]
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

      {checkInMessage && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-center justify-between">
          <span>{checkInMessage}</span>
          <button
            type="button"
            onClick={() => setCheckInMessage(null)}
            className="font-semibold text-emerald-800 ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {checkInError && (
        <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {checkInError}
        </div>
      )}

      {tab === 'dashboard' && (
        <div className="space-y-6">
          {/* Active One-Tap Check-In Cards */}
          {openSessions.length > 0 && (
            <div className="bg-slate-900 text-white rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2 text-emerald-300 text-xs font-semibold">
                <KeyRound className="w-4 h-4" />
                LIVE CLASS CHECK-IN OPEN
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {openSessions.map((s) => {
                  const cls = enrolledClasses.find((c) => c.id === s.classId);
                  const alreadyIn = checkedInSessions.has(s.id);
                  return (
                    <div
                      key={s.id}
                      className="bg-slate-800/80 border border-slate-700 rounded-lg p-4 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-semibold">
                          {cls?.code} — {s.topic}
                        </p>
                        <p className="text-xs text-slate-300 mt-0.5 tabular-nums">
                          {s.venue || 'Online'} · Ends {s.endTime}
                        </p>
                      </div>

                      {alreadyIn ? (
                        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                          <CheckCircle2 className="w-4 h-4" />
                          Checked Into Class
                        </div>
                      ) : (
                        <form onSubmit={(e) => void handleCheckIn(e, s)} className="flex gap-2">
                          <input
                            type="text"
                            value={codeInputs[s.id] || ''}
                            onChange={(e) =>
                              setCodeInputs((prev) => ({ ...prev, [s.id]: e.target.value }))
                            }
                            placeholder="4-digit code or QR value"
                            className="flex-1 px-3 py-2 text-sm bg-slate-950 border border-slate-600 rounded-lg text-white placeholder:text-slate-400 font-mono"
                          />
                          <button
                            type="submit"
                            className="px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg whitespace-nowrap"
                          >
                            Check Into Class
                          </button>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Smart Timetable */}
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">Upcoming Lectures</h2>
                <span className="text-xs text-slate-500 tabular-nums">{sessions.length} sessions</span>
              </div>
              {sessions.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <Clock className="w-6 h-6 text-slate-400 mx-auto" />
                  <p className="text-sm text-slate-500">
                    {enrolledClasses.length === 0
                      ? 'Enroll in courses in the Course Catalog to populate your timetable.'
                      : 'No upcoming lecture sessions scheduled yet.'}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {sessions.map((s) => {
                    const cls = enrolledClasses.find((c) => c.id === s.classId);
                    return (
                      <div key={s.id} className="p-4 flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {cls?.code} — {s.topic}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            {s.date} · {s.startTime}–{s.endTime} · {formatCountdown(s.date, s.startTime)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {s.meetLink && (
                            <a
                              href={s.meetLink}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 rounded-md hover:bg-emerald-100"
                            >
                              <Video className="w-3.5 h-3.5" />
                              Meet
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => handleAddLectureToCalendar(s)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-md"
                            title="Add to Google Calendar"
                          >
                            <CalendarPlus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Assignment Tracker */}
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">Assignment Tracker</h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {enrolledAssignments.length} active
                </span>
              </div>
              {enrolledAssignments.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  No assignments posted for your enrolled courses yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {enrolledAssignments.map((a) => {
                    const sub = submissions[a.id];
                    return (
                      <div key={a.id} className="p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900">
                              {a.classCode} · {a.title}
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                              Due {new Date(a.dueDateTime).toLocaleString()} · Max {a.maxScore} pts
                            </p>
                            {a.description && (
                              <p className="text-xs text-slate-600 mt-1">{a.description}</p>
                            )}
                          </div>
                          <span className="text-xs font-medium shrink-0">
                            {sub?.status === 'graded' ? (
                              <span className="text-emerald-700">Graded</span>
                            ) : sub ? (
                              <span className="text-slate-700">Submitted</span>
                            ) : (
                              <span className="text-amber-700">Pending</span>
                            )}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {a.docUrl && (
                            <button
                              type="button"
                              onClick={() => onInspectWorkspaceUrl('docs', a.docUrl!)}
                              className="px-2.5 py-1 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-50"
                            >
                              Preview Doc Brief
                            </button>
                          )}
                          {a.formUrl && (
                            <button
                              type="button"
                              onClick={() => onInspectWorkspaceUrl('forms', a.formUrl!)}
                              className="px-2.5 py-1 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-50"
                            >
                              Preview Form Quiz
                            </button>
                          )}
                          {a.formUrl && (
                            <a
                              href={a.formUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 underline"
                            >
                              Open Form <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          {sub?.status !== 'graded' && (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveSubmitAssign(a);
                                setSubmitUrl(sub?.responseUrl || '');
                                setSubmitNotes(sub?.notes || '');
                              }}
                              className="ml-auto px-3 py-1 text-xs font-semibold bg-emerald-700 text-white rounded-md hover:bg-emerald-800"
                            >
                              {sub ? 'Update Submission' : 'Submit Work'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {activeSubmitAssign && (
            <form
              onSubmit={handleSubmitAssignment}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900">
                  Submit: {activeSubmitAssign.classCode} — {activeSubmitAssign.title}
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveSubmitAssign(null)}
                  className="text-xs text-slate-500 hover:text-slate-800"
                >
                  Cancel
                </button>
              </div>
              <input
                type="url"
                maxLength={FIELD_LIMITS.url}
                value={submitUrl}
                onChange={(e) => setSubmitUrl(e.target.value)}
                placeholder="Google Doc / Drive submission link"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <textarea
                rows={3}
                maxLength={FIELD_LIMITS.notes}
                value={submitNotes}
                onChange={(e) => setSubmitNotes(e.target.value)}
                placeholder="Submission summary or notes for lecturer"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                disabled={submittingAssign}
                className="px-5 py-2 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
              >
                {submittingAssign ? 'Submitting...' : 'Confirm Submission'}
              </button>
            </form>
          )}
        </div>
      )}

      {tab === 'channels' && (
        <ClassChannelPanel
          classes={enrolledClasses}
          currentUser={currentUser}
          isAdmin={false}
          accessToken={accessToken}
          onReconnectToken={onReconnectToken}
          onInspectWorkspaceUrl={onInspectWorkspaceUrl}
          onRequestConfirm={onRequestConfirm}
        />
      )}

      {tab === 'catalog' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {allClasses.length === 0 ? (
            <div className="col-span-full bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
              No active courses have been published by lecturers yet.
            </div>
          ) : (
            allClasses.map((cls) => {
              const enrolled = enrolledClassIds.has(cls.id);
              return (
                <div
                  key={cls.id}
                  className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-4"
                >
                  <div>
                    <p className="text-xs font-semibold text-emerald-800">
                      {cls.code} · {cls.department || 'General'}
                    </p>
                    <h3 className="text-base font-semibold text-slate-900 mt-1">{cls.title}</h3>
                    <p className="text-xs text-slate-500 mt-2">Lecturer: {cls.lecturerName}</p>
                    {cls.scheduleSummary && (
                      <p className="text-xs text-slate-500 mt-1">{cls.scheduleSummary}</p>
                    )}
                  </div>

                  {enrolled ? (
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="w-4 h-4" />
                      Enrolled
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleEnroll(cls)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      Enroll in Course
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'results' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">Published Results</h2>
            </div>
            {grades.length === 0 ? (
              <p className="p-10 text-sm text-slate-500 text-center">
                No published scores yet.
              </p>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-6">Course & Assessment</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-6 text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {grades.map((g) => (
                    <tr key={g.id}>
                      <td className="py-3.5 px-6">
                        <p className="font-semibold text-slate-900">
                          {g.classCode} — {g.title}
                        </p>
                        {g.feedback && <p className="text-xs text-slate-500 mt-0.5">{g.feedback}</p>}
                      </td>
                      <td className="py-3.5 px-4 text-xs uppercase text-slate-500">
                        {g.assessmentType}
                      </td>
                      <td className="py-3.5 px-6 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {g.score}/{g.maxScore}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Academic Alerts</h2>
              <Bell className="w-4 h-4 text-slate-400" />
            </div>
            {notifications.length === 0 ? (
              <p className="p-10 text-sm text-slate-500 text-center">No notifications yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
                {notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => void handleMarkNotificationRead(n)}
                    className={`w-full text-left p-4 transition-colors ${
                      n.read ? 'bg-white' : 'bg-emerald-50/50 hover:bg-emerald-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                      {!n.read && (
                        <span className="text-[11px] font-semibold text-emerald-700">New</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{n.body}</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'progression' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center gap-2.5 text-emerald-800">
              <GraduationCap className="w-5 h-5" />
              <h2 className="text-base font-semibold text-slate-900">
                Academic Level Progression
              </h2>
            </div>

            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <p className="text-xs text-slate-500">Current Standing</p>
              <p className="text-2xl font-bold text-slate-900 font-display">
                {currentUser.currentLevel || '100 Level'}
              </p>
              <p className="text-xs text-slate-600">
                {currentUser.school || 'FUTMINNA'} · {currentUser.department || 'Department'}
              </p>
              {currentUser.academicId && (
                <p className="text-xs font-mono text-slate-500">ID: {currentUser.academicId}</p>
              )}
            </div>

            {nextSuggestedLevel && (
              <button
                type="button"
                disabled={updatingLevel}
                onClick={() => void handleUpdateAcademicLevel(nextSuggestedLevel)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-60"
              >
                <ArrowUpRight className="w-4 h-4" />
                {updatingLevel
                  ? 'Updating Level...'
                  : `Advance to ${nextSuggestedLevel}`}
              </button>
            )}

            <div className="pt-3 border-t border-slate-200 space-y-2.5">
              <label className="block text-xs font-medium text-slate-700">
                Or Set Specific Academic Level
              </label>
              <div className="flex gap-2">
                <select
                  value={selectedNextLevel}
                  onChange={(e) => setSelectedNextLevel(e.target.value)}
                  className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {ACADEMIC_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={
                    updatingLevel ||
                    selectedNextLevel === (currentUser.currentLevel || ACADEMIC_LEVELS[0])
                  }
                  onClick={() => void handleUpdateAcademicLevel(selectedNextLevel)}
                  className="px-4 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                >
                  Update
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Level Progression History</h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {levelHistory.length} recorded milestones
              </span>
            </div>

            {levelHistory.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Level changes across academic sessions will appear here as you progress.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {levelHistory.map((entry) => (
                  <div key={entry.id} className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {entry.fromLevel} → {entry.toLevel}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">{entry.academicTerm}</p>
                    </div>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {entry.recordedAt?.toDate
                        ? entry.recordedAt.toDate().toLocaleDateString()
                        : 'Recorded'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
