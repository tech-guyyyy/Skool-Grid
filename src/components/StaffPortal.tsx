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
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  CalendarPlus,
  CheckCircle2,
  Clock,
  KeyRound,
  Mail,
  Plus,
  QrCode,
  ShieldCheck,
  Video,
  XCircle,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { db } from '../firebase';
import {
  createCalendarEvent,
  createMeetSpace,
  sendGmailMessage,
} from '../services/workspaceApi';
import {
  Assignment,
  AssignmentSubmission,
  ClassMember,
  ClassSession,
  CourseClass,
  GradeRecord,
  SessionAttendance,
  UserProfile,
  WorkspaceActionConfirmation,
} from '../types/skoolgrid';
import { generateFourDigitCode, hashCheckInCode } from '../utils/crypto';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { clampStr, FIELD_LIMITS } from '../utils/validation';
import { ClassChannelPanel } from './ClassChannelPanel';

type StaffTab = 'schedule' | 'checkin' | 'channels' | 'grading';

interface StaffPortalProps {
  currentUser: UserProfile;
  isAdmin: boolean;
  accessToken: string | null;
  onReconnectToken: () => Promise<string | null>;
  onInspectWorkspaceUrl: (kind: 'docs' | 'slides' | 'forms', url: string) => void;
  onRequestConfirm: (conf: WorkspaceActionConfirmation) => void;
}

