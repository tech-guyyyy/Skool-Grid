import React, { useEffect, useState } from 'react';
import { Timestamp } from 'firebase/firestore';
import {
  ArrowUpRight,
  Bell,
  BookOpen,
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Flag,
  GraduationCap,
  Home,
  KeyRound,
  Lock,
  Mail,
  MessageSquare,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  DEMO_ADMIN_USER,
  DEMO_ASSIGNMENTS,
  DEMO_ATTENDANCE,
  DEMO_CHECKIN_CODE,
  DEMO_CLASSES,
  DEMO_DIRECTORY_USERS,
  DEMO_DM_MESSAGES,
  DEMO_DM_THREADS,
  DEMO_EVENTS,
  DEMO_FOLLOWS,
  DEMO_GRADES,
  DEMO_LEVEL_HISTORY,
  DEMO_MESSAGES,
  DEMO_NOTIFICATIONS,
  DEMO_PAGES,
  DEMO_POST_COMMENTS,
  DEMO_POSTS,
  DEMO_SESSIONS,
  DEMO_SETTINGS,
  DEMO_STAFF_USER,
  DEMO_STUDENT_USER,
} from '../data/demoSimulationData';
import {
  AppNotification,
  Assignment,
  CampusEvent,
  CampusPage,
  ChannelMessage,
  ClassSession,
  CourseClass,
  DirectMessage,
  DirectThread,
  FeedPost,
  FollowRelation,
  GradeRecord,
  LevelProgressionEntry,
  PostComment,
  SchoolSettings,
  SessionAttendance,
  UserProfile,
} from '../types/skoolgrid';
import { generateFourDigitCode } from '../utils/crypto';
import { ACADEMIC_LEVELS, deriveUsernameFromEmail } from '../utils/validation';
import { CampusFeedPanel } from './CampusFeedPanel';
import { CampusPagesPanel } from './CampusPagesPanel';
import { EventsTutorialsPanel } from './EventsTutorialsPanel';
import { PeerDirectoryPanel } from './PeerDirectoryPanel';
import { AvatarBadge, VerifiedBadge } from './VerifiedBadge';
import { buildDmThreadId, WhatsAppChatHub } from './WhatsAppChatHub';

type DemoRoleView = 'student' | 'staff' | 'admin';
type DemoStudentTab =
  | 'feed'
  | 'overview'
  | 'events'
  | 'chats'
  | 'pages'
  | 'people'
  | 'results'
  | 'level';
type DemoStaffTab =
  | 'feed'
  | 'checkin'
  | 'schedule'
  | 'chats'
  | 'events'
  | 'pages'
  | 'people'
  | 'grading';
type DemoAdminTab = 'approvals' | 'pages' | 'users' | 'admins' | 'domains';

interface DemoDelegatedAdmin {
  uid: string;
  email: string;
  displayName: string;
  isSuper: boolean;
}

interface DemoWorkspaceProps {
  onExitDemo: () => void;
}

