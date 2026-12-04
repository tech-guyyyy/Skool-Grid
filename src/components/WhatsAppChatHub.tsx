import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  CheckCheck,
  ExternalLink,
  FileText,
  ListChecks,
  Lock,
  MessageSquarePlus,
  Pin,
  Presentation,
  Reply,
  Search,
  Send,
  Trash2,
  Unlock,
  Video,
  X,
} from 'lucide-react';
import { db } from '../firebase';
import {
  AttachmentKind,
  ChannelMessage,
  CourseClass,
  DirectMessage,
  DirectThread,
  MessageType,
  UserProfile,
} from '../types/skoolgrid';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { clampStr, deriveUsernameFromEmail, FIELD_LIMITS } from '../utils/validation';
import { AvatarBadge, VerifiedBadge } from './VerifiedBadge';

interface WhatsAppChatHubProps {
  currentUser: UserProfile;
  isAdmin: boolean;
  classes: CourseClass[];
  directoryUsers: UserProfile[];
  dmThreads: DirectThread[];
  initialPeerToMessage?: UserProfile | null;
  onClearInitialPeer?: () => void;
  onInspectWorkspaceUrl?: (kind: 'docs' | 'slides' | 'forms', url: string) => void;
  /** Optional demo mode handlers */
  demoMode?: {
    messagesByClass: Record<string, ChannelMessage[]>;
    dmMessagesByThread: Record<string, DirectMessage[]>;
    onSendClassMessage: (classId: string, msg: Omit<ChannelMessage, 'id' | 'createdAt'>) => void;
    onToggleBroadcast: (classId: string) => void;
    onSendDirectMessage: (peer: UserProfile, text: string, replyToText?: string) => string;
  };
}

export function buildDmThreadId(uid1: string, uid2: string): string {
  return uid1 < uid2 ? `${uid1}__${uid2}` : `${uid2}__${uid1}`;
}