export const StaffPortal: React.FC<StaffPortalProps> = ({
  currentUser,
  isAdmin,
  accessToken,
  onReconnectToken,
  onInspectWorkspaceUrl,
  onRequestConfirm,
}) => {
  const [tab, setTab] = useState<StaffTab>('schedule');
  const [classes, setClasses] = useState<CourseClass[]>([]);
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>([]);
  const [grades, setGrades] = useState<GradeRecord[]>([]);
  const [membersByClass, setMembersByClass] = useState<Record<string, ClassMember[]>>({});

  // Course creation state
  const [courseCode, setCourseCode] = useState('');
  const [courseTitle, setCourseTitle] = useState('');
  const [courseVenue, setCourseVenue] = useState('');
  const [courseSchedule, setCourseSchedule] = useState('');
  const [courseMeetLink, setCourseMeetLink] = useState('');
  const [courseChatSpace, setCourseChatSpace] = useState('');
  const [creatingCourse, setCreatingCourse] = useState(false);

  // Lecture session state
  const [sessClassId, setSessClassId] = useState('');
  const [sessTopic, setSessTopic] = useState('');
  const [sessDate, setSessDate] = useState(new Date().toISOString().slice(0, 10));
  const [sessStart, setSessStart] = useState('10:00');
  const [sessEnd, setSessEnd] = useState('12:00');
  const [sessVenue, setSessVenue] = useState('');
  const [sessMeetLink, setSessMeetLink] = useState('');
  const [creatingSession, setCreatingSession] = useState(false);

  // Assignment creation state
  const [assignClassId, setAssignClassId] = useState('');
  const [assignTitle, setAssignTitle] = useState('');
  const [assignDesc, setAssignDesc] = useState('');
  const [assignDue, setAssignDue] = useState('');
  const [assignMaxScore, setAssignMaxScore] = useState(100);
  const [assignDocUrl, setAssignDocUrl] = useState('');
  const [assignFormUrl, setAssignFormUrl] = useState('');
  const [creatingAssign, setCreatingAssign] = useState(false);

  // Live check-in state
  const [activeSessionKey, setActiveSessionKey] = useState<string>('');
  const [secretCode, setSecretCode] = useState<string | null>(null);
  const [attendanceList, setAttendanceList] = useState<SessionAttendance[]>([]);
  const [nowMs, setNowMs] = useState(Date.now());

  // Grading state
  const [gradeClassId, setGradeClassId] = useState('');
  const [gradeStudentId, setGradeStudentId] = useState('');
  const [gradeTitle, setGradeTitle] = useState('');
  const [gradeType, setGradeType] = useState<'assignment' | 'ca' | 'exam'>('ca');
  const [gradeScore, setGradeScore] = useState(0);
  const [gradeMax, setGradeMax] = useState(100);
  const [gradeFeedback, setGradeFeedback] = useState('');
  const [gradePublished, setGradePublished] = useState(true);
  const [savingGrade, setSavingGrade] = useState(false);

  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Fetch lecturer's classes
  useEffect(() => {
    if (!currentUser.verified && !isAdmin) return;
    const q = query(collection(db, 'classes'), where('lecturerId', '==', currentUser.uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CourseClass, 'id'>),
        }));
        setClasses(list);
        if (list.length > 0) {
          setSessClassId((prev) => prev || list[0].id);
          setAssignClassId((prev) => prev || list[0].id);
          setGradeClassId((prev) => prev || list[0].id);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'classes')
    );
    return () => unsub();
  }, [currentUser.uid, currentUser.verified, isAdmin]);

  // Listen to sessions and members for each owned class
  useEffect(() => {
    if (classes.length === 0) {
      setSessions([]);
      setMembersByClass({});
      return;
    }

    const unsubs: (() => void)[] = [];
    const sessionBuckets: Record<string, ClassSession[]> = {};

    classes.forEach((cls) => {
      const sPath = `classes/${cls.id}/sessions`;
      const unsubS = onSnapshot(
        query(collection(db, 'classes', cls.id, 'sessions'), orderBy('date', 'asc')),
        (snap) => {
          sessionBuckets[cls.id] = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ClassSession, 'id'>),
          }));
          const merged = Object.values(sessionBuckets).flat();
          setSessions(merged);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, sPath)
      );
      unsubs.push(unsubS);

      const mPath = `classes/${cls.id}/members`;
      const unsubM = onSnapshot(
        query(collection(db, 'classes', cls.id, 'members'), where('lecturerId', '==', currentUser.uid)),
        (snap) => {
          const members = snap.docs.map((d) => d.data() as ClassMember);
          setMembersByClass((prev) => ({ ...prev, [cls.id]: members }));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, mPath)
      );
      unsubs.push(unsubM);
    });

    return () => unsubs.forEach((u) => u());
  }, [classes, currentUser.uid]);

  // Listen to assignments, submissions, grades created by this lecturer
  useEffect(() => {
    if (!currentUser.verified && !isAdmin) return;

    const unsubA = onSnapshot(
      query(collection(db, 'assignments'), where('lecturerId', '==', currentUser.uid)),
      (snap) => {
        setAssignments(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Assignment, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'assignments')
    );

    const unsubSub = onSnapshot(
      query(collection(db, 'submissions'), where('lecturerId', '==', currentUser.uid)),
      (snap) => {
        setSubmissions(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AssignmentSubmission, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'submissions')
    );

    const unsubG = onSnapshot(
      query(collection(db, 'grades'), where('lecturerId', '==', currentUser.uid)),
      (snap) => {
        setGrades(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GradeRecord, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'grades')
    );

    return () => {
      unsubA();
      unsubSub();
      unsubG();
    };
  }, [currentUser.uid, currentUser.verified, isAdmin]);

  // Selected session for live check-in
  const selectedSession = useMemo(() => {
    if (!activeSessionKey) return sessions.find((s) => s.isOpen) || sessions[0] || null;
    const [cid, sid] = activeSessionKey.split('::');
    return sessions.find((s) => s.classId === cid && s.id === sid) || null;
  }, [activeSessionKey, sessions]);

  // Listen to attendance & secret code for selected session
  useEffect(() => {
    if (!selectedSession) {
      setAttendanceList([]);
      setSecretCode(null);
      return;
    }

    const attPath = `classes/${selectedSession.classId}/sessions/${selectedSession.id}/attendance`;
    const unsubAtt = onSnapshot(
      query(
        collection(
          db,
          'classes',
          selectedSession.classId,
          'sessions',
          selectedSession.id,
          'attendance'
        ),
        where('lecturerId', '==', currentUser.uid)
      ),
      (snap) => {
        setAttendanceList(snap.docs.map((d) => d.data() as SessionAttendance));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, attPath)
    );

    const loadSecret = async () => {
      const secretPath = `classes/${selectedSession.classId}/sessions/${selectedSession.id}/secret/code`;
      try {
        const snap = await getDoc(
          doc(
            db,
            'classes',
            selectedSession.classId,
            'sessions',
            selectedSession.id,
            'secret',
            'code'
          )
        );
        if (snap.exists()) {
          setSecretCode((snap.data() as { checkInCode: string }).checkInCode);
        } else {
          setSecretCode(null);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, secretPath);
      }
    };

    void loadSecret();
    return () => unsubAtt();
  }, [selectedSession?.id, selectedSession?.classId, selectedSession?.isOpen, currentUser.uid]);

  if (!currentUser.verified && !isAdmin) {
    return (
      <div className="max-w-2xl mx-auto py-12 px-6">
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4">
          <div className="flex items-center gap-2.5 text-amber-700">
            <Clock className="w-5 h-5" />
            <h2 className="text-lg font-semibold text-slate-900">
              Staff Account Pending Admin Verification
            </h2>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Your lecturer account ({currentUser.displayName}) has been registered with status{' '}
            <span className="font-mono text-slate-900">pending</span>. To prevent unauthorized
            lecturer access, an institutional administrator must verify your profile before you can
            schedule classes, open attendance check-ins, or publish grades.
          </p>
          <p className="text-xs text-slate-500">
            Department: {currentUser.department || 'Unassigned'} · ID:{' '}
            {currentUser.academicId || 'N/A'}
          </p>
        </div>
      </div>
    );
  }

  const handleGenerateMeetForCourse = () => {
    onRequestConfirm({
      title: 'Create Google Meet Lecture Room?',
      description: 'This will provision a new Google Meet conference space for your course.',
      details: [`Course: ${courseCode || 'New Course'}`],
      confirmLabel: 'Create Meet Link',
      onConfirm: async () => {
        const token = accessToken || (await onReconnectToken());
        if (!token) throw new Error('Google Workspace token required.');
        const space = await createMeetSpace(token);
        setCourseMeetLink(space.meetingUri);
        setSessMeetLink(space.meetingUri);
        setStatusNotice(`Google Meet created: ${space.meetingUri}`);
      },
    });
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseCode.trim() || !courseTitle.trim()) return;
    setCreatingCourse(true);
    try {
      await addDoc(collection(db, 'classes'), {
        code: clampStr(courseCode.toUpperCase(), FIELD_LIMITS.courseCode),
        title: clampStr(courseTitle, FIELD_LIMITS.courseTitle),
        department: clampStr(currentUser.department || '', FIELD_LIMITS.department),
        semester: '2026/2027 Session',
        lecturerId: currentUser.uid,
        lecturerName: clampStr(currentUser.displayName, FIELD_LIMITS.displayName),
        venue: clampStr(courseVenue, FIELD_LIMITS.venue),
        meetLink: clampStr(courseMeetLink, FIELD_LIMITS.url),
        chatSpaceName: clampStr(courseChatSpace, 200),
        broadcastOnly: false,
        isActive: true,
        scheduleSummary: clampStr(courseSchedule, 200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCourseCode('');
      setCourseTitle('');
      setCourseVenue('');
      setCourseSchedule('');
      setCourseMeetLink('');
      setCourseChatSpace('');
      setStatusNotice('Course created and channel launched.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'classes');
    } finally {
      setCreatingCourse(false);
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessClassId || !sessTopic.trim()) return;
    setCreatingSession(true);
    const sPath = `classes/${sessClassId}/sessions`;
    try {
      const ref = await addDoc(collection(db, 'classes', sessClassId, 'sessions'), {
        classId: sessClassId,
        lecturerId: currentUser.uid,
        topic: clampStr(sessTopic, FIELD_LIMITS.topic),
        date: sessDate,
        startTime: sessStart,
        endTime: sessEnd,
        venue: clampStr(sessVenue, FIELD_LIMITS.venue),
        meetLink: clampStr(sessMeetLink, FIELD_LIMITS.url),
        isOpen: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const members = membersByClass[sessClassId] || [];
      const cls = classes.find((c) => c.id === sessClassId);
      await Promise.all(
        members.map((m) =>
          addDoc(collection(db, 'notifications'), {
            recipientId: m.uid,
            classId: sessClassId,
            title: `${cls?.code || 'Lecture'} Scheduled: ${sessTopic}`,
            body: `${sessDate} · ${sessStart}–${sessEnd} ${sessVenue ? `at ${sessVenue}` : ''}`,
            kind: 'schedule',
            read: false,
            emailDispatched: false,
            createdBy: currentUser.uid,
            createdAt: serverTimestamp(),
          })
        )
      );

      setSessTopic('');
      setActiveSessionKey(`${sessClassId}::${ref.id}`);
      setStatusNotice('Lecture session scheduled and enrolled students notified.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, sPath);
    } finally {
      setCreatingSession(false);
    }
  };

  const handleSyncSessionToCalendar = (session: ClassSession) => {
    const cls = classes.find((c) => c.id === session.classId);
    const startIso = new Date(`${session.date}T${session.startTime}:00`).toISOString();
    const endIso = new Date(`${session.date}T${session.endTime}:00`).toISOString();

    onRequestConfirm({
      title: 'Add Lecture to Google Calendar?',
      description: `Creates an event on your primary Google Calendar for ${cls?.code || 'this class'}.`,
      details: [
        `Title: ${cls?.code || ''} — ${session.topic}`,
        `Date & Time: ${session.date} ${session.startTime}–${session.endTime}`,
        `Location: ${session.venue || session.meetLink || 'Campus'}`,
      ],
      confirmLabel: 'Create Calendar Event',
      onConfirm: async () => {
        const token = accessToken || (await onReconnectToken());
        if (!token) throw new Error('Workspace sign-in required.');
        const ev = await createCalendarEvent(token, {
          summary: `${cls?.code || 'Lecture'}: ${session.topic}`,
          description: `Lecturer: ${currentUser.displayName}${
            session.meetLink ? `\nGoogle Meet: ${session.meetLink}` : ''
          }`,
          location: session.venue || session.meetLink || '',
          startIso,
          endIso,
        });
        await updateDoc(doc(db, 'classes', session.classId, 'sessions', session.id), {
          calendarEventId: ev.id,
          updatedAt: serverTimestamp(),
        });
        setStatusNotice('Synced lecture to Google Calendar.');
      },
    });
  };

  const handleOpenCheckIn = async (session: ClassSession) => {
    const code = generateFourDigitCode();
    const codeHash = await hashCheckInCode(session.id, code);
    const expiresAt = Timestamp.fromMillis(Date.now() + 15 * 60 * 1000);
    const sessionPath = `classes/${session.classId}/sessions/${session.id}`;
    const secretPath = `${sessionPath}/secret/code`;

    try {
      await updateDoc(doc(db, 'classes', session.classId, 'sessions', session.id), {
        isOpen: true,
        checkInCodeHash: codeHash,
        expiresAt,
        updatedAt: serverTimestamp(),
      });
      await setDoc(
        doc(db, 'classes', session.classId, 'sessions', session.id, 'secret', 'code'),
        {
          lecturerId: currentUser.uid,
          checkInCode: code,
          updatedAt: serverTimestamp(),
        }
      );
      setSecretCode(code);
      setActiveSessionKey(`${session.classId}::${session.id}`);
      setStatusNotice(`Check-In opened with code ${code} (expires in 15 minutes).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, secretPath);
    }
  };

  const handleCloseCheckIn = async (session: ClassSession) => {
    const sessionPath = `classes/${session.classId}/sessions/${session.id}`;
    try {
      await updateDoc(doc(db, 'classes', session.classId, 'sessions', session.id), {
        isOpen: false,
        updatedAt: serverTimestamp(),
      });
      setStatusNotice('Check-In window closed.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, sessionPath);
    }
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignClassId || !assignTitle.trim() || !assignDue) return;
    const cls = classes.find((c) => c.id === assignClassId);
    if (!cls) return;

    setCreatingAssign(true);
    try {
      await addDoc(collection(db, 'assignments'), {
        classId: cls.id,
        classCode: cls.code,
        lecturerId: currentUser.uid,
        title: clampStr(assignTitle, FIELD_LIMITS.assignmentTitle),
        description: clampStr(assignDesc, FIELD_LIMITS.assignmentDescription),
        docUrl: clampStr(assignDocUrl, FIELD_LIMITS.url),
        formUrl: clampStr(assignFormUrl, FIELD_LIMITS.url),
        dueDateTime: assignDue,
        maxScore: Number(assignMaxScore) || 100,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const members = membersByClass[cls.id] || [];
      await Promise.all(
        members.map((m) =>
          addDoc(collection(db, 'notifications'), {
            recipientId: m.uid,
            classId: cls.id,
            title: `New Assignment (${cls.code}): ${assignTitle}`,
            body: `Due ${new Date(assignDue).toLocaleString()} · Max Score: ${assignMaxScore}`,
            kind: 'assignment',
            read: false,
            emailDispatched: false,
            createdBy: currentUser.uid,
            createdAt: serverTimestamp(),
          })
        )
      );

      setAssignTitle('');
      setAssignDesc('');
      setAssignDocUrl('');
      setAssignFormUrl('');
      setStatusNotice('Assignment published and students notified.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'assignments');
    } finally {
      setCreatingAssign(false);
    }
  };

  const classMembersForGrade = membersByClass[gradeClassId] || [];

  const handleRecordGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    const cls = classes.find((c) => c.id === gradeClassId);
    const member = classMembersForGrade.find((m) => m.uid === gradeStudentId);
    if (!cls || !member || !gradeTitle.trim()) return;

    setSavingGrade(true);
    try {
      await addDoc(collection(db, 'grades'), {
        studentId: member.uid,
        studentName: member.displayName,
        classId: cls.id,
        classCode: cls.code,
        lecturerId: currentUser.uid,
        title: clampStr(gradeTitle, FIELD_LIMITS.assignmentTitle),
        assessmentType: gradeType,
        score: Math.min(Number(gradeScore), Number(gradeMax)),
        maxScore: Number(gradeMax) || 100,
        feedback: clampStr(gradeFeedback, FIELD_LIMITS.feedback),
        published: gradePublished,
        parentNotified: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (gradePublished) {
        await addDoc(collection(db, 'notifications'), {
          recipientId: member.uid,
          classId: cls.id,
          title: `Result Published (${cls.code}): ${gradeTitle}`,
          body: `Score: ${gradeScore}/${gradeMax}${gradeFeedback ? ` · ${gradeFeedback}` : ''}`,
          kind: 'grade',
          read: false,
          emailDispatched: false,
          createdBy: currentUser.uid,
          createdAt: serverTimestamp(),
        });
      }

      setGradeTitle('');
      setGradeFeedback('');
      setStatusNotice('Score saved.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'grades');
    } finally {
      setSavingGrade(false);
    }
  };

  const handleMarkSubmissionGraded = async (sub: AssignmentSubmission) => {
    const scoreStr = window.prompt(`Enter score for ${sub.studentName}:`, '85');
    if (scoreStr === null) return;
    const numeric = Number(scoreStr);
    if (Number.isNaN(numeric) || numeric < 0) return;

    const assign = assignments.find((a) => a.id === sub.assignmentId);
    const maxScore = assign?.maxScore || 100;

    try {
      await updateDoc(doc(db, 'submissions', sub.id), {
        status: 'graded',
        updatedAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'grades'), {
        studentId: sub.studentId,
        studentName: sub.studentName,
        classId: sub.classId,
        classCode: assign?.classCode || 'COURSE',
        lecturerId: currentUser.uid,
        assignmentId: sub.assignmentId,
        title: assign?.title || 'Assignment',
        assessmentType: 'assignment',
        score: Math.min(numeric, maxScore),
        maxScore,
        feedback: 'Graded from submission.',
        published: true,
        parentNotified: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setStatusNotice(`Marked ${sub.studentName}'s submission as graded.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `submissions/${sub.id}`);
    }
  };

  const handleSendParentAndStudentGmailAlert = (grade: GradeRecord) => {
    const members = membersByClass[grade.classId] || [];
    const member = members.find((m) => m.uid === grade.studentId);
    const recipients = [member?.studentEmail, member?.parentEmail].filter(
      (e): e is string => Boolean(e && e.includes('@'))
    );

    if (recipients.length === 0) {
      setStatusNotice('No student or parent email found on this course enrollment record.');
      return;
    }

    onRequestConfirm({
      title: 'Send Score Alert via Gmail?',
      description: `This will send an official academic result notification via your Gmail account.`,
      details: [
        `Recipients: ${recipients.join(', ')}`,
        `Course: ${grade.classCode} — ${grade.title}`,
        `Score: ${grade.score} / ${grade.maxScore}`,
      ],
      confirmLabel: 'Send Gmail Alert',
      onConfirm: async () => {
        const token = accessToken || (await onReconnectToken());
        if (!token) throw new Error('Workspace sign-in required to send Gmail.');
        const subject = `[SKOOL GRID] ${grade.classCode} Result: ${grade.title}`;
        const body = [
          `Hello ${grade.studentName}${member?.parentName ? ` & ${member.parentName}` : ''},`,
          '',
          `A new ${grade.assessmentType.toUpperCase()} score has been published on SKOOL GRID:`,
          `Course: ${grade.classCode}`,
          `Assessment: ${grade.title}`,
          `Score: ${grade.score} / ${grade.maxScore}`,
          grade.feedback ? `Lecturer Remarks: ${grade.feedback}` : '',
          '',
          `Issued by ${currentUser.displayName}`,
        ]
          .filter(Boolean)
          .join('\n');

        await Promise.all(
          recipients.map((to) => sendGmailMessage(token, { to, subject, body }))
        );
        await updateDoc(doc(db, 'grades', grade.id), {
          parentNotified: true,
          published: true,
          updatedAt: serverTimestamp(),
        });
        setStatusNotice(`Gmail alert delivered to ${recipients.join(', ')}.`);
      },
    });
  };

  const remainingSeconds =
    selectedSession?.isOpen && selectedSession.expiresAt
      ? Math.max(0, Math.floor((selectedSession.expiresAt.toMillis() - nowMs) / 1000))
      : 0;
  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-8 space-y-6">
      {/* Sub-navigation Segmented Control */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Lecturer Workspace</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {currentUser.displayName} · {currentUser.department || 'Faculty'} ·{' '}
            <span className="tabular-nums">{classes.length}</span> courses
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'schedule', label: 'Courses & Schedule' },
              { id: 'checkin', label: 'Live Check-In' },
              { id: 'channels', label: 'Class Channels' },
              { id: 'grading', label: 'Grading & Parent Alerts' },
            ] as { id: StaffTab; label: string }[]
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

      {statusNotice && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-center justify-between">
          <span>{statusNotice}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-emerald-800 font-semibold ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {tab === 'schedule' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Create Course */}
            <form
              onSubmit={handleCreateCourse}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-slate-900">01. Create Course</h2>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.courseCode}
                  value={courseCode}
                  onChange={(e) => setCourseCode(e.target.value)}
                  placeholder="Code (CSC 301)"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.venue}
                  value={courseVenue}
                  onChange={(e) => setCourseVenue(e.target.value)}
                  placeholder="Hall / Venue"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.courseTitle}
                value={courseTitle}
                onChange={(e) => setCourseTitle(e.target.value)}
                placeholder="Course Title (Operating Systems)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                maxLength={200}
                value={courseSchedule}
                onChange={(e) => setCourseSchedule(e.target.value)}
                placeholder="Weekly schedule (Mon 10:00, Wed 14:00)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <div className="flex gap-2">
                <input
                  type="url"
                  maxLength={FIELD_LIMITS.url}
                  value={courseMeetLink}
                  onChange={(e) => setCourseMeetLink(e.target.value)}
                  placeholder="Google Meet URL"
                  className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={handleGenerateMeetForCourse}
                  className="px-3 py-2 text-xs font-medium bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 whitespace-nowrap"
                >
                  <Video className="w-3.5 h-3.5 inline mr-1" />
                  Meet
                </button>
              </div>
              <input
                type="text"
                maxLength={200}
                value={courseChatSpace}
                onChange={(e) => setCourseChatSpace(e.target.value)}
                placeholder="Optional Google Chat Space (spaces/...)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                disabled={creatingCourse}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors"
              >
                <Plus className="w-4 h-4" />
                {creatingCourse ? 'Creating...' : 'Create Course'}
              </button>
            </form>

            {/* Schedule Lecture Session */}
            <form
              onSubmit={handleCreateSession}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-slate-900">02. Schedule Lecture</h2>
              <select
                value={sessClassId}
                onChange={(e) => setSessClassId(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select course...</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.topic}
                value={sessTopic}
                onChange={(e) => setSessTopic(e.target.value)}
                placeholder="Lecture Topic"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="date"
                  required
                  value={sessDate}
                  onChange={(e) => setSessDate(e.target.value)}
                  className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg tabular-nums"
                />
                <input
                  type="time"
                  required
                  value={sessStart}
                  onChange={(e) => setSessStart(e.target.value)}
                  className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg tabular-nums"
                />
                <input
                  type="time"
                  required
                  value={sessEnd}
                  onChange={(e) => setSessEnd(e.target.value)}
                  className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <input
                type="text"
                maxLength={FIELD_LIMITS.venue}
                value={sessVenue}
                onChange={(e) => setSessVenue(e.target.value)}
                placeholder="Lecture Hall / Building"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="url"
                maxLength={FIELD_LIMITS.url}
                value={sessMeetLink}
                onChange={(e) => setSessMeetLink(e.target.value)}
                placeholder="Online Google Meet link (optional)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                disabled={creatingSession || classes.length === 0}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50"
              >
                <CalendarPlus className="w-4 h-4" />
                {creatingSession ? 'Scheduling...' : 'Schedule Lecture'}
              </button>
            </form>

            {/* Create Assignment */}
            <form
              onSubmit={handleCreateAssignment}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-slate-900">03. Post Assignment</h2>
              <select
                value={assignClassId}
                onChange={(e) => setAssignClassId(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select course...</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.assignmentTitle}
                value={assignTitle}
                onChange={(e) => setAssignTitle(e.target.value)}
                placeholder="Assignment Title"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <textarea
                rows={2}
                maxLength={FIELD_LIMITS.assignmentDescription}
                value={assignDesc}
                onChange={(e) => setAssignDesc(e.target.value)}
                placeholder="Instructions & submission expectations"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="datetime-local"
                  required
                  value={assignDue}
                  onChange={(e) => setAssignDue(e.target.value)}
                  className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg tabular-nums"
                />
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={assignMaxScore}
                  onChange={(e) => setAssignMaxScore(Number(e.target.value))}
                  placeholder="Max score"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="url"
                  maxLength={FIELD_LIMITS.url}
                  value={assignDocUrl}
                  onChange={(e) => setAssignDocUrl(e.target.value)}
                  placeholder="Google Doc URL"
                  className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  type="url"
                  maxLength={FIELD_LIMITS.url}
                  value={assignFormUrl}
                  onChange={(e) => setAssignFormUrl(e.target.value)}
                  placeholder="Google Form URL"
                  className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={creatingAssign || classes.length === 0}
                className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-50"
              >
                {creatingAssign ? 'Posting...' : 'Publish Assignment'}
              </button>
            </form>
          </div>

          {/* Upcoming Scheduled Lectures Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Scheduled Lecture Sessions</h3>
              <span className="text-xs text-slate-500 tabular-nums">{sessions.length} total</span>
            </div>
            {sessions.length === 0 ? (
              <p className="p-8 text-sm text-slate-500 text-center">
                No sessions scheduled yet. Use the Schedule Lecture form above to add one.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-6">Course & Topic</th>
                      <th className="py-3 px-4">Date & Time</th>
                      <th className="py-3 px-4">Venue / Meet</th>
                      <th className="py-3 px-4">Check-In</th>
                      <th className="py-3 px-6 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {sessions.map((s) => {
                      const cls = classes.find((c) => c.id === s.classId);
                      return (
                        <tr key={s.id} className="hover:bg-slate-50/70">
                          <td className="py-3.5 px-6">
                            <p className="font-semibold text-slate-900">{cls?.code || s.classId}</p>
                            <p className="text-xs text-slate-500">{s.topic}</p>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-700 tabular-nums">
                            {s.date} · {s.startTime}–{s.endTime}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600">
                            {s.venue || 'Online'}
                            {s.meetLink && (
                              <a
                                href={s.meetLink}
                                target="_blank"
                                rel="noreferrer"
                                className="block text-emerald-700 underline"
                              >
                                Google Meet
                              </a>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-xs font-medium">
                            {s.isOpen ? (
                              <span className="text-emerald-700">Open</span>
                            ) : (
                              <span className="text-slate-500">Closed</span>
                            )}
                          </td>
                          <td className="py-3.5 px-6 text-right space-x-2 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleSyncSessionToCalendar(s)}
                              className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-50"
                            >
                              {s.calendarEventId ? 'Synced' : 'Add to Calendar'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveSessionKey(`${s.classId}::${s.id}`);
                                setTab('checkin');
                              }}
                              className="px-2.5 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-md hover:bg-emerald-800"
                            >
                              Check-In Control
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'checkin' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Live Class Check-In Controller</h2>
              <p className="text-xs text-slate-500 mt-1">
                Generate a 15-minute 4-digit check-in code and scannable QR code for in-class students.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Select Lecture Session
              </label>
              <select
                value={selectedSession ? `${selectedSession.classId}::${selectedSession.id}` : ''}
                onChange={(e) => setActiveSessionKey(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {sessions.length === 0 && <option value="">No sessions scheduled</option>}
                {sessions.map((s) => {
                  const cls = classes.find((c) => c.id === s.classId);
                  return (
                    <option key={s.id} value={`${s.classId}::${s.id}`}>
                      {cls?.code} · {s.topic} ({s.date})
                    </option>
                  );
                })}
              </select>
            </div>

            {selectedSession && (
              <div className="space-y-4 pt-2 border-t border-slate-200">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleOpenCheckIn(selectedSession)}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors"
                  >
                    <KeyRound className="w-4 h-4" />
                    {selectedSession.isOpen ? 'Regenerate 4-Digit Code' : 'Open Check-In (15 min)'}
                  </button>
                  {selectedSession.isOpen && (
                    <button
                      type="button"
                      onClick={() => void handleCloseCheckIn(selectedSession)}
                      className="px-4 py-2.5 text-sm font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100"
                    >
                      Close
                    </button>
                  )}
                </div>

                {selectedSession.isOpen && secretCode && (
                  <div className="p-6 rounded-xl bg-slate-900 text-white text-center space-y-4">
                    <div className="flex items-center justify-between text-xs text-slate-300">
                      <span>ACTIVE CHECK-IN CODE</span>
                      <span className="font-mono tabular-nums text-emerald-300">
                        Expires in {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
                      </span>
                    </div>
                    <p className="text-5xl font-bold font-mono tracking-[0.25em] tabular-nums">
                      {secretCode}
                    </p>
                    <div className="inline-block p-3 bg-white rounded-xl">
                      <QRCodeSVG
                        value={`skoolgrid-checkin:${selectedSession.classId}:${selectedSession.id}:${secretCode}`}
                        size={148}
                      />
                    </div>
                    <p className="text-xs text-slate-300 flex items-center justify-center gap-1.5">
                      <QrCode className="w-3.5 h-3.5" />
                      Project this code or QR for students in class
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Verified Check-In Roster</h3>
                <p className="text-xs text-slate-500">
                  {selectedSession ? selectedSession.topic : 'Select a session'}
                </p>
              </div>
              <span className="text-sm font-semibold text-emerald-800 tabular-nums">
                {attendanceList.length} checked in
              </span>
            </div>

            {attendanceList.length === 0 ? (
              <div className="p-12 text-center text-sm text-slate-500">
                No students have checked into this session yet.
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-6">Student Name</th>
                    <th className="py-3 px-4">Student ID</th>
                    <th className="py-3 px-6 text-right">Checked In</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {attendanceList.map((att) => (
                    <tr key={att.uid}>
                      <td className="py-3 px-6 font-medium text-slate-900">{att.studentName}</td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-600">
                        {att.academicId || '—'}
                      </td>
                      <td className="py-3 px-6 text-right text-xs text-slate-500 tabular-nums">
                        {att.checkedInAt?.toDate
                          ? att.checkedInAt.toDate().toLocaleTimeString()
                          : 'Verified'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {tab === 'channels' && (
        <ClassChannelPanel
          classes={classes}
          currentUser={currentUser}
          isAdmin={isAdmin}
          accessToken={accessToken}
          onReconnectToken={onReconnectToken}
          onInspectWorkspaceUrl={onInspectWorkspaceUrl}
          onRequestConfirm={onRequestConfirm}
        />
      )}

      {tab === 'grading' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Grade Entry Form */}
            <form
              onSubmit={handleRecordGrade}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-slate-900">Record CA / Exam / Assignment Score</h2>
              <select
                value={gradeClassId}
                onChange={(e) => {
                  setGradeClassId(e.target.value);
                  setGradeStudentId('');
                }}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select course...</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>

              <select
                value={gradeStudentId}
                onChange={(e) => setGradeStudentId(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select enrolled student...</option>
                {classMembersForGrade.map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.displayName} {m.academicId ? `(${m.academicId})` : ''}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-2 gap-3">
                <select
                  value={gradeType}
                  onChange={(e) => setGradeType(e.target.value as 'assignment' | 'ca' | 'exam')}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ca">Continuous Assessment (CA)</option>
                  <option value="assignment">Assignment</option>
                  <option value="exam">Final Exam</option>
                </select>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.assignmentTitle}
                  value={gradeTitle}
                  onChange={(e) => setGradeTitle(e.target.value)}
                  placeholder="Assessment Title"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Score</label>
                  <input
                    type="number"
                    min={0}
                    max={gradeMax}
                    value={gradeScore}
                    onChange={(e) => setGradeScore(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Max Score</label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={gradeMax}
                    onChange={(e) => setGradeMax(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
              </div>

              <textarea
                rows={2}
                maxLength={FIELD_LIMITS.feedback}
                value={gradeFeedback}
                onChange={(e) => setGradeFeedback(e.target.value)}
                placeholder="Lecturer feedback"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />

              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={gradePublished}
                  onChange={(e) => setGradePublished(e.target.checked)}
                />
                Publish immediately to student portal
              </label>

              <button
                type="submit"
                disabled={savingGrade || !gradeStudentId}
                className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-50"
              >
                {savingGrade ? 'Saving...' : 'Save Score'}
              </button>
            </form>

            {/* Student Submissions Queue */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900">Assignment Submissions</h3>
                <span className="text-xs text-slate-500 tabular-nums">{submissions.length} total</span>
              </div>
              {submissions.length === 0 ? (
                <p className="p-10 text-sm text-slate-500 text-center">
                  No student assignment submissions received yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {submissions.map((sub) => {
                    const assign = assignments.find((a) => a.id === sub.assignmentId);
                    return (
                      <div key={sub.id} className="p-4 flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900">
                            {sub.studentName} · {assign?.title || 'Assignment'}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 truncate">
                            {sub.notes || 'Submitted'}
                            {sub.responseUrl ? ` · ${sub.responseUrl}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {sub.status === 'graded' ? (
                            <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Graded
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleMarkSubmissionGraded(sub)}
                              className="px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-md hover:bg-slate-800"
                            >
                              Grade Now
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

          {/* Recorded Grades & Gmail Parent Alert Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Gradebook & Parent Gmail Notifications
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">{grades.length} records</span>
            </div>
            {grades.length === 0 ? (
              <p className="p-8 text-sm text-slate-500 text-center">No grades recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-6">Student</th>
                      <th className="py-3 px-4">Course & Assessment</th>
                      <th className="py-3 px-4 text-right">Score</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-6 text-right">Parent / Student Alert</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {grades.map((g) => (
                      <tr key={g.id}>
                        <td className="py-3.5 px-6 font-medium text-slate-900">{g.studentName}</td>
                        <td className="py-3.5 px-4">
                          <span className="font-medium text-slate-900">{g.classCode}</span> ·{' '}
                          <span className="text-slate-600">{g.title}</span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold">
                          {g.score}/{g.maxScore}
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          {g.published ? (
                            <span className="text-emerald-700 font-medium inline-flex items-center gap-1">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Published
                            </span>
                          ) : (
                            <span className="text-slate-500 inline-flex items-center gap-1">
                              <XCircle className="w-3.5 h-3.5" />
                              Draft
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          <button
                            type="button"
                            onClick={() => handleSendParentAndStudentGmailAlert(g)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-50"
                          >
                            <Mail className="w-3.5 h-3.5 text-emerald-700" />
                            {g.parentNotified ? 'Resend Gmail Alert' : 'Notify via Gmail'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
