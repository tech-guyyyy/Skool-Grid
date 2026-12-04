import React, { useEffect, useState } from 'react';
import { Timestamp } from 'firebase/firestore';
import {
  ArrowUpRight,
  Bell,
  CalendarPlus,
  Check,
  CheckCircle2,
  GraduationCap,
  KeyRound,
  Lock,
  Mail,
  Pin,
  Plus,
  QrCode,
  Send,
  ShieldCheck,
  Trash2,
  Unlock,
  UserX,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  DEMO_ASSIGNMENTS,
  DEMO_ATTENDANCE,
  DEMO_CHECKIN_CODE,
  DEMO_CLASSES,
  DEMO_DIRECTORY_USERS,
  DEMO_GRADES,
  DEMO_LEVEL_HISTORY,
  DEMO_MESSAGES,
  DEMO_NOTIFICATIONS,
  DEMO_SESSIONS,
  DEMO_SETTINGS,
  DEMO_STAFF_USER,
  DEMO_STUDENT_USER,
} from '../data/demoSimulationData';
import {
  AppNotification,
  Assignment,
  ChannelMessage,
  ClassSession,
  CourseClass,
  GradeRecord,
  LevelProgressionEntry,
  SchoolSettings,
  SessionAttendance,
  UserProfile,
} from '../types/skoolgrid';
import { generateFourDigitCode } from '../utils/crypto';
import { ACADEMIC_LEVELS } from '../utils/validation';

type DemoRoleView = 'student' | 'staff' | 'admin';

interface DemoWorkspaceProps {
  onExitDemo: () => void;
}