export const WhatsAppChatHub: React.FC<WhatsAppChatHubProps> = ({
  currentUser,
  isAdmin,
  classes,
  directoryUsers,
  dmThreads,
  initialPeerToMessage,
  onClearInitialPeer,
  onInspectWorkspaceUrl,
  demoMode,
}) => {
  const [sidebarFilter, setSidebarFilter] = useState<'all' | 'direct' | 'courses'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showNewDmPicker, setShowNewDmPicker] = useState(false);

  const [selectedKind, setSelectedKind] = useState<'course' | 'dm'>(
    classes.length > 0 ? 'course' : 'dm'
  );
  const [selectedId, setSelectedId] = useState<string>(classes[0]?.id || dmThreads[0]?.id || '');

  const [courseMessages, setCourseMessages] = useState<ChannelMessage[]>([]);
  const [dmMessages, setDmMessages] = useState<DirectMessage[]>([]);
  const [text, setText] = useState('');
  const [replyQuote, setReplyQuote] = useState<string>('');
  const [msgType, setMsgType] = useState<MessageType>('chat');
  const [attachmentKind, setAttachmentKind] = useState<AttachmentKind>('none');
  const [attachmentTitle, setAttachmentTitle] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [sending, setSending] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  // Jump straight to a DM conversation if triggered from Peer Lookup
  useEffect(() => {
    if (!initialPeerToMessage) return;
    const peer = initialPeerToMessage;
    const threadId = buildDmThreadId(currentUser.uid, peer.uid);
    const ensureThread = async () => {
      if (demoMode) {
        setSelectedKind('dm');
        setSelectedId(threadId);
        onClearInitialPeer?.();
        return;
      }

      const existing = dmThreads.find((t) => t.id === threadId);
      if (!existing) {
        const myHandle = currentUser.username || deriveUsernameFromEmail('', currentUser.displayName);
        const peerHandle = peer.username || deriveUsernameFromEmail('', peer.displayName);
        const [a, b] =
          currentUser.uid < peer.uid
            ? [
                {
                  uid: currentUser.uid,
                  name: currentUser.displayName,
                  handle: myHandle,
                  verified: Boolean(currentUser.verifiedTick || isAdmin),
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
                  uid: currentUser.uid,
                  name: currentUser.displayName,
                  handle: myHandle,
                  verified: Boolean(currentUser.verifiedTick || isAdmin),
                },
              ];

        try {
          await setDoc(doc(db, 'dmThreads', threadId), {
            participants: [a.uid, b.uid],
            uidA: a.uid,
            uidAName: clampStr(a.name, FIELD_LIMITS.displayName),
            uidAHandle: clampStr(a.handle, FIELD_LIMITS.username),
            uidAVerified: a.verified,
            uidB: b.uid,
            uidBName: clampStr(b.name, FIELD_LIMITS.displayName),
            uidBHandle: clampStr(b.handle, FIELD_LIMITS.username),
            uidBVerified: b.verified,
            lastMessage: 'Started direct chat',
            lastSenderId: currentUser.uid,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `dmThreads/${threadId}`);
        }
      }
      setSelectedKind('dm');
      setSelectedId(threadId);
      onClearInitialPeer?.();
    };
    void ensureThread();
  }, [initialPeerToMessage, currentUser, dmThreads, demoMode, isAdmin, onClearInitialPeer]);

  // Keep valid selection if lists change
  useEffect(() => {
    if (selectedId) return;
    if (dmThreads.length > 0) {
      setSelectedKind('dm');
      setSelectedId(dmThreads[0].id);
    } else if (classes.length > 0) {
      setSelectedKind('course');
      setSelectedId(classes[0].id);
    }
  }, [selectedId, classes, dmThreads]);

  // Listen to live course messages or DM messages
  useEffect(() => {
    if (demoMode || !selectedId) return;

    if (selectedKind === 'course') {
      const msgPath = `classes/${selectedId}/messages`;
      const unsub = onSnapshot(
        query(collection(db, 'classes', selectedId, 'messages'), orderBy('createdAt', 'asc')),
        (snap) => {
          setCourseMessages(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChannelMessage, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, msgPath)
      );
      return () => unsub();
    } else {
      const dmPath = `dmThreads/${selectedId}/messages`;
      const unsub = onSnapshot(
        query(collection(db, 'dmThreads', selectedId, 'messages'), orderBy('createdAt', 'asc')),
        (snap) => {
          setDmMessages(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DirectMessage, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, dmPath)
      );
      return () => unsub();
    }
  }, [selectedId, selectedKind, demoMode]);

  const activeCourse =
    selectedKind === 'course' ? classes.find((c) => c.id === selectedId) || null : null;
  const activeThread =
    selectedKind === 'dm' ? dmThreads.find((t) => t.id === selectedId) || null : null;

  const activeDmPeer = useMemo(() => {
    if (!activeThread) return null;
    const isA = activeThread.uidA === currentUser.uid;
    return {
      uid: isA ? activeThread.uidB : activeThread.uidA,
      name: isA ? activeThread.uidBName : activeThread.uidAName,
      handle: isA ? activeThread.uidBHandle : activeThread.uidAHandle,
      verified: isA ? Boolean(activeThread.uidBVerified) : Boolean(activeThread.uidAVerified),
    };
  }, [activeThread, currentUser.uid]);

  const displayedCourseMsgs = demoMode
    ? (selectedId && demoMode.messagesByClass[selectedId]) || []
    : courseMessages;
  const displayedDmMsgs = demoMode
    ? (selectedId && demoMode.dmMessagesByThread[selectedId]) || []
    : dmMessages;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [displayedCourseMsgs.length, displayedDmMsgs.length, selectedId]);

  const isCourseModerator = Boolean(
    activeCourse &&
      (isAdmin ||
        (currentUser.role === 'staff' &&
          currentUser.verified &&
          activeCourse.lecturerId === currentUser.uid))
  );

  const canPostHere =
    !currentUser.suspended &&
    !currentUser.muted &&
    (selectedKind === 'dm' || isCourseModerator || (activeCourse && !activeCourse.broadcastOnly));

  const qLower = searchQuery.trim().toLowerCase().replace(/^@/, '');

  const filteredThreads = dmThreads.filter((t) => {
    if (sidebarFilter === 'courses') return false;
    if (!qLower) return true;
    const peerName = t.uidA === currentUser.uid ? t.uidBName : t.uidAName;
    const peerHandle = t.uidA === currentUser.uid ? t.uidBHandle : t.uidAHandle;
    return peerName.toLowerCase().includes(qLower) || peerHandle.toLowerCase().includes(qLower);
  });

  const filteredCourses = classes.filter((c) => {
    if (sidebarFilter === 'direct') return false;
    if (!qLower) return true;
    return (
      c.code.toLowerCase().includes(qLower) ||
      c.title.toLowerCase().includes(qLower) ||
      c.lecturerName.toLowerCase().includes(qLower)
    );
  });

  const lookupPeers = directoryUsers.filter((u) => {
    if (u.uid === currentUser.uid || u.suspended) return false;
    if (!qLower) return true;
    const uname = (u.username || deriveUsernameFromEmail('', u.displayName)).toLowerCase();
    return uname.includes(qLower) || u.displayName.toLowerCase().includes(qLower);
  });

  const handleStartChatWithPeer = async (peer: UserProfile) => {
    setShowNewDmPicker(false);
    const threadId = buildDmThreadId(currentUser.uid, peer.uid);
    if (demoMode) {
      const createdId = demoMode.onSendDirectMessage(peer, 'Hi! Connecting on SKOOL GRID.');
      setSelectedKind('dm');
      setSelectedId(createdId);
      return;
    }

    const existing = dmThreads.find((t) => t.id === threadId);
    if (!existing) {
      const myHandle = currentUser.username || deriveUsernameFromEmail('', currentUser.displayName);
      const peerHandle = peer.username || deriveUsernameFromEmail('', peer.displayName);
      const [a, b] =
        currentUser.uid < peer.uid
          ? [
              {
                uid: currentUser.uid,
                name: currentUser.displayName,
                handle: myHandle,
                verified: Boolean(currentUser.verifiedTick || isAdmin),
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
                uid: currentUser.uid,
                name: currentUser.displayName,
                handle: myHandle,
                verified: Boolean(currentUser.verifiedTick || isAdmin),
              },
            ];
      try {
        await setDoc(doc(db, 'dmThreads', threadId), {
          participants: [a.uid, b.uid],
          uidA: a.uid,
          uidAName: clampStr(a.name, FIELD_LIMITS.displayName),
          uidAHandle: clampStr(a.handle, FIELD_LIMITS.username),
          uidAVerified: a.verified,
          uidB: b.uid,
          uidBName: clampStr(b.name, FIELD_LIMITS.displayName),
          uidBHandle: clampStr(b.handle, FIELD_LIMITS.username),
          uidBVerified: b.verified,
          lastMessage: 'Chat opened',
          lastSenderId: currentUser.uid,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `dmThreads/${threadId}`);
      }
    }
    setSelectedKind('dm');
    setSelectedId(threadId);
  };

  const handleToggleCourseBroadcast = async () => {
    if (!activeCourse || !isCourseModerator) return;
    if (demoMode) {
      demoMode.onToggleBroadcast(activeCourse.id);
      return;
    }
    try {
      await updateDoc(doc(db, 'classes', activeCourse.id), {
        broadcastOnly: !activeCourse.broadcastOnly,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `classes/${activeCourse.id}`);
    }
  };

  const handleDeleteCourseMsg = async (msg: ChannelMessage) => {
    if (!activeCourse || demoMode) return;
    try {
      await deleteDoc(doc(db, 'classes', activeCourse.id, 'messages', msg.id));
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `classes/${activeCourse.id}/messages/${msg.id}`
      );
    }
  };

  const handleTogglePinCourseMsg = async (msg: ChannelMessage) => {
    if (!activeCourse || !isCourseModerator || demoMode) return;
    try {
      await updateDoc(doc(db, 'classes', activeCourse.id, 'messages', msg.id), {
        pinned: !msg.pinned,
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `classes/${activeCourse.id}/messages/${msg.id}`
      );
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = clampStr(text, FIELD_LIMITS.messageText);
    if (!clean || !canPostHere || !selectedId) return;

    if (selectedKind === 'dm' && activeThread && activeDmPeer) {
      if (demoMode) {
        const targetUser = directoryUsers.find((u) => u.uid === activeDmPeer.uid) || {
          uid: activeDmPeer.uid,
          displayName: activeDmPeer.name,
          username: activeDmPeer.handle,
          emailDomain: 'st.futminna.edu.ng',
          role: 'student',
          verified: true,
          suspended: false,
          muted: false,
        };
        demoMode.onSendDirectMessage(targetUser, clean, replyQuote || undefined);
        setText('');
        setReplyQuote('');
        return;
      }

      setSending(true);
      try {
        await addDoc(collection(db, 'dmThreads', activeThread.id, 'messages'), {
          threadId: activeThread.id,
          senderId: currentUser.uid,
          senderName: clampStr(currentUser.displayName, FIELD_LIMITS.displayName),
          senderHandle: currentUser.username || 'futminna_user',
          text: clean,
          ...(replyQuote ? { replyToText: clampStr(replyQuote, 300) } : {}),
          status: 'read',
          createdAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'dmThreads', activeThread.id), {
          lastMessage: clampStr(clean, 500),
          lastSenderId: currentUser.uid,
          updatedAt: serverTimestamp(),
        });
        setText('');
        setReplyQuote('');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `dmThreads/${activeThread.id}/messages`);
      } finally {
        setSending(false);
      }
      return;
    }

    if (selectedKind === 'course' && activeCourse) {
      const effectiveType: MessageType = isCourseModerator ? msgType : 'chat';
      const effectiveAttach: AttachmentKind = isCourseModerator ? attachmentKind : 'none';
      const payload: Omit<ChannelMessage, 'id' | 'createdAt'> = {
        classId: activeCourse.id,
        senderId: currentUser.uid,
        senderName: clampStr(currentUser.displayName, FIELD_LIMITS.displayName),
        senderRole: isAdmin ? 'admin' : currentUser.role,
        text: replyQuote ? `> ${replyQuote.slice(0, 80)}\n${clean}` : clean,
        type: effectiveType,
        attachmentKind: effectiveAttach,
        ...(effectiveAttach !== 'none' && attachmentTitle.trim()
          ? { attachmentTitle: clampStr(attachmentTitle, FIELD_LIMITS.attachmentTitle) }
          : {}),
        ...(effectiveAttach !== 'none' && attachmentUrl.trim()
          ? { attachmentUrl: clampStr(attachmentUrl, FIELD_LIMITS.url) }
          : {}),
        pinned: false,
      };

      if (demoMode) {
        demoMode.onSendClassMessage(activeCourse.id, payload);
        setText('');
        setReplyQuote('');
        return;
      }

      setSending(true);
      try {
        await addDoc(collection(db, 'classes', activeCourse.id, 'messages'), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        setText('');
        setReplyQuote('');
        setAttachmentTitle('');
        setAttachmentUrl('');
        setAttachmentKind('none');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `classes/${activeCourse.id}/messages`);
      } finally {
        setSending(false);
      }
    }
  };

  const pinnedCourseMsgs = displayedCourseMsgs.filter((m) => m.pinned);

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[640px]">
      {/* WhatsApp Left Pane */}
      <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col bg-white">
        <div className="p-3.5 border-b border-slate-200 space-y-3 bg-slate-50/70">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">Campus Chats</h2>
            <button
              type="button"
              onClick={() => setShowNewDmPicker((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              New DM
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search @username or course..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="flex items-center gap-1">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'direct', label: 'Direct (@)' },
                { id: 'courses', label: 'Course Groups' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSidebarFilter(f.id)}
                className={`flex-1 py-1 text-xs font-semibold rounded-md transition-colors ${
                  sidebarFilter === f.id
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* New DM @username Picker */}
        {showNewDmPicker && (
          <div className="p-3 border-b border-slate-200 bg-emerald-50/60 space-y-2 max-h-56 overflow-y-auto">
            <div className="flex items-center justify-between text-xs font-semibold text-emerald-900">
              <span>Start WhatsApp DM by @username</span>
              <button type="button" onClick={() => setShowNewDmPicker(false)}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {lookupPeers.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">No other users found.</p>
            ) : (
              lookupPeers.slice(0, 8).map((peer) => {
                const handle = peer.username || deriveUsernameFromEmail('', peer.displayName);
                return (
                  <button
                    key={peer.uid}
                    type="button"
                    onClick={() => void handleStartChatWithPeer(peer)}
                    className="w-full text-left p-2 rounded-lg bg-white border border-slate-200 hover:border-emerald-500 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {peer.displayName}
                      </p>
                      <p className="text-[11px] font-mono text-emerald-700 truncate">@{handle}</p>
                    </div>
                    <span className="text-[11px] font-semibold text-emerald-700 shrink-0">
                      Chat
                    </span>
                  </button>
                );
              })
            )}
          </div>
        )}

        {/* Chat Thread List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {filteredThreads.map((t) => {
            const isA = t.uidA === currentUser.uid;
            const peerName = isA ? t.uidBName : t.uidAName;
            const peerHandle = isA ? t.uidBHandle : t.uidAHandle;
            const peerVerified = isA ? t.uidBVerified : t.uidAVerified;
            const isActive = selectedKind === 'dm' && selectedId === t.id;

            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setSelectedKind('dm');
                  setSelectedId(t.id);
                }}
                className={`w-full text-left px-4 py-3 flex items-center gap-3 transition-colors ${
                  isActive ? 'bg-emerald-50/90' : 'hover:bg-slate-50'
                }`}
              >
                <AvatarBadge name={peerName} size="md" tone="slate" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {peerName}
                      </span>
                      {peerVerified && <VerifiedBadge />}
                    </div>
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                      {t.updatedAt?.toDate
                        ? t.updatedAt.toDate().toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Now'}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-emerald-800 truncate">@{peerHandle}</p>
                  <p className="text-xs text-slate-500 truncate mt-0.5 flex items-center gap-1">
                    {t.lastSenderId === currentUser.uid && (
                      <CheckCheck className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                    )}
                    <span className="truncate">{t.lastMessage}</span>
                  </p>
                </div>
              </button>
            );
          })}

          {filteredCourses.map((cls) => {
            const isActive = selectedKind === 'course' && selectedId === cls.id;
            return (
              <button
                key={cls.id}
                type="button"
                onClick={() => {
                  setSelectedKind('course');
                  setSelectedId(cls.id);
                }}
                className={`w-full text-left px-4 py-3 flex items-center gap-3 transition-colors ${
                  isActive ? 'bg-emerald-50/90' : 'hover:bg-slate-50'
                }`}
              >
                <AvatarBadge name={cls.code} size="md" tone="emerald" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 truncate">
                      {cls.code} Group
                    </span>
                    <span className="text-[11px] text-slate-500 shrink-0">
                      {cls.broadcastOnly ? 'Broadcast' : 'Group'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 truncate">{cls.title}</p>
                  <p className="text-[11px] text-slate-400 truncate mt-0.5">
                    {cls.lecturerName}
                  </p>
                </div>
              </button>
            );
          })}

          {filteredThreads.length === 0 && filteredCourses.length === 0 && (
            <div className="p-8 text-center text-xs text-slate-500">
              No chats yet. Click "New DM" to message a classmate by @username or enroll in a course group.
            </div>
          )}
        </div>
      </aside>

      {/* WhatsApp Right Stream */}
      <section className="lg:col-span-8 flex flex-col bg-[#efeae2]">
        {/* Header Bar */}
        <div className="bg-slate-50 border-b border-slate-200 px-5 py-3 flex items-center justify-between gap-4">
          {selectedKind === 'dm' && activeDmPeer ? (
            <div className="flex items-center gap-3 min-w-0">
              <AvatarBadge name={activeDmPeer.name} size="md" />
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <h3 className="text-sm font-bold text-slate-900 truncate">{activeDmPeer.name}</h3>
                  {activeDmPeer.verified && <VerifiedBadge />}
                </div>
                <p className="text-xs font-mono text-emerald-800 truncate">
                  @{activeDmPeer.handle} · Direct Message
                </p>
              </div>
            </div>
          ) : activeCourse ? (
            <>
              <div className="flex items-center gap-3 min-w-0">
                <AvatarBadge name={activeCourse.code} size="md" tone="emerald" />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    {activeCourse.code} — {activeCourse.title}
                  </h3>
                  <p className="text-xs text-slate-500 truncate">
                    {activeCourse.lecturerName} ·{' '}
                    {activeCourse.broadcastOnly
                      ? 'Broadcast Only (Lecturer posts only)'
                      : 'Open Course Discussion'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {activeCourse.meetLink && (
                  <a
                    href={activeCourse.meetLink}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg"
                  >
                    <Video className="w-3.5 h-3.5" />
                    Meet
                  </a>
                )}
                {isCourseModerator && (
                  <button
                    type="button"
                    onClick={() => void handleToggleCourseBroadcast()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    {activeCourse.broadcastOnly ? (
                      <>
                        <Unlock className="w-3.5 h-3.5 text-emerald-700" />
                        Open Chat
                      </>
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5 text-amber-700" />
                        Broadcast Only
                      </>
                    )}
                  </button>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm font-semibold text-slate-700">
              Select a course group or start a Direct Message
            </p>
          )}
        </div>

        {/* Pinned Banner for Course Group */}
        {selectedKind === 'course' && pinnedCourseMsgs.length > 0 && (
          <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-950 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Pin className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span className="truncate">{pinnedCourseMsgs[pinnedCourseMsgs.length - 1].text}</span>
            </div>
            <span className="text-[11px] font-semibold text-amber-800 shrink-0 tabular-nums">
              {pinnedCourseMsgs.length} pinned
            </span>
          </div>
        )}

        {/* Chat Messages Canvas */}
        <div className="flex-1 p-4 sm:p-5 space-y-2.5 overflow-y-auto max-h-[440px]">
          {selectedKind === 'dm' && activeThread ? (
            displayedDmMsgs.length === 0 ? (
              <div className="my-12 mx-auto max-w-xs bg-white/90 border border-slate-200 rounded-xl p-4 text-center text-xs text-slate-600">
                Start chatting directly with @{activeDmPeer?.handle}. Messages appear with WhatsApp read receipts.
              </div>
            ) : (
              displayedDmMsgs.map((m) => {
                const isSelf = m.senderId === currentUser.uid;
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`group max-w-[82%] rounded-2xl px-3.5 py-2.5 shadow-2xs ${
                        isSelf
                          ? 'bg-[#d9fdd3] text-slate-900 rounded-tr-xs'
                          : 'bg-white border border-slate-200/80 text-slate-900 rounded-tl-xs'
                      }`}
                    >
                      {m.replyToText && (
                        <div className="mb-1.5 px-2.5 py-1.5 rounded bg-black/5 text-[11px] text-slate-600 italic truncate">
                          {m.replyToText}
                        </div>
                      )}
                      <p className="text-sm whitespace-pre-wrap leading-relaxed">{m.text}</p>
                      <div className="flex items-center justify-end gap-1.5 mt-1 text-[10px] text-slate-500 tabular-nums">
                        <button
                          type="button"
                          onClick={() => setReplyQuote(m.text)}
                          title="Reply"
                          className="opacity-0 group-hover:opacity-100 transition-opacity hover:text-emerald-800 mr-auto"
                        >
                          <Reply className="w-3 h-3" />
                        </button>
                        <span>
                          {m.createdAt?.toDate
                            ? m.createdAt.toDate().toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : 'Now'}
                        </span>
                        {isSelf && <CheckCheck className="w-3.5 h-3.5 text-sky-600" />}
                      </div>
                    </div>
                  </div>
                );
              })
            )
          ) : selectedKind === 'course' && activeCourse ? (
            displayedCourseMsgs.length === 0 ? (
              <div className="my-12 mx-auto max-w-xs bg-white/90 border border-slate-200 rounded-xl p-4 text-center text-xs text-slate-600">
                No messages in {activeCourse.code} yet.
              </div>
            ) : (
              displayedCourseMsgs.map((msg) => {
                const isSelf = msg.senderId === currentUser.uid;
                const isAnnouncement = msg.type === 'announcement';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`group max-w-[84%] rounded-2xl px-3.5 py-2.5 shadow-2xs ${
                        isAnnouncement
                          ? 'bg-emerald-50 border border-emerald-200 text-slate-900'
                          : isSelf
                          ? 'bg-[#d9fdd3] text-slate-900 rounded-tr-xs'
                          : 'bg-white border border-slate-200/80 text-slate-900 rounded-tl-xs'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 mb-1">
                        <span className="text-xs font-semibold text-emerald-800 flex items-center gap-1">
                          {msg.senderName}
                          {(msg.senderRole === 'staff' || msg.senderRole === 'admin') && (
                            <VerifiedBadge />
                          )}
                          <span className="text-[11px] font-normal text-slate-500">
                            · {msg.senderRole === 'staff' ? 'Lecturer' : msg.senderRole}
                          </span>
                        </span>
                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => setReplyQuote(msg.text)}
                            title="Reply"
                            className="p-0.5 text-slate-500 hover:text-emerald-800"
                          >
                            <Reply className="w-3 h-3" />
                          </button>
                          {isCourseModerator && !demoMode && (
                            <button
                              type="button"
                              onClick={() => void handleTogglePinCourseMsg(msg)}
                              title="Pin"
                              className="p-0.5 text-slate-500 hover:text-amber-700"
                            >
                              <Pin className="w-3 h-3" />
                            </button>
                          )}
                          {(isCourseModerator || isSelf) && !demoMode && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteCourseMsg(msg)}
                              title="Delete"
                              className="p-0.5 text-slate-500 hover:text-rose-700"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      <p className="text-sm whitespace-pre-wrap leading-relaxed">{msg.text}</p>

                      {msg.attachmentKind !== 'none' && msg.attachmentUrl && (
                        <div className="mt-2 pt-2 border-t border-slate-200/80 flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-1.5 min-w-0 font-medium text-emerald-900">
                            {msg.attachmentKind === 'doc' && <FileText className="w-3.5 h-3.5 shrink-0" />}
                            {msg.attachmentKind === 'slides' && (
                              <Presentation className="w-3.5 h-3.5 shrink-0" />
                            )}
                            {msg.attachmentKind === 'form' && <ListChecks className="w-3.5 h-3.5 shrink-0" />}
                            {msg.attachmentKind === 'meet' && <Video className="w-3.5 h-3.5 shrink-0" />}
                            <span className="truncate">{msg.attachmentTitle || msg.attachmentUrl}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {onInspectWorkspaceUrl &&
                              (msg.attachmentKind === 'doc' ||
                                msg.attachmentKind === 'slides' ||
                                msg.attachmentKind === 'form') && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onInspectWorkspaceUrl(
                                      msg.attachmentKind === 'doc'
                                        ? 'docs'
                                        : msg.attachmentKind === 'slides'
                                        ? 'slides'
                                        : 'forms',
                                      msg.attachmentUrl!
                                    )
                                  }
                                  className="px-2 py-0.5 bg-emerald-700 text-white rounded text-[11px] font-semibold"
                                >
                                  Preview
                                </button>
                              )}
                            <a
                              href={msg.attachmentUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-emerald-800 underline inline-flex items-center gap-0.5"
                            >
                              Open <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-1 mt-1 text-[10px] text-slate-500 tabular-nums">
                        <span>
                          {msg.createdAt?.toDate
                            ? msg.createdAt.toDate().toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : 'Now'}
                        </span>
                        {isSelf && <CheckCheck className="w-3.5 h-3.5 text-sky-600" />}
                      </div>
                    </div>
                  </div>
                );
              })
            )
          ) : null}
          <div ref={bottomRef} />
        </div>

        {/* WhatsApp Bottom Composer */}
        <div className="p-3.5 bg-slate-100 border-t border-slate-200 space-y-2">
          {replyQuote && (
            <div className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg flex items-center justify-between gap-2 text-xs text-slate-600">
              <span className="truncate">Replying to: "{replyQuote}"</span>
              <button type="button" onClick={() => setReplyQuote('')}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {!canPostHere ? (
            <p className="text-xs text-slate-600 text-center py-2">
              {currentUser.suspended
                ? 'Your account is suspended.'
                : currentUser.muted
                ? 'You are currently muted from posting.'
                : 'Broadcast Only is enabled on this course channel.'}
            </p>
          ) : (
            <form onSubmit={handleSend} className="space-y-2">
              {selectedKind === 'course' && isCourseModerator && !demoMode && (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={msgType}
                    onChange={(e) => setMsgType(e.target.value as MessageType)}
                    className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    <option value="chat">Group Message</option>
                    <option value="announcement">Announcement</option>
                    <option value="material">Lecture Material</option>
                  </select>
                  <select
                    value={attachmentKind}
                    onChange={(e) => setAttachmentKind(e.target.value as AttachmentKind)}
                    className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    <option value="none">No Attachment</option>
                    <option value="doc">Google Doc</option>
                    <option value="slides">Google Slides</option>
                    <option value="form">Google Form</option>
                    <option value="meet">Google Meet</option>
                  </select>
                  {attachmentKind !== 'none' && (
                    <>
                      <input
                        type="text"
                        value={attachmentTitle}
                        onChange={(e) => setAttachmentTitle(e.target.value)}
                        placeholder="Title"
                        className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md"
                      />
                      <input
                        type="url"
                        value={attachmentUrl}
                        onChange={(e) => setAttachmentUrl(e.target.value)}
                        placeholder="https://..."
                        className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md flex-1"
                      />
                    </>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.messageText}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Type a message..."
                  className="flex-1 px-4 py-2.5 text-sm bg-white border border-slate-300 rounded-full focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <button
                  type="submit"
                  disabled={sending || !text.trim() || !selectedId}
                  className="p-2.5 rounded-full bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50 transition-colors shrink-0"
                  aria-label="Send message"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}
        </div>
      </section>
    </div>
  );
};
