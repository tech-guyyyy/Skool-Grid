import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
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
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flag,
  GraduationCap,
  Home,
  KeyRound,
  MessageSquare,
  Search,
  UserCheck,
  UserPlus,
  Users,
  Video,
} from 'lucide-react';
import { db } from '../firebase';
import { createCalendarEvent } from '../services/workspaceApi';
import {
  AppNotification,
  Assignment,
  AssignmentSubmission,
  CampusEvent,
  CampusPage,
  ClassMember,
  ClassSession,
  CourseClass,
  DirectThread,
  FeedPost,
  FollowRelation,
  GradeRecord,
  LevelProgressionEntry,
  UserPrivateContact,
  UserProfile,
  WorkspaceActionConfirmation,
} from '../types/skoolgrid';
import { hashCheckInCode } from '../utils/crypto';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { ACADEMIC_LEVELS, clampStr, deriveUsernameFromEmail, FIELD_LIMITS } from '../utils/validation';
import { CampusFeedPanel } from './CampusFeedPanel';
import { CampusPagesPanel } from './CampusPagesPanel';
import { EventsTutorialsPanel } from './EventsTutorialsPanel';
import { PeerDirectoryPanel } from './PeerDirectoryPanel';
import { AvatarBadge, VerifiedBadge } from './VerifiedBadge';
import { WhatsAppChatHub } from './WhatsAppChatHub';

type StudentTab =
  | 'feed'
  | 'academics'
  | 'events'
  | 'chats'
  | 'pages'
  | 'people'
  | 'catalog'
  | 'results'
  | 'progression';

interface StudentPortalProps {
  currentUser: UserProfile;
  isAdmin?: boolean;
  activeTerm: string;
  accessToken: string | null;
  onReconnectToken: () => Promise<string | null>;
  onInspectWorkspaceUrl: (kind: 'docs' | 'slides' | 'forms', url: string) => void;
  onRequestConfirm: (conf: WorkspaceActionConfirmation) => void;
}