export const DemoWorkspace: React.FC<DemoWorkspaceProps> = ({ onExitDemo }) => {
  const [roleView, setRoleView] = useState<DemoRoleView>('student');
  const [studentTab, setStudentTab] = useState<'overview' | 'channels' | 'results' | 'level'>('overview');
  const [staffTab, setStaffTab] = useState<'schedule' | 'checkin' | 'channels' | 'grading'>('checkin');
  const [adminTab, setAdminTab] = useState<'approvals' | 'users' | 'domains'>('approvals');

  // Shared Simulated State across Student, Staff, and Admin views
  const [settings, setSettings] = useState<SchoolSettings>(DEMO_SETTINGS);
  const [directoryUsers, setDirectoryUsers] = useState<UserProfile[]>(DEMO_DIRECTORY_USERS);
  const [studentUser, setStudentUser] = useState<UserProfile>(DEMO_STUDENT_USER);
  const [classes, setClasses] = useState<CourseClass[]>(DEMO_CLASSES);
  const [messagesByClass, setMessagesByClass] = useState<Record<string, ChannelMessage[]>>(DEMO_MESSAGES);
  const [selectedClassId, setSelectedClassId] = useState<string>(DEMO_CLASSES[0].id);
  const [sessions, setSessions] = useState<ClassSession[]>(DEMO_SESSIONS);
  const [liveCode, setLiveCode] = useState<string>(DEMO_CHECKIN_CODE);
  const [attendance, setAttendance] = useState<SessionAttendance[]>(DEMO_ATTENDANCE);
  const [assignments, setAssignments] = useState<Assignment[]>(DEMO_ASSIGNMENTS);
  const [submittedAssignIds, setSubmittedAssignIds] = useState<Set<string>>(new Set());
  const [grades, setGrades] = useState<GradeRecord[]>(DEMO_GRADES);
  const [notifications, setNotifications] = useState<AppNotification[]>(DEMO_NOTIFICATIONS);
  const [levelHistory, setLevelHistory] = useState<LevelProgressionEntry[]>(DEMO_LEVEL_HISTORY);

  // Interactive Form States
  const [studentCodeInput, setStudentCodeInput] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [staffPostType, setStaffPostType] = useState<'chat' | 'announcement' | 'material'>('chat');
  const [newCourseCode, setNewCourseCode] = useState('');
  const [newCourseTitle, setNewCourseTitle] = useState('');
  const [newCourseVenue, setNewCourseVenue] = useState('');
  const [newSessTopic, setNewSessTopic] = useState('');
  const [domainsInput, setDomainsInput] = useState(DEMO_SETTINGS.approvedDomains.join(', '));
  const [bannerMsg, setBannerMsg] = useState<string | null>(
    'Interactive Demo Sandbox active — changes sync live across Student, Staff, and Admin views.'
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
    setStudentCodeInput('');
    setBannerMsg('Demo state reset to initial FUTMINNA sample dataset.');
  };

  const activeClass = classes.find((c) => c.id === selectedClassId) || classes[0];
  const channelMessages = messagesByClass[activeClass.id] || [];
  const liveSession = sessions.find((s) => s.isOpen) || sessions[0];
  const studentCheckedIn = attendance.some(
    (a) => a.sessionId === liveSession?.id && a.uid === studentUser.uid
  );

  const remainingSeconds =
    liveSession?.isOpen && liveSession.expiresAt
      ? Math.max(0, Math.floor((liveSession.expiresAt.toMillis() - nowMs) / 1000))
      : 0;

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

  const handleSendMessage = (e: React.FormEvent, asRole: 'student' | 'staff') => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    if (asRole === 'student' && (activeClass.broadcastOnly || studentUser.muted || studentUser.suspended)) {
      return;
    }

    const msg: ChannelMessage = {
      id: `demo-msg-${Date.now()}`,
      classId: activeClass.id,
      senderId: asRole === 'staff' ? DEMO_STAFF_USER.uid : studentUser.uid,
      senderName: asRole === 'staff' ? DEMO_STAFF_USER.displayName : studentUser.displayName,
      senderRole: asRole,
      text: chatInput.trim(),
      type: asRole === 'staff' ? staffPostType : 'chat',
      attachmentKind: 'none',
      pinned: false,
      createdAt: Timestamp.now(),
    };

    setMessagesByClass((prev) => ({
      ...prev,
      [activeClass.id]: [...(prev[activeClass.id] || []), msg],
    }));
    setChatInput('');
  };

  const handleToggleBroadcast = (classId: string) => {
    setClasses((prev) =>
      prev.map((c) => (c.id === classId ? { ...c, broadcastOnly: !c.broadcastOnly } : c))
    );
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
          text: `Course channel created for ${created.code} — ${created.title}.`,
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
    setBannerMsg(`Created course ${created.code} and opened its class channel.`);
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

  const pendingStaff = directoryUsers.filter((u) => u.role === 'staff' && !u.verified);
  const unreadNotifs = notifications.filter((n) => !n.read).length;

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

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-6 py-8 space-y-6">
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

        {/* STUDENT DEMO VIEW */}
        {roleView === 'student' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Student Workspace (Demo)</h1>
                <p className="text-sm text-slate-500 mt-0.5">
                  {studentUser.displayName} · {studentUser.currentLevel} ·{' '}
                  {studentUser.department} · {studentUser.academicId}
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
                {(
                  [
                    { id: 'overview', label: 'Schedule & Check-In' },
                    { id: 'channels', label: 'Class Channels' },
                    { id: 'results', label: `Results & Feed (${unreadNotifs})` },
                    { id: 'level', label: 'Level Tracker' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setStudentTab(t.id)}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 ${
                      studentTab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {studentTab === 'overview' && (
              <div className="space-y-6">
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
                          className="px-3.5 py-2 text-sm bg-slate-950 border border-slate-600 rounded-lg text-white font-mono w-36"
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 rounded-lg whitespace-nowrap"
                        >
                          Check Into Class
                        </button>
                      </form>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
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
                    <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                      <h3 className="text-base font-semibold text-slate-900">Assignment Tracker</h3>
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
                                Due {new Date(a.dueDateTime).toLocaleString()} · Max {a.maxScore} pts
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
              </div>
            )}

            {studentTab === 'channels' && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[520px]">
                <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/70 divide-y divide-slate-200/70">
                  {classes.map((cls) => (
                    <button
                      key={cls.id}
                      type="button"
                      onClick={() => setSelectedClassId(cls.id)}
                      className={`w-full text-left p-4 transition-colors ${
                        cls.id === activeClass.id ? 'bg-emerald-50/80' : 'hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-slate-900">{cls.code}</span>
                        <span className="text-xs text-slate-500">
                          {cls.broadcastOnly ? 'Broadcast' : 'Open Chat'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5 truncate">{cls.title}</p>
                    </button>
                  ))}
                </aside>
                <section className="lg:col-span-8 flex flex-col">
                  <div className="px-5 py-4 border-b border-slate-200">
                    <h3 className="text-base font-semibold text-slate-900">
                      {activeClass.code} — {activeClass.title}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {activeClass.lecturerName} ·{' '}
                      {activeClass.broadcastOnly ? 'Broadcast Only' : 'Open Discussion'}
                    </p>
                  </div>
                  <div className="flex-1 p-5 space-y-3 bg-slate-50/40 overflow-y-auto max-h-[360px]">
                    {channelMessages.map((m) => (
                      <div
                        key={m.id}
                        className={`flex flex-col ${
                          m.senderId === studentUser.uid ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div
                          className={`max-w-[82%] rounded-xl px-4 py-3 border ${
                            m.type === 'announcement'
                              ? 'bg-emerald-50 border-emerald-200 text-slate-900'
                              : m.senderId === studentUser.uid
                              ? 'bg-slate-900 border-slate-900 text-white'
                              : 'bg-white border-slate-200 text-slate-900'
                          }`}
                        >
                          <p className="text-xs font-semibold text-emerald-800 mb-1">
                            {m.senderName} · {m.senderRole === 'staff' ? 'Lecturer' : 'Student'}
                          </p>
                          <p className="text-sm">{m.text}</p>
                          {m.attachmentTitle && (
                            <p className="text-xs mt-2 pt-2 border-t border-slate-200 font-medium text-emerald-800">
                              Attached: {m.attachmentTitle}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="p-4 border-t border-slate-200">
                    {activeClass.broadcastOnly ? (
                      <p className="text-xs text-slate-500 text-center py-1">
                        Broadcast Only enabled — toggle it in Staff Demo to allow student replies.
                      </p>
                    ) : (
                      <form
                        onSubmit={(e) => handleSendMessage(e, 'student')}
                        className="flex gap-2"
                      >
                        <input
                          type="text"
                          value={chatInput}
                          onChange={(e) => setChatInput(e.target.value)}
                          placeholder={`Ask a question in ${activeClass.code}...`}
                          className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 rounded-lg"
                        >
                          <Send className="w-4 h-4" />
                          Send
                        </button>
                      </form>
                    )}
                  </div>
                </section>
              </div>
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
                    <h3 className="text-base font-semibold text-slate-900">Activity Feed</h3>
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
          </div>
        )}

        {/* STAFF DEMO VIEW */}
        {roleView === 'staff' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Lecturer Workspace (Demo)</h1>
                <p className="text-sm text-slate-500 mt-0.5">
                  {DEMO_STAFF_USER.displayName} · {DEMO_STAFF_USER.department} ·{' '}
                  {DEMO_STAFF_USER.academicId}
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
                {(
                  [
                    { id: 'checkin', label: 'Live Check-In' },
                    { id: 'schedule', label: 'Courses & Schedule' },
                    { id: 'channels', label: 'Class Channels' },
                    { id: 'grading', label: 'Grading & Parent Alerts' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setStaffTab(t.id)}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 ${
                      staffTab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {staffTab === 'checkin' && liveSession && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <h2 className="text-base font-semibold text-slate-900">
                    CPT 311 — {liveSession.topic}
                  </h2>
                  <div className="flex gap-2">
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
                      {liveSession.isOpen ? 'Close' : 'Reopen'}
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

                <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                    <h3 className="text-base font-semibold text-slate-900">Live Attendance Roster</h3>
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
                          <td className="py-3 px-6 font-medium text-slate-900">{a.studentName}</td>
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

            {staffTab === 'channels' && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[520px]">
                <aside className="lg:col-span-4 border-r border-slate-200 bg-slate-50/70 divide-y divide-slate-200/70">
                  {classes.map((cls) => (
                    <button
                      key={cls.id}
                      type="button"
                      onClick={() => setSelectedClassId(cls.id)}
                      className={`w-full text-left p-4 ${
                        cls.id === activeClass.id ? 'bg-emerald-50/80' : 'hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-slate-900">{cls.code}</span>
                        <span className="text-xs text-slate-500">
                          {cls.broadcastOnly ? 'Broadcast' : 'Open Chat'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5 truncate">{cls.title}</p>
                    </button>
                  ))}
                </aside>
                <section className="lg:col-span-8 flex flex-col">
                  <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">
                        {activeClass.code} — {activeClass.title}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {activeClass.broadcastOnly ? 'Broadcast Only' : 'Open Discussion'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleBroadcast(activeClass.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50"
                    >
                      {activeClass.broadcastOnly ? (
                        <>
                          <Unlock className="w-3.5 h-3.5 text-emerald-700" />
                          Enable Discussion
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5 text-amber-700" />
                          Set Broadcast Only
                        </>
                      )}
                    </button>
                  </div>
                  <div className="flex-1 p-5 space-y-3 bg-slate-50/40 overflow-y-auto max-h-[340px]">
                    {channelMessages.map((m) => (
                      <div
                        key={m.id}
                        className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-start justify-between gap-3"
                      >
                        <div>
                          <p className="text-xs font-semibold text-emerald-800">
                            {m.senderName} · {m.type} {m.pinned ? '· Pinned' : ''}
                          </p>
                          <p className="text-sm text-slate-900 mt-1">{m.text}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setMessagesByClass((prev) => ({
                                ...prev,
                                [activeClass.id]: prev[activeClass.id].map((item) =>
                                  item.id === m.id ? { ...item, pinned: !item.pinned } : item
                                ),
                              }))
                            }
                            className="p-1 text-slate-400 hover:text-slate-700"
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setMessagesByClass((prev) => ({
                                ...prev,
                                [activeClass.id]: prev[activeClass.id].filter(
                                  (item) => item.id !== m.id
                                ),
                              }))
                            }
                            className="p-1 text-slate-400 hover:text-rose-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <form
                    onSubmit={(e) => handleSendMessage(e, 'staff')}
                    className="p-4 border-t border-slate-200 flex gap-2"
                  >
                    <select
                      value={staffPostType}
                      onChange={(e) =>
                        setStaffPostType(e.target.value as 'chat' | 'announcement' | 'material')
                      }
                      className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="chat">Message</option>
                      <option value="announcement">Announcement</option>
                      <option value="material">Material</option>
                    </select>
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder={`Post to ${activeClass.code}...`}
                      className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 text-sm font-semibold text-white bg-emerald-700 rounded-lg"
                    >
                      Send
                    </button>
                  </form>
                </section>
              </div>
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
                        <td className="py-3.5 px-6 font-medium text-slate-900">{g.studentName}</td>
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
          </div>
        )}

        {/* ADMIN DEMO VIEW */}
        {roleView === 'admin' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Admin Governance (Demo)</h1>
                <p className="text-sm text-slate-500 mt-0.5 tabular-nums">
                  {pendingStaff.length} pending staff · {directoryUsers.length} users ·{' '}
                  {settings.approvedDomains.join(', ')}
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                {(
                  [
                    { id: 'approvals', label: `Staff Queue (${pendingStaff.length})` },
                    { id: 'users', label: 'User Moderation' },
                    { id: 'domains', label: 'Domains & Reset' },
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
                            @{u.emailDomain} · {u.school} · {u.department} · {u.academicId}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setDirectoryUsers((prev) =>
                              prev.map((item) =>
                                item.uid === u.uid ? { ...item, verified: true } : item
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
                  <h2 className="text-base font-semibold text-slate-900">User Directory</h2>
                </div>
                <div className="divide-y divide-slate-100">
                  {directoryUsers.map((u) => (
                    <div key={u.uid} className="p-4 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{u.displayName}</p>
                        <p className="text-xs text-slate-500">
                          {u.role.toUpperCase()} · {u.currentLevel ? `${u.currentLevel} · ` : ''}
                          {u.department} ·{' '}
                          {u.suspended ? 'Suspended' : u.muted ? 'Muted' : u.verified ? 'Active' : 'Pending'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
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