export const DemoWorkspace: React.FC<DemoWorkspaceProps> = ({ onExitDemo }) => {
  const [roleView, setRoleView] = useState<DemoRoleView>('student');
  const [studentTab, setStudentTab] = useState<DemoStudentTab>('feed');
  const [staffTab, setStaffTab] = useState<DemoStaffTab>('feed');
  const [adminTab, setAdminTab] = useState<DemoAdminTab>('pages');

  // Shared Simulated Academic & Social State across Student, Staff, and Admin views
  const [settings, setSettings] = useState<SchoolSettings>(DEMO_SETTINGS);
  const [directoryUsers, setDirectoryUsers] = useState<UserProfile[]>(DEMO_DIRECTORY_USERS);
  const [studentUser, setStudentUser] = useState<UserProfile>(DEMO_STUDENT_USER);
  const [classes, setClasses] = useState<CourseClass[]>(DEMO_CLASSES);
  const [messagesByClass, setMessagesByClass] =
    useState<Record<string, ChannelMessage[]>>(DEMO_MESSAGES);
  const [selectedClassId, setSelectedClassId] = useState<string>(DEMO_CLASSES[0].id);
  const [sessions, setSessions] = useState<ClassSession[]>(DEMO_SESSIONS);
  const [liveCode, setLiveCode] = useState<string>(DEMO_CHECKIN_CODE);
  const [attendance, setAttendance] = useState<SessionAttendance[]>(DEMO_ATTENDANCE);
  const [assignments, setAssignments] = useState<Assignment[]>(DEMO_ASSIGNMENTS);
  const [submittedAssignIds, setSubmittedAssignIds] = useState<Set<string>>(new Set());
  const [grades, setGrades] = useState<GradeRecord[]>(DEMO_GRADES);
  const [notifications, setNotifications] = useState<AppNotification[]>(DEMO_NOTIFICATIONS);
  const [levelHistory, setLevelHistory] = useState<LevelProgressionEntry[]>(DEMO_LEVEL_HISTORY);

  // Social Feed, Pages, Events/Tutorials, Follows & WhatsApp DM state
  const [pages, setPages] = useState<CampusPage[]>(DEMO_PAGES);
  const [posts, setPosts] = useState<FeedPost[]>(DEMO_POSTS);
  const [commentsByPost, setCommentsByPost] =
    useState<Record<string, PostComment[]>>(DEMO_POST_COMMENTS);
  const [likedPostIds, setLikedPostIds] = useState<Set<string>>(new Set());
  const [repostedPostIds, setRepostedPostIds] = useState<Set<string>>(new Set());
  const [events, setEvents] = useState<CampusEvent[]>(DEMO_EVENTS);
  const [rsvpEventIds, setRsvpEventIds] = useState<Set<string>>(new Set(['ev-tutorial-cpt311']));
  const [follows, setFollows] = useState<FollowRelation[]>(DEMO_FOLLOWS);
  const [dmThreads, setDmThreads] = useState<DirectThread[]>(DEMO_DM_THREADS);
  const [dmMessagesByThread, setDmMessagesByThread] =
    useState<Record<string, DirectMessage[]>>(DEMO_DM_MESSAGES);
  const [peerToMessage, setPeerToMessage] = useState<UserProfile | null>(null);
  const [quickSearch, setQuickSearch] = useState('');
  const [lookupInitialQuery, setLookupInitialQuery] = useState('');

  // Admin Delegation Demo State
  const [demoAdmins, setDemoAdmins] = useState<DemoDelegatedAdmin[]>([
    {
      uid: DEMO_ADMIN_USER.uid,
      email: 'enyiadiubt251133@st.futminna.edu.ng',
      displayName: DEMO_ADMIN_USER.displayName,
      isSuper: true,
    },
  ]);
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');

  // Interactive Form States
  const [studentCodeInput, setStudentCodeInput] = useState('');
  const [newCourseCode, setNewCourseCode] = useState('');
  const [newCourseTitle, setNewCourseTitle] = useState('');
  const [newCourseVenue, setNewCourseVenue] = useState('');
  const [newSessTopic, setNewSessTopic] = useState('');
  const [domainsInput, setDomainsInput] = useState(DEMO_SETTINGS.approvedDomains.join(', '));
  const [bannerMsg, setBannerMsg] = useState<string | null>(
    'Interactive Demo Sandbox active — Campus Wave, FUTMINNA IEEE, WhatsApp Chats, Events & Admin Governance sync live across Student, Staff, and Admin views.'
  );
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const handleResetDemo = () => {
    setSettings(DEMO_SETTINGS);
    setDirectoryUsers(DEMO_DIRECTORY_USERS);
    setStudentUser(DEMO_STUDENT_USER);
    setClasses(DEMO_CLASSES);
    setMessagesByClass(DEMO_MESSAGES);
    setSelectedClassId(DEMO_CLASSES[0].id);
    setSessions(DEMO_SESSIONS);
    setLiveCode(DEMO_CHECKIN_CODE);
    setAttendance(DEMO_ATTENDANCE);
    setAssignments(DEMO_ASSIGNMENTS);
    setSubmittedAssignIds(new Set());
    setGrades(DEMO_GRADES);
    setNotifications(DEMO_NOTIFICATIONS);
    setLevelHistory(DEMO_LEVEL_HISTORY);
    setPages(DEMO_PAGES);
    setPosts(DEMO_POSTS);
    setCommentsByPost(DEMO_POST_COMMENTS);
    setLikedPostIds(new Set());
    setRepostedPostIds(new Set());
    setEvents(DEMO_EVENTS);
    setRsvpEventIds(new Set(['ev-tutorial-cpt311']));
    setFollows(DEMO_FOLLOWS);
    setDmThreads(DEMO_DM_THREADS);
    setDmMessagesByThread(DEMO_DM_MESSAGES);
    setPeerToMessage(null);
    setQuickSearch('');
    setLookupInitialQuery('');
    setDemoAdmins([
      {
        uid: DEMO_ADMIN_USER.uid,
        email: 'enyiadiubt251133@st.futminna.edu.ng',
        displayName: DEMO_ADMIN_USER.displayName,
        isSuper: true,
      },
    ]);
    setStudentCodeInput('');
    setBannerMsg('Demo state reset to initial FUTMINNA social & academic dataset.');
  };

  const activeUser: UserProfile =
    roleView === 'staff'
      ? DEMO_STAFF_USER
      : roleView === 'admin'
      ? DEMO_ADMIN_USER
      : studentUser;
  const activeClass = classes.find((c) => c.id === selectedClassId) || classes[0];
  const liveSession = sessions.find((s) => s.isOpen) || sessions[0];
  const studentCheckedIn = attendance.some(
    (a) => a.sessionId === liveSession?.id && a.uid === studentUser.uid
  );

  const remainingSeconds =
    liveSession?.isOpen && liveSession.expiresAt
      ? Math.max(0, Math.floor((liveSession.expiresAt.toMillis() - nowMs) / 1000))
      : 0;

  // --- Shared Demo Social & Chat Handlers ---
  const handleToggleFollow = async (target: {
    type: 'user' | 'page';
    id: string;
    name: string;
    handle: string;
  }) => {
    const relId = `${activeUser.uid}_${target.type}_${target.id}`;
    const exists = follows.some((f) => f.id === relId);
    if (exists) {
      setFollows((prev) => prev.filter((f) => f.id !== relId));
      if (target.type === 'page') {
        setPages((prev) =>
          prev.map((p) =>
            p.id === target.id ? { ...p, followersCount: Math.max(0, (p.followersCount || 0) - 1) } : p
          )
        );
      }
      setBannerMsg(`Unfollowed @${target.handle}.`);
    } else {
      setFollows((prev) => [
        ...prev,
        {
          id: relId,
          followerId: activeUser.uid,
          targetType: target.type,
          targetId: target.id,
          targetName: target.name,
          targetHandle: target.handle,
        },
      ]);
      if (target.type === 'page') {
        setPages((prev) =>
          prev.map((p) =>
            p.id === target.id ? { ...p, followersCount: (p.followersCount || 0) + 1 } : p
          )
        );
      }
      setBannerMsg(`Now following ${target.name} (@${target.handle}).`);
    }
  };

  const handleCreatePost = (payload: Omit<FeedPost, 'id' | 'createdAt' | 'updatedAt'>) => {
    const created: FeedPost = {
      ...payload,
      id: `demo-post-${Date.now()}`,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };
    setPosts((prev) => [created, ...prev]);
    setBannerMsg(`Published post to the campus feed as @${created.authorHandle}.`);
  };

  const handleToggleLike = (postId: string) => {
    const already = likedPostIds.has(postId);
    setLikedPostIds((prev) => {
      const next = new Set(prev);
      if (already) next.delete(postId);
      else next.add(postId);
      return next;
    });
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? { ...p, likesCount: Math.max(0, p.likesCount + (already ? -1 : 1)) }
          : p
      )
    );
  };

  const handleToggleRepost = (postId: string) => {
    if (repostedPostIds.has(postId)) return;
    setRepostedPostIds((prev) => new Set(prev).add(postId));
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, repostsCount: p.repostsCount + 1 } : p))
    );
  };

  const handleAddComment = (postId: string, text: string) => {
    const comment: PostComment = {
      id: `demo-c-${Date.now()}`,
      postId,
      authorId: activeUser.uid,
      authorName: activeUser.displayName,
      authorHandle: activeUser.username || deriveUsernameFromEmail('', activeUser.displayName),
      verifiedTick: Boolean(activeUser.verifiedTick),
      text,
      createdAt: Timestamp.now(),
    };
    setCommentsByPost((prev) => ({
      ...prev,
      [postId]: [...(prev[postId] || []), comment],
    }));
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, commentsCount: p.commentsCount + 1 } : p))
    );
  };

  const handleDeletePost = (postId: string) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    setBannerMsg('Post removed from demo timeline.');
  };

  const handleCreateEvent = (payload: Omit<CampusEvent, 'id' | 'createdAt' | 'updatedAt'>) => {
    const created: CampusEvent = {
      ...payload,
      id: `demo-ev-${Date.now()}`,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };
    setEvents((prev) => [created, ...prev]);
    setRsvpEventIds((prev) => new Set(prev).add(created.id));
    // Also announce on Campus Feed
    const feedAnnounce: FeedPost = {
      id: `demo-ev-post-${Date.now()}`,
      authorType: 'user',
      authorId: activeUser.uid,
      ownerUid: activeUser.uid,
      authorName: activeUser.displayName,
      authorHandle: activeUser.username || 'futminna_user',
      authorRole: roleView === 'staff' ? 'staff' : 'student',
      verifiedTick: Boolean(activeUser.verifiedTick),
      category: created.kind,
      text: `${created.kind === 'tutorial' ? 'New Peer Tutorial' : 'New Campus Event'}: ${
        created.title
      } — ${created.date} (${created.startTime}–${created.endTime}) at ${created.venue}.`,
      likesCount: 1,
      commentsCount: 0,
      repostsCount: 0,
      pinned: false,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };
    setPosts((prev) => [feedAnnounce, ...prev]);
    setBannerMsg(`Published "${created.title}" to Events & Campus Feed.`);
  };

  const handleToggleRsvp = (eventId: string) => {
    const joined = rsvpEventIds.has(eventId);
    setRsvpEventIds((prev) => {
      const next = new Set(prev);
      if (joined) next.delete(eventId);
      else next.add(eventId);
      return next;
    });
    setEvents((prev) =>
      prev.map((ev) =>
        ev.id === eventId
          ? { ...ev, rsvpCount: Math.max(0, ev.rsvpCount + (joined ? -1 : 1)) }
          : ev
      )
    );
  };

  const handleRequestPage = (payload: Omit<CampusPage, 'id' | 'createdAt' | 'updatedAt'>) => {
    const created: CampusPage = {
      ...payload,
      id: `demo-page-${Date.now()}`,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };
    setPages((prev) => [created, ...prev]);
    setBannerMsg(
      created.status === 'approved'
        ? `Page "${created.name}" created and live.`
        : `Submitted "${created.name}" (@${created.handle}) for Admin approval — switch to Admin Demo → Page Approvals to review it.`
    );
  };

  const handleSendClassMessage = (
    classId: string,
    msg: Omit<ChannelMessage, 'id' | 'createdAt'>
  ) => {
    const created: ChannelMessage = {
      ...msg,
      id: `demo-cmsg-${Date.now()}`,
      createdAt: Timestamp.now(),
    };
    setMessagesByClass((prev) => ({
      ...prev,
      [classId]: [...(prev[classId] || []), created],
    }));
  };

  const handleToggleBroadcast = (classId: string) => {
    setClasses((prev) =>
      prev.map((c) => (c.id === classId ? { ...c, broadcastOnly: !c.broadcastOnly } : c))
    );
  };

  const handleSendDirectMessage = (
    peer: UserProfile,
    text: string,
    replyToText?: string
  ): string => {
    const threadId = buildDmThreadId(activeUser.uid, peer.uid);
    const myHandle = activeUser.username || deriveUsernameFromEmail('', activeUser.displayName);
    const peerHandle = peer.username || deriveUsernameFromEmail('', peer.displayName);
    const existing = dmThreads.find((t) => t.id === threadId);

    const newMsg: DirectMessage = {
      id: `demo-dm-${Date.now()}`,
      threadId,
      senderId: activeUser.uid,
      senderName: activeUser.displayName,
      senderHandle: myHandle,
      text,
      ...(replyToText ? { replyToText } : {}),
      status: 'read',
      createdAt: Timestamp.now(),
    };

    setDmMessagesByThread((prev) => ({
      ...prev,
      [threadId]: [...(prev[threadId] || []), newMsg],
    }));

    if (existing) {
      setDmThreads((prev) =>
        prev.map((t) =>
          t.id === threadId
            ? {
                ...t,
                lastMessage: text,
                lastSenderId: activeUser.uid,
                updatedAt: Timestamp.now(),
              }
            : t
        )
      );
    } else {
      const [a, b] =
        activeUser.uid < peer.uid
          ? [
              {
                uid: activeUser.uid,
                name: activeUser.displayName,
                handle: myHandle,
                verified: Boolean(activeUser.verifiedTick),
              },
              {
                uid: peer.uid,
                name: peer.displayName,
                handle: peerHandle,
                verified: Boolean(peer.verifiedTick || (peer.role === 'staff' && peer.verified)),
              },
            ]
          : [
              {
                uid: peer.uid,
                name: peer.displayName,
                handle: peerHandle,
                verified: Boolean(peer.verifiedTick || (peer.role === 'staff' && peer.verified)),
              },
              {
                uid: activeUser.uid,
                name: activeUser.displayName,
                handle: myHandle,
                verified: Boolean(activeUser.verifiedTick),
              },
            ];
      const thread: DirectThread = {
        id: threadId,
        participants: [a.uid, b.uid],
        uidA: a.uid,
        uidAName: a.name,
        uidAHandle: a.handle,
        uidAVerified: a.verified,
        uidB: b.uid,
        uidBName: b.name,
        uidBHandle: b.handle,
        uidBVerified: b.verified,
        lastMessage: text,
        lastSenderId: activeUser.uid,
        updatedAt: Timestamp.now(),
      };
      setDmThreads((prev) => [thread, ...prev]);
    }
    return threadId;
  };

  // --- Academic Handlers ---
  const handleStudentCheckIn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveSession?.isOpen) return;
    const cleaned = studentCodeInput.trim().split(':').pop() || '';
    if (cleaned !== liveCode) {
      setBannerMsg(`Incorrect code "${cleaned}". Try the active lecture code ${liveCode}.`);
      return;
    }
    if (studentCheckedIn) return;
    setAttendance((prev) => [
      ...prev,
      {
        uid: studentUser.uid,
        classId: liveSession.classId,
        sessionId: liveSession.id,
        lecturerId: liveSession.lecturerId,
        studentName: studentUser.displayName,
        academicId: studentUser.academicId,
        submittedCodeHash: 'verified-demo',
        checkedInAt: Timestamp.now(),
      },
    ]);
    setStudentCodeInput('');
    setBannerMsg(`Attendance recorded for ${studentUser.displayName} in ${liveSession.topic}.`);
  };

  const handleAdvanceLevel = () => {
    const current = studentUser.currentLevel || '300 Level';
    const idx = ACADEMIC_LEVELS.indexOf(current as (typeof ACADEMIC_LEVELS)[number]);
    if (idx < 0 || idx >= ACADEMIC_LEVELS.length - 1) return;
    const next = ACADEMIC_LEVELS[idx + 1];
    setStudentUser((prev) => ({ ...prev, currentLevel: next }));
    setDirectoryUsers((prev) =>
      prev.map((u) => (u.uid === studentUser.uid ? { ...u, currentLevel: next } : u))
    );
    setLevelHistory((prev) => [
      {
        id: `lvl-${Date.now()}`,
        uid: studentUser.uid,
        fromLevel: current,
        toLevel: next,
        academicTerm: settings.activeTerm,
        changedBy: studentUser.uid,
        recordedAt: Timestamp.now(),
      },
      ...prev,
    ]);
    setBannerMsg(`Student standing promoted: ${current} → ${next}`);
  };

  const handleCreateDemoCourse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCourseCode.trim() || !newCourseTitle.trim()) return;
    const id = `demo-${Date.now()}`;
    const created: CourseClass = {
      id,
      code: newCourseCode.trim().toUpperCase(),
      title: newCourseTitle.trim(),
      department: 'Computer Science',
      semester: settings.activeTerm,
      lecturerId: DEMO_STAFF_USER.uid,
      lecturerName: DEMO_STAFF_USER.displayName,
      venue: newCourseVenue.trim() || 'SICT Hall',
      broadcastOnly: false,
      isActive: true,
      scheduleSummary: 'Fri 14:00–16:00',
    };
    setClasses((prev) => [created, ...prev]);
    setMessagesByClass((prev) => ({
      ...prev,
      [id]: [
        {
          id: `msg-init-${Date.now()}`,
          classId: id,
          senderId: DEMO_STAFF_USER.uid,
          senderName: DEMO_STAFF_USER.displayName,
          senderRole: 'staff',
          type: 'announcement',
          text: `Course WhatsApp group created for ${created.code} — ${created.title}.`,
          attachmentKind: 'none',
          pinned: true,
          createdAt: Timestamp.now(),
        },
      ],
    }));
    setSelectedClassId(id);
    setNewCourseCode('');
    setNewCourseTitle('');
    setNewCourseVenue('');
    setBannerMsg(`Created course ${created.code} and opened its WhatsApp course group.`);
  };

  const handleScheduleDemoSession = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSessTopic.trim()) return;
    const created: ClassSession = {
      id: `sess-${Date.now()}`,
      classId: activeClass.id,
      lecturerId: DEMO_STAFF_USER.uid,
      topic: newSessTopic.trim(),
      date: new Date().toISOString().slice(0, 10),
      startTime: '14:00',
      endTime: '16:00',
      venue: activeClass.venue || 'SICT Lecture Theatre',
      isOpen: false,
    };
    setSessions((prev) => [...prev, created]);
    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        recipientId: studentUser.uid,
        classId: activeClass.id,
        title: `${activeClass.code} Lecture Scheduled: ${created.topic}`,
        body: `${created.date} · ${created.startTime}–${created.endTime} at ${created.venue}`,
        kind: 'schedule',
        read: false,
        emailDispatched: false,
        createdBy: DEMO_STAFF_USER.uid,
        createdAt: Timestamp.now(),
      },
      ...prev,
    ]);
    setNewSessTopic('');
    setBannerMsg(`Scheduled lecture "${created.topic}" and pushed alert to Student View.`);
  };

  const handleAddDemoAdmin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = newAdminEmail.trim().toLowerCase();
    if (!cleanEmail.includes('@')) return;
    if (demoAdmins.some((a) => a.email === cleanEmail)) {
      setBannerMsg(`${cleanEmail} already has Admin access.`);
      return;
    }
    setDemoAdmins((prev) => [
      ...prev,
      {
        uid: `demo-delegated-${Date.now()}`,
        email: cleanEmail,
        displayName: newAdminName.trim() || deriveUsernameFromEmail(cleanEmail),
        isSuper: false,
      },
    ]);
    setNewAdminEmail('');
    setNewAdminName('');
    setBannerMsg(
      `Granted Admin Portal visibility to ${cleanEmail} — in live mode they unlock the panel using their account password.`
    );
  };

  const pendingStaff = directoryUsers.filter((u) => u.role === 'staff' && !u.verified);
  const pendingPages = pages.filter((p) => p.status === 'pending');
  const approvedPages = pages.filter((p) => p.status === 'approved');
  const unreadNotifs = notifications.filter((n) => !n.read).length;
  const followedPageIds = new Set(
    follows.filter((f) => f.targetType === 'page').map((f) => f.targetId)
  );
  const activeDmThreads = dmThreads.filter((t) => t.participants.includes(activeUser.uid));

  const studentNavItems: { id: DemoStudentTab; label: string; icon: React.ReactNode }[] = [
    { id: 'feed', label: 'Campus Feed', icon: <Home className="w-4 h-4" /> },
    { id: 'overview', label: 'Schedule & Check-In', icon: <KeyRound className="w-4 h-4" /> },
    { id: 'events', label: 'Events & Tutorials', icon: <Calendar className="w-4 h-4" /> },
    { id: 'chats', label: 'WhatsApp Chats', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'pages', label: 'Campus Pages', icon: <Flag className="w-4 h-4" /> },
    { id: 'people', label: '@Username Lookup', icon: <Users className="w-4 h-4" /> },
    {
      id: 'results',
      label: unreadNotifs > 0 ? `Results & Alerts (${unreadNotifs})` : 'Results & Alerts',
      icon: <Bell className="w-4 h-4" />,
    },
    { id: 'level', label: 'Level Tracker', icon: <GraduationCap className="w-4 h-4" /> },
  ];

  const staffNavItems: { id: DemoStaffTab; label: string; icon: React.ReactNode }[] = [
    { id: 'feed', label: 'Campus Feed', icon: <Home className="w-4 h-4" /> },
    { id: 'checkin', label: 'Live Check-In', icon: <KeyRound className="w-4 h-4" /> },
    { id: 'schedule', label: 'Courses & Schedule', icon: <CalendarPlus className="w-4 h-4" /> },
    { id: 'chats', label: 'WhatsApp Chats', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'events', label: 'Events & Tutorials', icon: <Calendar className="w-4 h-4" /> },
    { id: 'pages', label: 'Campus Pages', icon: <Flag className="w-4 h-4" /> },
    { id: 'people', label: '@Username Lookup', icon: <Users className="w-4 h-4" /> },
    { id: 'grading', label: 'Grading & Parent Alerts', icon: <ClipboardCheck className="w-4 h-4" /> },
  ];

  const showStudentRightRail =
    studentTab === 'feed' ||
    studentTab === 'overview' ||
    studentTab === 'events' ||
    studentTab === 'pages' ||
    studentTab === 'people';

  const showStaffRightRail =
    staffTab === 'feed' ||
    staffTab === 'checkin' ||
    staffTab === 'events' ||
    staffTab === 'pages' ||
    staffTab === 'people';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 px-6 lg:px-10 py-3.5 flex items-center justify-between gap-8 sticky top-0 z-30">
        <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display">
          SKOOL GRID
        </span>

        <nav className="flex items-center gap-6 text-sm font-medium text-slate-600 overflow-x-auto">
          <button
            type="button"
            onClick={() => setRoleView('student')}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              roleView === 'student'
                ? 'text-emerald-800 font-semibold underline underline-offset-4'
                : 'hover:text-slate-900'
            }`}
          >
            Student Demo
          </button>
          <button
            type="button"
            onClick={() => setRoleView('staff')}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              roleView === 'staff'
                ? 'text-emerald-800 font-semibold underline underline-offset-4'
                : 'hover:text-slate-900'
            }`}
          >
            Staff Demo
          </button>
          <button
            type="button"
            onClick={() => setRoleView('admin')}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              roleView === 'admin'
                ? 'text-emerald-800 font-semibold underline underline-offset-4'
                : 'hover:text-slate-900'
            }`}
          >
            Admin Demo
          </button>
          <button
            type="button"
            onClick={handleResetDemo}
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Reset Data
          </button>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={onExitDemo}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            Exit Demo
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-[1320px] w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {bannerMsg && (
          <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-center justify-between gap-4">
            <span>{bannerMsg}</span>
            <button
              type="button"
              onClick={() => setBannerMsg(null)}
              className="font-semibold text-emerald-800 shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* STUDENT 3-COLUMN TWITTER + SCHOOL PORTAL DEMO */}
        {roleView === 'student' && (
          <>
            <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto pb-1">
              {studentNavItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStudentTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 ${
                    studentTab === item.id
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
              {/* Left Rail */}
              <aside className="hidden lg:block lg:col-span-3 sticky top-20 space-y-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center gap-3">
                    <AvatarBadge name={studentUser.displayName} size="lg" tone="emerald" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {studentUser.displayName}
                        </p>
                        {studentUser.verifiedTick && <VerifiedBadge />}
                      </div>
                      <p className="text-xs font-mono text-emerald-800 truncate">
                        @{studentUser.username}
                      </p>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-100 text-xs text-slate-600 space-y-0.5">
                    <p className="font-semibold text-slate-800">
                      {studentUser.currentLevel} · {studentUser.department}
                    </p>
                    <p className="truncate text-slate-500">{studentUser.academicId}</p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs tabular-nums">
                    <span className="text-slate-600">
                      <strong className="text-slate-900">{follows.length}</strong> Following
                    </span>
                    <span className="text-slate-600">
                      <strong className="text-slate-900">{classes.length}</strong> Courses
                    </span>
                  </div>
                </div>

                <nav className="bg-white border border-slate-200 rounded-xl p-2 space-y-0.5">
                  {studentNavItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setStudentTab(item.id)}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm rounded-lg transition-colors text-left ${
                        studentTab === item.id
                          ? 'bg-emerald-50 text-emerald-900 font-bold'
                          : 'text-slate-700 font-medium hover:bg-slate-50'
                      }`}
                    >
                      <span className={studentTab === item.id ? 'text-emerald-700' : 'text-slate-500'}>
                        {item.icon}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </button>
                  ))}
                </nav>
              </aside>

              {/* Center Column */}
              <section
                className={`${showStudentRightRail ? 'lg:col-span-6' : 'lg:col-span-9'} space-y-5`}
              >
                {studentTab === 'feed' && (
                  <CampusFeedPanel
                    currentUser={studentUser}
                    isAdmin={false}
                    posts={posts}
                    pages={pages}
                    follows={follows}
                    onToggleFollow={handleToggleFollow}
                    onSelectUserHandle={(handle) => {
                      setLookupInitialQuery(handle);
                      setStudentTab('people');
                    }}
                    demoHandlers={{
                      onCreatePost: handleCreatePost,
                      onToggleLike: handleToggleLike,
                      onToggleRepost: handleToggleRepost,
                      onAddComment: handleAddComment,
                      onDeletePost: handleDeletePost,
                      likedPostIds,
                      repostedPostIds,
                      commentsByPost,
                    }}
                  />
                )}

                {studentTab === 'overview' && (
                  <div className="space-y-5">
                    {liveSession?.isOpen && (
                      <div className="bg-slate-900 text-white rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div>
                          <p className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                            <KeyRound className="w-4 h-4" />
                            LIVE CLASS CHECK-IN OPEN · Demo Code: {liveCode}
                          </p>
                          <h2 className="text-lg font-semibold mt-1">
                            CPT 311 — {liveSession.topic}
                          </h2>
                          <p className="text-xs text-slate-300 mt-0.5 tabular-nums">
                            {liveSession.venue} · Window closes in{' '}
                            {Math.floor(remainingSeconds / 60)}:
                            {String(remainingSeconds % 60).padStart(2, '0')}
                          </p>
                        </div>
                        {studentCheckedIn ? (
                          <div className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-300">
                            <CheckCircle2 className="w-5 h-5" />
                            Checked Into Class
                          </div>
                        ) : (
                          <form onSubmit={handleStudentCheckIn} className="flex gap-2">
                            <input
                              type="text"
                              value={studentCodeInput}
                              onChange={(e) => setStudentCodeInput(e.target.value)}
                              placeholder={`Enter ${liveCode}`}
                              className="px-3.5 py-2 text-sm bg-slate-950 border border-slate-600 rounded-lg text-white font-mono w-32"
                            />
                            <button
                              type="submit"
                              className="px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 rounded-lg whitespace-nowrap"
                            >
                              Check In
                            </button>
                          </form>
                        )}
                      </div>
                    )}

                    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                        <h3 className="text-base font-semibold text-slate-900">Upcoming Lectures</h3>
                        <span className="text-xs text-slate-500 tabular-nums">
                          {sessions.length} sessions
                        </span>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {sessions.map((s) => {
                          const cls = classes.find((c) => c.id === s.classId);
                          return (
                            <div key={s.id} className="p-4 flex items-center justify-between gap-4">
                              <div>
                                <p className="text-sm font-semibold text-slate-900">
                                  {cls?.code} — {s.topic}
                                </p>
                                <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                                  {s.date} · {s.startTime}–{s.endTime} · {s.venue}
                                </p>
                              </div>
                              {s.meetLink && (
                                <a
                                  href={s.meetLink}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 rounded-md"
                                >
                                  <Video className="w-3.5 h-3.5" />
                                  Meet
                                </a>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                        <h3 className="text-base font-semibold text-slate-900">
                          Assignment Tracker
                        </h3>
                        <span className="text-xs text-slate-500 tabular-nums">
                          {assignments.length} active
                        </span>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {assignments.map((a) => {
                          const done = submittedAssignIds.has(a.id);
                          return (
                            <div key={a.id} className="p-4 flex items-center justify-between gap-4">
                              <div>
                                <p className="text-sm font-semibold text-slate-900">
                                  {a.classCode} · {a.title}
                                </p>
                                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                                  Due {new Date(a.dueDateTime).toLocaleString()} · Max {a.maxScore}{' '}
                                  pts
                                </p>
                              </div>
                              {done ? (
                                <span className="text-xs font-semibold text-emerald-700">
                                  Submitted
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSubmittedAssignIds((prev) => new Set(prev).add(a.id));
                                    setBannerMsg(`Submitted "${a.title}" in Demo Mode.`);
                                  }}
                                  className="px-3 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-md hover:bg-emerald-800 whitespace-nowrap"
                                >
                                  Submit Work
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {studentTab === 'events' && (
                  <EventsTutorialsPanel
                    currentUser={studentUser}
                    isAdmin={false}
                    events={events}
                    rsvpEventIds={rsvpEventIds}
                    demoHandlers={{
                      onCreateEvent: handleCreateEvent,
                      onToggleRsvp: handleToggleRsvp,
                    }}
                  />
                )}

                {studentTab === 'chats' && (
                  <WhatsAppChatHub
                    currentUser={studentUser}
                    isAdmin={false}
                    classes={classes}
                    directoryUsers={directoryUsers}
                    dmThreads={activeDmThreads}
                    initialPeerToMessage={peerToMessage}
                    onClearInitialPeer={() => setPeerToMessage(null)}
                    demoMode={{
                      messagesByClass,
                      dmMessagesByThread,
                      onSendClassMessage: handleSendClassMessage,
                      onToggleBroadcast: handleToggleBroadcast,
                      onSendDirectMessage: handleSendDirectMessage,
                    }}
                  />
                )}

                {studentTab === 'pages' && (
                  <CampusPagesPanel
                    currentUser={studentUser}
                    isAdmin={false}
                    pages={pages}
                    follows={follows}
                    onToggleFollow={handleToggleFollow}
                    demoHandlers={{
                      onRequestPage: handleRequestPage,
                    }}
                  />
                )}

                {studentTab === 'people' && (
                  <PeerDirectoryPanel
                    currentUser={studentUser}
                    users={directoryUsers}
                    follows={follows}
                    initialQuery={lookupInitialQuery}
                    onToggleFollow={handleToggleFollow}
                    onStartDirectChat={(peer) => {
                      setPeerToMessage(peer);
                      setStudentTab('chats');
                    }}
                  />
                )}

                {studentTab === 'results' && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
                      <div className="px-6 py-4 border-b border-slate-200">
                        <h3 className="text-base font-semibold text-slate-900">Published Results</h3>
                      </div>
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                            <th className="py-3 px-6">Assessment</th>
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
                                <p className="text-xs text-slate-500">{g.feedback}</p>
                              </td>
                              <td className="py-3.5 px-4 text-xs uppercase text-slate-500">
                                {g.assessmentType}
                              </td>
                              <td className="py-3.5 px-6 text-right font-mono tabular-nums font-semibold">
                                {g.score}/{g.maxScore}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
                      <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                        <h3 className="text-base font-semibold text-slate-900">Academic Alerts</h3>
                        <Bell className="w-4 h-4 text-slate-400" />
                      </div>
                      <div className="divide-y divide-slate-100">
                        {notifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() =>
                              setNotifications((prev) =>
                                prev.map((item) => (item.id === n.id ? { ...item, read: true } : item))
                              )
                            }
                            className={`w-full text-left p-4 ${
                              n.read ? 'bg-white' : 'bg-emerald-50/50'
                            }`}
                          >
                            <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                            <p className="text-xs text-slate-600 mt-1">{n.body}</p>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {studentTab === 'level' && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                      <div className="flex items-center gap-2 text-emerald-800">
                        <GraduationCap className="w-5 h-5" />
                        <h3 className="text-base font-semibold text-slate-900">Academic Standing</h3>
                      </div>
                      <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                        <p className="text-xs text-slate-500">Current Level</p>
                        <p className="text-2xl font-bold text-slate-900 font-display mt-1">
                          {studentUser.currentLevel}
                        </p>
                        <p className="text-xs text-slate-600 mt-1">
                          {studentUser.school} · {studentUser.department}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleAdvanceLevel}
                        disabled={studentUser.currentLevel === 'Postgraduate'}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50"
                      >
                        <ArrowUpRight className="w-4 h-4" />
                        Promote to Next Level
                      </button>
                    </div>

                    <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
                      <div className="px-6 py-4 border-b border-slate-200">
                        <h3 className="text-base font-semibold text-slate-900">
                          Progression History
                        </h3>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {levelHistory.map((h) => (
                          <div key={h.id} className="p-4 flex items-center justify-between">
                            <div>
                              <p className="text-sm font-semibold text-slate-900">
                                {h.fromLevel} → {h.toLevel}
                              </p>
                              <p className="text-xs text-slate-500">{h.academicTerm}</p>
                            </div>
                            <span className="text-xs text-slate-500 tabular-nums">
                              {h.recordedAt?.toDate().toLocaleDateString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </section>

              {/* Right Rail */}
              {showStudentRightRail && (
                <aside className="lg:col-span-3 space-y-5 lg:sticky lg:top-20">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setLookupInitialQuery(quickSearch);
                      setStudentTab('people');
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

                  {liveSession?.isOpen && (
                    <div className="bg-slate-900 text-white rounded-xl p-4 space-y-2.5">
                      <p className="text-[11px] font-semibold text-emerald-300 flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5" />
                        LIVE CHECK-IN · Code {liveCode}
                      </p>
                      <p className="text-sm font-bold leading-snug">
                        CPT 311 — {liveSession.topic}
                      </p>
                      <p className="text-xs text-slate-300 tabular-nums">
                        {studentCheckedIn ? 'Checked in for today.' : 'Enter code in Schedule & Check-In.'}
                      </p>
                      {!studentCheckedIn && (
                        <button
                          type="button"
                          onClick={() => setStudentTab('overview')}
                          className="w-full py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 rounded-lg"
                        >
                          Enter Code {liveCode}
                        </button>
                      )}
                    </div>
                  )}

                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">Featured Campus Pages</h3>
                      <button
                        type="button"
                        onClick={() => setStudentTab('pages')}
                        className="text-xs font-semibold text-emerald-800 hover:underline"
                      >
                        See all
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {approvedPages.slice(0, 4).map((pg) => {
                        const isFollowing = followedPageIds.has(pg.id);
                        return (
                          <div key={pg.id} className="p-3.5 flex items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <AvatarBadge name={pg.name} src={pg.avatarUrl} size="sm" tone="violet" />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1">
                                  <p className="text-xs font-bold text-slate-900 truncate">
                                    {pg.name}
                                  </p>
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
                                  <UserCheck className="w-3 h-3" /> Following
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1">
                                  <UserPlus className="w-3 h-3" /> Follow
                                </span>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </aside>
              )}
            </div>
          </>
        )}

        {/* STAFF 3-COLUMN TWITTER + LECTURER DEMO */}
        {roleView === 'staff' && (
          <>
            <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto pb-1">
              {staffNavItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStaffTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 ${
                    staffTab === item.id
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
              {/* Left Rail */}
              <aside className="hidden lg:block lg:col-span-3 sticky top-20 space-y-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center gap-3">
                    <AvatarBadge name={DEMO_STAFF_USER.displayName} size="lg" tone="emerald" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {DEMO_STAFF_USER.displayName}
                        </p>
                        <VerifiedBadge title="Verified FUTMINNA Lecturer" />
                      </div>
                      <p className="text-xs font-mono text-emerald-800 truncate">
                        @{DEMO_STAFF_USER.username}
                      </p>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-100 text-xs text-slate-600 space-y-0.5">
                    <p className="font-semibold text-slate-800">
                      Lecturer · {DEMO_STAFF_USER.department}
                    </p>
                    <p className="truncate text-slate-500">{DEMO_STAFF_USER.academicId}</p>
                  </div>
                </div>

                <nav className="bg-white border border-slate-200 rounded-xl p-2 space-y-0.5">
                  {staffNavItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setStaffTab(item.id)}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm rounded-lg transition-colors text-left ${
                        staffTab === item.id
                          ? 'bg-emerald-50 text-emerald-900 font-bold'
                          : 'text-slate-700 font-medium hover:bg-slate-50'
                      }`}
                    >
                      <span className={staffTab === item.id ? 'text-emerald-700' : 'text-slate-500'}>
                        {item.icon}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </button>
                  ))}
                </nav>
              </aside>

              {/* Center Column */}
              <section
                className={`${showStaffRightRail ? 'lg:col-span-6' : 'lg:col-span-9'} space-y-5`}
              >
                {staffTab === 'feed' && (
                  <CampusFeedPanel
                    currentUser={DEMO_STAFF_USER}
                    isAdmin={false}
                    posts={posts}
                    pages={pages}
                    follows={follows}
                    onToggleFollow={handleToggleFollow}
                    onSelectUserHandle={(handle) => {
                      setLookupInitialQuery(handle);
                      setStaffTab('people');
                    }}
                    demoHandlers={{
                      onCreatePost: handleCreatePost,
                      onToggleLike: handleToggleLike,
                      onToggleRepost: handleToggleRepost,
                      onAddComment: handleAddComment,
                      onDeletePost: handleDeletePost,
                      likedPostIds,
                      repostedPostIds,
                      commentsByPost,
                    }}
                  />
                )}

                {staffTab === 'checkin' && liveSession && (
                  <div className="space-y-5">
                    <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                      <h2 className="text-base font-semibold text-slate-900">
                        CPT 311 — {liveSession.topic}
                      </h2>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const next = generateFourDigitCode();
                            setLiveCode(next);
                            setSessions((prev) =>
                              prev.map((s) =>
                                s.id === liveSession.id
                                  ? {
                                      ...s,
                                      isOpen: true,
                                      expiresAt: Timestamp.fromMillis(Date.now() + 15 * 60 * 1000),
                                    }
                                  : s
                              )
                            );
                            setBannerMsg(`New 4-digit check-in code generated: ${next}`);
                          }}
                          className="flex-1 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                        >
                          Generate New 4-Digit Code
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSessions((prev) =>
                              prev.map((s) =>
                                s.id === liveSession.id ? { ...s, isOpen: !s.isOpen } : s
                              )
                            )
                          }
                          className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg"
                        >
                          {liveSession.isOpen ? 'Close Window' : 'Reopen'}
                        </button>
                      </div>

                      {liveSession.isOpen && (
                        <div className="p-6 rounded-xl bg-slate-900 text-white text-center space-y-3">
                          <p className="text-xs text-emerald-300 font-mono tabular-nums">
                            EXPIRES IN {Math.floor(remainingSeconds / 60)}:
                            {String(remainingSeconds % 60).padStart(2, '0')}
                          </p>
                          <p className="text-5xl font-bold font-mono tracking-[0.25em] tabular-nums">
                            {liveCode}
                          </p>
                          <div className="inline-block p-3 bg-white rounded-xl">
                            <QRCodeSVG
                              value={`skoolgrid-checkin:${liveSession.classId}:${liveSession.id}:${liveCode}`}
                              size={140}
                            />
                          </div>
                          <p className="text-xs text-slate-300 flex items-center justify-center gap-1">
                            <QrCode className="w-3.5 h-3.5" />
                            Switch to Student Demo to check in using {liveCode}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                      <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                        <h3 className="text-base font-semibold text-slate-900">
                          Live Attendance Roster
                        </h3>
                        <span className="text-sm font-semibold text-emerald-800 tabular-nums">
                          {attendance.length} checked in
                        </span>
                      </div>
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                            <th className="py-3 px-6">Student</th>
                            <th className="py-3 px-4">Matric No.</th>
                            <th className="py-3 px-6 text-right">Time</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                          {attendance.map((a) => (
                            <tr key={a.uid}>
                              <td className="py-3 px-6 font-medium text-slate-900">
                                {a.studentName}
                              </td>
                              <td className="py-3 px-4 font-mono text-xs text-slate-600">
                                {a.academicId}
                              </td>
                              <td className="py-3 px-6 text-right text-xs text-slate-500 tabular-nums">
                                {a.checkedInAt?.toDate().toLocaleTimeString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {staffTab === 'schedule' && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <form
                      onSubmit={handleCreateDemoCourse}
                      className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                    >
                      <h2 className="text-base font-semibold text-slate-900">Create Demo Course</h2>
                      <div className="grid grid-cols-2 gap-3">
                        <input
                          type="text"
                          required
                          value={newCourseCode}
                          onChange={(e) => setNewCourseCode(e.target.value)}
                          placeholder="Code (e.g. CPT 321)"
                          className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                        <input
                          type="text"
                          value={newCourseVenue}
                          onChange={(e) => setNewCourseVenue(e.target.value)}
                          placeholder="Hall (e.g. SICT Lab 1)"
                          className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <input
                        type="text"
                        required
                        value={newCourseTitle}
                        onChange={(e) => setNewCourseTitle(e.target.value)}
                        placeholder="Course Title"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 rounded-lg"
                      >
                        <Plus className="w-4 h-4" />
                        Add Course
                      </button>
                    </form>

                    <form
                      onSubmit={handleScheduleDemoSession}
                      className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                    >
                      <h2 className="text-base font-semibold text-slate-900">
                        Schedule Lecture for {activeClass.code}
                      </h2>
                      <input
                        type="text"
                        required
                        value={newSessTopic}
                        onChange={(e) => setNewSessTopic(e.target.value)}
                        placeholder="Lecture Topic"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg"
                      >
                        <CalendarPlus className="w-4 h-4" />
                        Schedule & Notify Students
                      </button>
                    </form>
                  </div>
                )}

                {staffTab === 'chats' && (
                  <WhatsAppChatHub
                    currentUser={DEMO_STAFF_USER}
                    isAdmin={false}
                    classes={classes}
                    directoryUsers={directoryUsers}
                    dmThreads={activeDmThreads}
                    initialPeerToMessage={peerToMessage}
                    onClearInitialPeer={() => setPeerToMessage(null)}
                    demoMode={{
                      messagesByClass,
                      dmMessagesByThread,
                      onSendClassMessage: handleSendClassMessage,
                      onToggleBroadcast: handleToggleBroadcast,
                      onSendDirectMessage: handleSendDirectMessage,
                    }}
                  />
                )}

                {staffTab === 'events' && (
                  <EventsTutorialsPanel
                    currentUser={DEMO_STAFF_USER}
                    isAdmin={false}
                    events={events}
                    rsvpEventIds={rsvpEventIds}
                    demoHandlers={{
                      onCreateEvent: handleCreateEvent,
                      onToggleRsvp: handleToggleRsvp,
                    }}
                  />
                )}

                {staffTab === 'pages' && (
                  <CampusPagesPanel
                    currentUser={DEMO_STAFF_USER}
                    isAdmin={false}
                    pages={pages}
                    follows={follows}
                    onToggleFollow={handleToggleFollow}
                    demoHandlers={{
                      onRequestPage: handleRequestPage,
                    }}
                  />
                )}

                {staffTab === 'people' && (
                  <PeerDirectoryPanel
                    currentUser={DEMO_STAFF_USER}
                    users={directoryUsers}
                    follows={follows}
                    initialQuery={lookupInitialQuery}
                    onToggleFollow={handleToggleFollow}
                    onStartDirectChat={(peer) => {
                      setPeerToMessage(peer);
                      setStaffTab('chats');
                    }}
                  />
                )}

                {staffTab === 'grading' && (
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-200">
                      <h3 className="text-base font-semibold text-slate-900">
                        Gradebook & Parent Gmail Alerts
                      </h3>
                    </div>
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-6">Student</th>
                          <th className="py-3 px-4">Course & Assessment</th>
                          <th className="py-3 px-4 text-right">Score</th>
                          <th className="py-3 px-6 text-right">Parent Alert</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {grades.map((g) => (
                          <tr key={g.id}>
                            <td className="py-3.5 px-6 font-medium text-slate-900">
                              {g.studentName}
                            </td>
                            <td className="py-3.5 px-4">
                              {g.classCode} — {g.title}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold">
                              {g.score}/{g.maxScore}
                            </td>
                            <td className="py-3.5 px-6 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setGrades((prev) =>
                                    prev.map((item) =>
                                      item.id === g.id ? { ...item, parentNotified: true } : item
                                    )
                                  );
                                  setBannerMsg(
                                    `Simulated parent Gmail notification dispatched for ${g.studentName} (${g.classCode}: ${g.score}/${g.maxScore}).`
                                  );
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-50"
                              >
                                <Mail className="w-3.5 h-3.5 text-emerald-700" />
                                {g.parentNotified ? 'Alert Delivered' : 'Send Parent Alert'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Right Rail */}
              {showStaffRightRail && (
                <aside className="lg:col-span-3 space-y-5 lg:sticky lg:top-20">
                  <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
                    <h3 className="text-sm font-bold text-slate-900">Teaching Summary</h3>
                    <div className="text-xs text-slate-600 space-y-1.5 tabular-nums">
                      <p className="flex justify-between">
                        <span>Active Courses</span>
                        <strong className="text-slate-900">{classes.length}</strong>
                      </p>
                      <p className="flex justify-between">
                        <span>Checked-In Students</span>
                        <strong className="text-emerald-800">{attendance.length}</strong>
                      </p>
                      <p className="flex justify-between">
                        <span>Campus Events Live</span>
                        <strong className="text-slate-900">{events.length}</strong>
                      </p>
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">Campus Pages</h3>
                      <BookOpen className="w-4 h-4 text-slate-400" />
                    </div>
                    <div className="divide-y divide-slate-100">
                      {approvedPages.slice(0, 3).map((pg) => (
                        <div key={pg.id} className="p-3.5 flex items-center gap-2.5">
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
                      ))}
                    </div>
                  </div>
                </aside>
              )}
            </div>
          </>
        )}

        {/* ADMIN GOVERNANCE DEMO */}
        {roleView === 'admin' && (
          <div className="space-y-6">
            <div className="bg-slate-900 text-white rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Lock className="w-5 h-5 text-emerald-300 shrink-0" />
                <div>
                  <p className="text-sm font-semibold">
                    Restricted Admin Mode (Live Visibility Rule)
                  </p>
                  <p className="text-xs text-slate-300 mt-0.5">
                    In the live portal, the Admin Portal button is hidden from all non-admins and visible ONLY to{' '}
                    <span className="font-mono text-emerald-300">enyiadiubt251133@st.futminna.edu.ng</span>{' '}
                    plus delegated admins he adds, unlocked with their account password.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Admin Governance (Demo)</h1>
                <p className="text-sm text-slate-500 mt-0.5 tabular-nums">
                  {pendingStaff.length} pending staff · {pendingPages.length} pending pages ·{' '}
                  {demoAdmins.length} authorized admins
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
                {(
                  [
                    { id: 'pages', label: `Page Approvals (${pendingPages.length})` },
                    { id: 'approvals', label: `Staff Queue (${pendingStaff.length})` },
                    { id: 'users', label: 'Users & Purple Ticks' },
                    { id: 'admins', label: `Admins (${demoAdmins.length})` },
                    { id: 'domains', label: 'Domains' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setAdminTab(t.id)}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 ${
                      adminTab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {adminTab === 'pages' && (
              <div className="space-y-4">
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-200">
                    <h2 className="text-base font-semibold text-slate-900">
                      Student Campus Page Requests
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Approve student-created pages like SICT Cloud Guild and manage purple verification ticks for Campus Wave and FUTMINNA IEEE.
                    </p>
                  </div>
                  {pendingPages.length === 0 ? (
                    <p className="p-8 text-center text-sm text-slate-500">
                      No pending page requests. Submit one in Student Demo → Campus Pages!
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {pendingPages.map((pg) => (
                        <div
                          key={pg.id}
                          className="p-5 flex flex-wrap items-center justify-between gap-4"
                        >
                          <div className="max-w-xl">
                            <p className="text-sm font-bold text-slate-900">
                              {pg.name}{' '}
                              <span className="font-mono text-xs text-emerald-800">
                                @{pg.handle}
                              </span>
                            </p>
                            <p className="text-xs text-slate-600 mt-1">{pg.description}</p>
                            <p className="text-[11px] text-slate-500 mt-1">
                              Requested by {pg.ownerName} (@{pg.ownerHandle}) · {pg.category}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setPages((prev) =>
                                  prev.map((item) =>
                                    item.id === pg.id ? { ...item, status: 'approved' } : item
                                  )
                                );
                                setBannerMsg(`Approved Campus Page "${pg.name}".`);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPages((prev) =>
                                  prev.map((item) =>
                                    item.id === pg.id
                                      ? { ...item, status: 'approved', verifiedTick: true }
                                      : item
                                  )
                                );
                                setBannerMsg(
                                  `Approved "${pg.name}" with Purple Verification Tick.`
                                );
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-violet-700 rounded-lg"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              Approve + Purple Tick
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPages((prev) =>
                                  prev.map((item) =>
                                    item.id === pg.id ? { ...item, status: 'rejected' } : item
                                  )
                                );
                                setBannerMsg(`Rejected Campus Page "${pg.name}".`);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-rose-700 border border-rose-200 rounded-lg"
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
                  <div className="px-6 py-4 border-b border-slate-200">
                    <h2 className="text-base font-semibold text-slate-900">
                      Approved Pages & Purple Tick Controls
                    </h2>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {approvedPages.map((pg) => (
                      <div key={pg.id} className="p-4 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <AvatarBadge name={pg.name} src={pg.avatarUrl} size="md" tone="violet" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <span className="text-sm font-bold text-slate-900 truncate">
                                {pg.name}
                              </span>
                              {pg.verifiedTick && <VerifiedBadge />}
                            </div>
                            <p className="text-xs font-mono text-slate-500">
                              @{pg.handle} · {pg.followersCount} followers
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setPages((prev) =>
                              prev.map((item) =>
                                item.id === pg.id
                                  ? { ...item, verifiedTick: !item.verifiedTick }
                                  : item
                              )
                            )
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                            pg.verifiedTick
                              ? 'bg-violet-50 border-violet-300 text-violet-900'
                              : 'bg-white border-slate-300 text-slate-700'
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5 text-violet-600" />
                          {pg.verifiedTick ? 'Revoke Purple Tick' : 'Grant Purple Tick'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {adminTab === 'approvals' && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200">
                  <h2 className="text-base font-semibold text-slate-900">
                    Pending Lecturer Verifications
                  </h2>
                </div>
                {pendingStaff.length === 0 ? (
                  <p className="p-10 text-center text-sm text-slate-500">
                    All pending staff accounts have been verified.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {pendingStaff.map((u) => (
                      <div key={u.uid} className="p-5 flex items-center justify-between gap-4">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{u.displayName}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            @{u.username} · {u.school} · {u.department} · {u.academicId}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setDirectoryUsers((prev) =>
                              prev.map((item) =>
                                item.uid === u.uid
                                  ? { ...item, verified: true, verifiedTick: true }
                                  : item
                              )
                            );
                            setBannerMsg(`Verified ${u.displayName} as Lecturer.`);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Approve Lecturer
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {adminTab === 'users' && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200">
                  <h2 className="text-base font-semibold text-slate-900">
                    User Directory & Purple Verification Badges
                  </h2>
                </div>
                <div className="divide-y divide-slate-100">
                  {directoryUsers.map((u) => (
                    <div key={u.uid} className="p-4 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-1">
                          <p className="text-sm font-semibold text-slate-900">{u.displayName}</p>
                          {u.verifiedTick && <VerifiedBadge />}
                        </div>
                        <p className="text-xs text-slate-500">
                          @{u.username} · {u.role.toUpperCase()} ·{' '}
                          {u.currentLevel ? `${u.currentLevel} · ` : ''}
                          {u.department} ·{' '}
                          {u.suspended
                            ? 'Suspended'
                            : u.muted
                            ? 'Muted'
                            : u.verified
                            ? 'Active'
                            : 'Pending'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setDirectoryUsers((prev) =>
                              prev.map((item) =>
                                item.uid === u.uid
                                  ? { ...item, verifiedTick: !item.verifiedTick }
                                  : item
                              )
                            )
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border ${
                            u.verifiedTick
                              ? 'bg-violet-50 border-violet-300 text-violet-900 font-semibold'
                              : 'border-slate-300 text-slate-700'
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5 text-violet-600" />
                          {u.verifiedTick ? 'Revoke Tick' : 'Purple Tick'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDirectoryUsers((prev) =>
                              prev.map((item) =>
                                item.uid === u.uid ? { ...item, muted: !item.muted } : item
                              )
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-slate-300 rounded-md"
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
                          onClick={() =>
                            setDirectoryUsers((prev) =>
                              prev.map((item) =>
                                item.uid === u.uid ? { ...item, suspended: !item.suspended } : item
                              )
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-slate-300 rounded-md"
                        >
                          <UserX className="w-3.5 h-3.5 text-rose-700" />
                          {u.suspended ? 'Restore' : 'Suspend'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {adminTab === 'admins' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <form
                  onSubmit={handleAddDemoAdmin}
                  className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                >
                  <div className="flex items-center gap-2 text-emerald-800">
                    <ShieldCheck className="w-5 h-5" />
                    <h2 className="text-base font-semibold text-slate-900">
                      Grant Admin Access by Email
                    </h2>
                  </div>
                  <p className="text-xs text-slate-500">
                    Added school emails immediately see the Admin Portal button and verify access with their password.
                  </p>
                  <input
                    type="email"
                    required
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    placeholder="colleague@st.futminna.edu.ng"
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <input
                    type="text"
                    value={newAdminName}
                    onChange={(e) => setNewAdminName(e.target.value)}
                    placeholder="Display Name (optional)"
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="w-full py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                  >
                    Add Delegated Admin
                  </button>
                </form>

                <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-200">
                    <h2 className="text-base font-semibold text-slate-900">
                      Authorized SKOOL GRID Admins
                    </h2>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {demoAdmins.map((adm) => (
                      <div key={adm.uid} className="p-4 flex items-center justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-semibold text-slate-900">{adm.displayName}</p>
                            <VerifiedBadge />
                          </div>
                          <p className="text-xs font-mono text-slate-500 mt-0.5">{adm.email}</p>
                        </div>
                        {adm.isSuper ? (
                          <span className="text-xs font-semibold text-violet-800">Super Admin</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setDemoAdmins((prev) => prev.filter((item) => item.uid !== adm.uid))
                            }
                            className="px-2.5 py-1 text-xs text-rose-700 border border-rose-200 rounded-md hover:bg-rose-50"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {adminTab === 'domains' && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 max-w-2xl">
                <div className="flex items-center gap-2 text-emerald-800">
                  <ShieldCheck className="w-5 h-5" />
                  <h2 className="text-base font-semibold text-slate-900">
                    School Email Domain Policy
                  </h2>
                </div>
                <input
                  type="text"
                  value={domainsInput}
                  onChange={(e) => setDomainsInput(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
                <button
                  type="button"
                  onClick={() => {
                    const list = domainsInput
                      .split(',')
                      .map((d) => d.trim().toLowerCase())
                      .filter(Boolean);
                    setSettings((prev) => ({ ...prev, approvedDomains: list }));
                    setBannerMsg(`Updated approved school domains: ${list.join(', ')}`);
                  }}
                  className="px-4 py-2 text-sm font-semibold text-white bg-emerald-700 rounded-lg"
                >
                  Update Domain Allowlist
                </button>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