export const StudentPortal: React.FC<StudentPortalProps> = ({
  currentUser,
  isAdmin = false,
  activeTerm,
  accessToken,
  onReconnectToken,
  onInspectWorkspaceUrl,
  onRequestConfirm,
}) => {
  const [tab, setTab] = useState<StudentTab>('feed');

  // Academic state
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

  // Social, Events, Pages, DMs state
  const [directoryUsers, setDirectoryUsers] = useState<UserProfile[]>([]);
  const [pages, setPages] = useState<CampusPage[]>([]);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [events, setEvents] = useState<CampusEvent[]>([]);
  const [rsvpEventIds, setRsvpEventIds] = useState<Set<string>>(new Set());
  const [follows, setFollows] = useState<FollowRelation[]>([]);
  const [dmThreads, setDmThreads] = useState<DirectThread[]>([]);
  const [peerToMessage, setPeerToMessage] = useState<UserProfile | null>(null);
  const [lookupInitialQuery, setLookupInitialQuery] = useState('');
  const [quickSearch, setQuickSearch] = useState('');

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

  // Listen to Social collections (users, pages, posts, events, follows, dmThreads)
  useEffect(() => {
    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), where('role', 'in', ['student', 'staff'])),
      (snap) => {
        setDirectoryUsers(snap.docs.map((d) => d.data() as UserProfile));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    const unsubPages = onSnapshot(
      query(collection(db, 'pages'), where('status', 'in', ['approved', 'pending'])),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CampusPage, 'id'>),
        }));
        list.sort((a, b) => (b.followersCount || 0) - (a.followersCount || 0));
        setPages(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'pages')
    );

    const unsubPosts = onSnapshot(
      query(
        collection(db, 'posts'),
        where('category', 'in', ['general', 'announcement', 'opportunity', 'academic', 'event', 'tutorial'])
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FeedPost, 'id'>),
        }));
        list.sort((a, b) => {
          const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
          if (pinDiff !== 0) return pinDiff;
          return (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0);
        });
        setPosts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'posts')
    );

    const unsubEvents = onSnapshot(
      query(collection(db, 'events'), where('isActive', '==', true)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CampusEvent, 'id'>),
        }));
        list.sort((a, b) => a.date.localeCompare(b.date));
        setEvents(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'events')
    );

    const unsubFollows = onSnapshot(
      query(collection(db, 'follows'), where('followerId', '==', currentUser.uid)),
      (snap) => {
        setFollows(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<FollowRelation, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'follows')
    );

    const unsubDm = onSnapshot(
      query(collection(db, 'dmThreads'), where('participants', 'array-contains', currentUser.uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DirectThread, 'id'>),
        }));
        list.sort((a, b) => (b.updatedAt?.toMillis() || 0) - (a.updatedAt?.toMillis() || 0));
        setDmThreads(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'dmThreads')
    );

    return () => {
      unsubUsers();
      unsubPages();
      unsubPosts();
      unsubEvents();
      unsubFollows();
      unsubDm();
    };
  }, [currentUser.uid]);

  // Check RSVP state for active events
  useEffect(() => {
    if (events.length === 0) return;
    events.forEach((ev) => {
      void getDoc(doc(db, 'events', ev.id, 'rsvps', currentUser.uid)).then((snap) => {
        if (snap.exists()) {
          setRsvpEventIds((prev) => new Set(prev).add(ev.id));
        }
      });
    });
  }, [events, currentUser.uid]);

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

  const handleToggleFollow = async (target: {
    type: 'user' | 'page';
    id: string;
    name: string;
    handle: string;
  }) => {
    const followId = `${currentUser.uid}_${target.type}_${target.id}`;
    const existing = follows.find((f) => f.id === followId);
    try {
      if (existing) {
        await deleteDoc(doc(db, 'follows', followId));
        if (target.type === 'page') {
          await updateDoc(doc(db, 'pages', target.id), {
            followersCount: increment(-1),
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        await setDoc(doc(db, 'follows', followId), {
          followerId: currentUser.uid,
          targetType: target.type,
          targetId: target.id,
          targetName: clampStr(target.name, FIELD_LIMITS.displayName),
          targetHandle: clampStr(target.handle, FIELD_LIMITS.username),
          createdAt: serverTimestamp(),
        });
        if (target.type === 'page') {
          await updateDoc(doc(db, 'pages', target.id), {
            followersCount: increment(1),
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `follows/${followId}`);
    }
  };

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
  const userHandle = currentUser.username || deriveUsernameFromEmail('', currentUser.displayName);
  const approvedPages = pages.filter((p) => p.status === 'approved');
  const followedPageIds = new Set(
    follows.filter((f) => f.targetType === 'page').map((f) => f.targetId)
  );

  const showRightRail =
    tab === 'feed' || tab === 'academics' || tab === 'events' || tab === 'pages' || tab === 'people';

  const navItems: { id: StudentTab; label: string; icon: React.ReactNode }[] = [
    { id: 'feed', label: 'Campus Feed', icon: <Home className="w-4 h-4" /> },
    {
      id: 'academics',
      label: openSessions.length > 0 ? `Schedule & Check-In (${openSessions.length})` : 'Schedule & Check-In',
      icon: <KeyRound className="w-4 h-4" />,
    },
    { id: 'events', label: 'Events & Tutorials', icon: <Calendar className="w-4 h-4" /> },
    { id: 'chats', label: 'WhatsApp Chats', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'pages', label: 'Campus Pages', icon: <Flag className="w-4 h-4" /> },
    { id: 'people', label: '@Username Lookup', icon: <Users className="w-4 h-4" /> },
    { id: 'catalog', label: 'Course Catalog', icon: <BookOpen className="w-4 h-4" /> },
    {
      id: 'results',
      label: unreadCount > 0 ? `Results & Alerts (${unreadCount})` : 'Results & Alerts',
      icon: <Bell className="w-4 h-4" />,
    },
    { id: 'progression', label: 'Level Tracker', icon: <GraduationCap className="w-4 h-4" /> },
  ];

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-6">
      {/* Mobile / Tablet Compact Horizontal Tabs */}
      <div className="flex lg:hidden items-center gap-1.5 pb-4 overflow-x-auto">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 ${
              tab === item.id
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT RAIL: Twitter-style Identity & Portal Navigation */}
        <aside className="hidden lg:block lg:col-span-3 sticky top-20 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-3">
              <AvatarBadge
                name={currentUser.displayName}
                src={currentUser.photoUrl}
                size="lg"
                tone="emerald"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <p className="text-sm font-bold text-slate-900 truncate">
                    {currentUser.displayName}
                  </p>
                  {currentUser.verifiedTick && <VerifiedBadge />}
                </div>
                <p className="text-xs font-mono text-emerald-800 truncate">@{userHandle}</p>
              </div>
            </div>
            <div className="pt-2 border-t border-slate-100 text-xs text-slate-600 space-y-0.5">
              <p className="font-semibold text-slate-800">
                {currentUser.currentLevel || '100 Level'} · {currentUser.department || 'FUTMINNA'}
              </p>
              <p className="truncate text-slate-500">{currentUser.school || 'FUTMINNA'}</p>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs tabular-nums">
              <span className="text-slate-600">
                <strong className="text-slate-900">{follows.length}</strong> Following
              </span>
              <span className="text-slate-600">
                <strong className="text-slate-900">{enrolledClasses.length}</strong> Courses
              </span>
            </div>
          </div>

          <nav className="bg-white border border-slate-200 rounded-xl p-2 space-y-0.5">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm rounded-lg transition-colors text-left ${
                  tab === item.id
                    ? 'bg-emerald-50 text-emerald-900 font-bold'
                    : 'text-slate-700 font-medium hover:bg-slate-50'
                }`}
              >
                <span className={tab === item.id ? 'text-emerald-700' : 'text-slate-500'}>
                  {item.icon}
                </span>
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </nav>
        </aside>

        {/* CENTER TIMELINE / PORTAL WORKSPACE */}
        <section className={`${showRightRail ? 'lg:col-span-6' : 'lg:col-span-9'} space-y-5`}>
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

          {tab === 'feed' && (
            <CampusFeedPanel
              currentUser={currentUser}
              isAdmin={isAdmin}
              posts={posts}
              pages={pages}
              follows={follows}
              onToggleFollow={handleToggleFollow}
              onSelectUserHandle={(handle) => {
                setLookupInitialQuery(handle);
                setTab('people');
              }}
            />
          )}

          {tab === 'events' && (
            <EventsTutorialsPanel
              currentUser={currentUser}
              isAdmin={isAdmin}
              events={events}
              rsvpEventIds={rsvpEventIds}
              accessToken={accessToken}
              onReconnectToken={onReconnectToken}
              onRequestConfirm={onRequestConfirm}
            />
          )}

          {tab === 'chats' && (
            <WhatsAppChatHub
              currentUser={currentUser}
              isAdmin={isAdmin}
              classes={enrolledClasses}
              directoryUsers={directoryUsers}
              dmThreads={dmThreads}
              initialPeerToMessage={peerToMessage}
              onClearInitialPeer={() => setPeerToMessage(null)}
              onInspectWorkspaceUrl={onInspectWorkspaceUrl}
            />
          )}

          {tab === 'pages' && (
            <CampusPagesPanel
              currentUser={currentUser}
              isAdmin={isAdmin}
              pages={pages}
              follows={follows}
              onToggleFollow={handleToggleFollow}
            />
          )}

          {tab === 'people' && (
            <PeerDirectoryPanel
              currentUser={currentUser}
              users={directoryUsers}
              follows={follows}
              initialQuery={lookupInitialQuery}
              onToggleFollow={handleToggleFollow}
              onStartDirectChat={(peer) => {
                setPeerToMessage(peer);
                setTab('chats');
              }}
            />
          )}

          {tab === 'academics' && (
            <div className="space-y-5">
              {openSessions.length > 0 && (
                <div className="bg-slate-900 text-white rounded-xl p-5 space-y-4">
                  <div className="flex items-center gap-2 text-emerald-300 text-xs font-semibold">
                    <KeyRound className="w-4 h-4" />
                    LIVE CLASS CHECK-IN OPEN
                  </div>
                  <div className="space-y-3">
                    {openSessions.map((s) => {
                      const cls = enrolledClasses.find((c) => c.id === s.classId);
                      const alreadyIn = checkedInSessions.has(s.id);
                      return (
                        <div
                          key={s.id}
                          className="bg-slate-800/80 border border-slate-700 rounded-lg p-4 space-y-3"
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
                                placeholder="4-digit code or QR"
                                className="flex-1 px-3 py-2 text-sm bg-slate-950 border border-slate-600 rounded-lg text-white placeholder:text-slate-400 font-mono"
                              />
                              <button
                                type="submit"
                                className="px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg whitespace-nowrap"
                              >
                                Check In
                              </button>
                            </form>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Upcoming Lectures */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="text-base font-semibold text-slate-900">Upcoming Lectures</h2>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {sessions.length} sessions
                  </span>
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
                              {s.date} · {s.startTime}–{s.endTime} ·{' '}
                              {formatCountdown(s.date, s.startTime)}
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
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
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

          {tab === 'catalog' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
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
                        <th className="py-3 px-6">Course &amp; Assessment</th>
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
                            {g.feedback && (
                              <p className="text-xs text-slate-500 mt-0.5">{g.feedback}</p>
                            )}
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
                    {updatingLevel ? 'Updating Level...' : `Advance to ${nextSuggestedLevel}`}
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
                  <h2 className="text-base font-semibold text-slate-900">
                    Level Progression History
                  </h2>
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
        </section>

        {/* RIGHT RAIL: Quick @Username Lookup, Live Check-In Widget & Featured Pages */}
        {showRightRail && (
          <aside className="lg:col-span-3 sticky top-20 space-y-4">
            {/* Quick @Username Search */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setLookupInitialQuery(quickSearch);
                setTab('people');
              }}
              className="bg-white border border-slate-200 rounded-xl p-3.5"
            >
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={quickSearch}
                  onChange={(e) => setQuickSearch(e.target.value)}
                  placeholder="Lookup @username..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </form>

            {/* Quick Live Check-In / Academic Status */}
            <div className="bg-slate-900 text-white rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5" />
                  Academic Check-In
                </span>
                <span className="text-xs font-mono text-slate-300 tabular-nums">
                  {openSessions.length} live
                </span>
              </div>
              {openSessions.length > 0 ? (
                <p className="text-xs text-slate-200 leading-relaxed">
                  Active attendance window open for{' '}
                  <strong>
                    {enrolledClasses.find((c) => c.id === openSessions[0].classId)?.code || 'Class'}
                  </strong>
                  .
                </p>
              ) : (
                <p className="text-xs text-slate-300 leading-relaxed">
                  No open lecture windows right now. View your timetable &amp; assignments anytime.
                </p>
              )}
              <button
                type="button"
                onClick={() => setTab('academics')}
                className="w-full py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors"
              >
                {openSessions.length > 0 ? 'Check Into Live Lecture' : 'Open Schedule & Assignments'}
              </button>
            </div>

            {/* Featured Campus Pages (Campus Wave, FUTMINNA IEEE, etc.) */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Campus Pages</h3>
                <button
                  type="button"
                  onClick={() => setTab('pages')}
                  className="text-xs font-semibold text-emerald-800 hover:underline"
                >
                  See all
                </button>
              </div>
              {approvedPages.length === 0 ? (
                <p className="p-4 text-xs text-slate-500">
                  No approved pages yet. Apply to launch one under Campus Pages.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {approvedPages.slice(0, 4).map((pg) => {
                    const isFollowing = followedPageIds.has(pg.id);
                    return (
                      <div key={pg.id} className="p-3.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <AvatarBadge name={pg.name} src={pg.avatarUrl} size="sm" tone="violet" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <p className="text-xs font-bold text-slate-900 truncate">{pg.name}</p>
                              {pg.verifiedTick && <VerifiedBadge />}
                            </div>
                            <p className="text-[11px] font-mono text-slate-500 truncate">
                              @{pg.handle}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void handleToggleFollow({
                              type: 'page',
                              id: pg.id,
                              name: pg.name,
                              handle: pg.handle,
                            })
                          }
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg border shrink-0 ${
                            isFollowing
                              ? 'bg-slate-100 border-slate-300 text-slate-800'
                              : 'bg-slate-900 border-slate-900 text-white'
                          }`}
                        >
                          {isFollowing ? (
                            <span className="inline-flex items-center gap-1">
                              <UserCheck className="w-3 h-3" />
                              Following
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1">
                              <UserPlus className="w-3 h-3" />
                              Follow
                            </span>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
