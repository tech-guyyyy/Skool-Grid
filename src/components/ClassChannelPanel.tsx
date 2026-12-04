import React, { useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  ExternalLink,
  FileText,
  ListChecks,
  Lock,
  MessageSquare,
  Pin,
  Presentation,
  Send,
  Trash2,
  Unlock,
  Video,
} from 'lucide-react';
import { db } from '../firebase';
import { postGoogleChatMessage } from '../services/workspaceApi';
import {
  AttachmentKind,
  ChannelMessage,
  CourseClass,
  MessageType,
  UserProfile,
  WorkspaceActionConfirmation,
} from '../types/skoolgrid';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { clampStr, FIELD_LIMITS } from '../utils/validation';

interface ClassChannelPanelProps {
  classes: CourseClass[];
  currentUser: UserProfile;
  isAdmin: boolean;
  accessToken: string | null;
  onReconnectToken: () => Promise<string | null>;
  onInspectWorkspaceUrl: (kind: 'docs' | 'slides' | 'forms', url: string) => void;
  onRequestConfirm: (conf: WorkspaceActionConfirmation) => void;
}

export const ClassChannelPanel: React.FC<ClassChannelPanelProps> = ({
  classes,
  currentUser,
  isAdmin,
  accessToken,
  onReconnectToken,
  onInspectWorkspaceUrl,
  onRequestConfirm,
}) => {
  const [selectedClassId, setSelectedClassId] = useState<string>(classes[0]?.id || '');
  const [messages, setMessages] = useState<ChannelMessage[]>([]);
  const [text, setText] = useState('');
  const [msgType, setMsgType] = useState<MessageType>('chat');
  const [attachmentKind, setAttachmentKind] = useState<AttachmentKind>('none');
  const [attachmentTitle, setAttachmentTitle] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [sending, setSending] = useState(false);
  const [bannerError, setBannerError] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!selectedClassId && classes.length > 0) {
      setSelectedClassId(classes[0].id);
    } else if (selectedClassId && classes.length > 0 && !classes.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  const activeClass = classes.find((c) => c.id === selectedClassId) || null;
  const isClassLecturer = Boolean(
    activeClass &&
      currentUser.role === 'staff' &&
      currentUser.verified &&
      !currentUser.suspended &&
      activeClass.lecturerId === currentUser.uid
  );
  const canModerate = isAdmin || isClassLecturer;
  const canPost =
    !currentUser.suspended &&
    !currentUser.muted &&
    (canModerate || (activeClass && !activeClass.broadcastOnly));

  useEffect(() => {
    if (!selectedClassId) {
      setMessages([]);
      return;
    }

    const msgPath = `classes/${selectedClassId}/messages`;
    const q = query(collection(db, 'classes', selectedClassId, 'messages'), orderBy('createdAt', 'asc'));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: ChannelMessage[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChannelMessage, 'id'>),
        }));
        setMessages(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, msgPath);
      }
    );

    return () => unsub();
  }, [selectedClassId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleToggleBroadcast = async () => {
    if (!activeClass || !canModerate) return;
    const classPath = `classes/${activeClass.id}`;
    try {
      await updateDoc(doc(db, 'classes', activeClass.id), {
        broadcastOnly: !activeClass.broadcastOnly,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, classPath);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClass || !canPost) return;
    const cleanText = clampStr(text, FIELD_LIMITS.messageText);
    if (!cleanText) return;

    const effectiveType: MessageType = canModerate ? msgType : 'chat';
    const effectiveAttachmentKind: AttachmentKind = canModerate ? attachmentKind : 'none';
    const senderRole = isAdmin ? 'admin' : currentUser.role;

    setSending(true);
    setLocalError(null);
    const msgPath = `classes/${activeClass.id}/messages`;

    try {
      await addDoc(collection(db, 'classes', activeClass.id, 'messages'), {
        classId: activeClass.id,
        senderId: currentUser.uid,
        senderName: clampStr(currentUser.displayName, FIELD_LIMITS.displayName),
        senderRole,
        text: cleanText,
        type: effectiveType,
        attachmentKind: effectiveAttachmentKind,
        ...(effectiveAttachmentKind !== 'none' && attachmentTitle.trim()
          ? { attachmentTitle: clampStr(attachmentTitle, FIELD_LIMITS.attachmentTitle) }
          : {}),
        ...(effectiveAttachmentKind !== 'none' && attachmentUrl.trim()
          ? { attachmentUrl: clampStr(attachmentUrl, FIELD_LIMITS.url) }
          : {}),
        pinned: false,
        createdAt: serverTimestamp(),
      });
      setText('');
      setAttachmentTitle('');
      setAttachmentUrl('');
      setAttachmentKind('none');
      setMsgType('chat');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, msgPath);
    } finally {
      setSending(false);
    }
  };

  const handleTogglePin = async (msg: ChannelMessage) => {
    if (!activeClass || !canModerate) return;
    const path = `classes/${activeClass.id}/messages/${msg.id}`;
    try {
      await updateDoc(doc(db, 'classes', activeClass.id, 'messages', msg.id), {
        pinned: !msg.pinned,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleDeleteMessage = async (msg: ChannelMessage) => {
    if (!activeClass) return;
    const path = `classes/${activeClass.id}/messages/${msg.id}`;
    try {
      await deleteDoc(doc(db, 'classes', activeClass.id, 'messages', msg.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleBridgeToGoogleChat = (msg: ChannelMessage) => {
    if (!activeClass?.chatSpaceName) {
      setLocalError('Configure a Google Chat Space Name on this course first.');
      return;
    }
    onRequestConfirm({
      title: 'Post Announcement to Google Chat?',
      description: `This will forward the message from ${activeClass.code} to your linked Google Chat space.`,
      details: [`Space: ${activeClass.chatSpaceName}`, `Message: ${msg.text.slice(0, 120)}`],
      confirmLabel: 'Send to Google Chat',
      onConfirm: async () => {
        const token = accessToken || (await onReconnectToken());
        if (!token) throw new Error('Workspace sign-in required for Google Chat.');
        await postGoogleChatMessage(
          token,
          activeClass.chatSpaceName!,
          `[${activeClass.code}] ${msg.senderName}: ${msg.text}`
        );
      },
    });
  };

  if (classes.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <MessageSquare className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <h3 className="text-base font-semibold text-slate-900">No Course Channels Yet</h3>
        <p className="text-sm text-slate-500 mt-1">
          {currentUser.role === 'staff'
            ? 'Create a course in Course & Schedule Manager to launch its channel.'
            : 'Enroll in a course from the Course Catalog to join its class channel.'}
        </p>
      </div>
    );
  }

  const pinnedMessages = messages.filter((m) => m.pinned);

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[600px]">
      {/* Left Sidebar: Course Channels List */}
      <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/70 flex flex-col">
        <div className="px-4 py-3.5 border-b border-slate-200 bg-white">
          <h3 className="text-sm font-semibold text-slate-900">Class Channels</h3>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {classes.length} active {classes.length === 1 ? 'course' : 'courses'}
          </p>
        </div>
        <div className="divide-y divide-slate-200/70 overflow-y-auto flex-1">
          {classes.map((cls) => {
            const isSelected = cls.id === selectedClassId;
            return (
              <button
                key={cls.id}
                type="button"
                onClick={() => setSelectedClassId(cls.id)}
                className={`w-full text-left px-4 py-3.5 transition-colors ${
                  isSelected ? 'bg-emerald-50/80' : 'hover:bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 truncate">{cls.code}</span>
                  <span className="text-xs text-slate-500 shrink-0">
                    {cls.broadcastOnly ? 'Broadcast' : 'Open Chat'}
                  </span>
                </div>
                <p className="text-xs text-slate-600 truncate mt-0.5">{cls.title}</p>
                <p className="text-xs text-slate-400 truncate mt-1">
                  {cls.lecturerName}
                  {cls.venue ? ` · ${cls.venue}` : ''}
                </p>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Right Main Chat Stream */}
      <section className="lg:col-span-8 flex flex-col bg-white">
        {activeClass && (
          <>
            {/* Channel Header */}
            <div className="relative border-b border-slate-200">
              {!bannerError && (
                <div className="h-20 w-full overflow-hidden relative bg-slate-100">
                  <img
                    src="/src/assets/images/classroom_banner_1796382831726.jpg"
                    alt={`${activeClass.code} seminar room`}
                    referrerPolicy="no-referrer"
                    onError={() => setBannerError(true)}
                    className="w-full h-full object-cover opacity-80"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-white via-white/75 to-transparent" />
                </div>
              )}

              <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-slate-900 truncate">
                    {activeClass.code} — {activeClass.title}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Lecturer: {activeClass.lecturerName} ·{' '}
                    {activeClass.broadcastOnly
                      ? 'Broadcast Only (Lecturer posts only)'
                      : 'Open Discussion (Students can reply)'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {activeClass.meetLink && (
                    <a
                      href={activeClass.meetLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap"
                    >
                      <Video className="w-3.5 h-3.5" />
                      Join Meet
                    </a>
                  )}
                  {canModerate && (
                    <button
                      type="button"
                      onClick={() => void handleToggleBroadcast()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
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
                  )}
                </div>
              </div>
            </div>

            {/* Pinned Announcements Strip */}
            {pinnedMessages.length > 0 && (
              <div className="px-5 py-2.5 bg-amber-50/70 border-b border-amber-200 text-xs text-amber-950 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Pin className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  <span className="font-semibold shrink-0">Pinned:</span>
                  <span className="truncate">{pinnedMessages[pinnedMessages.length - 1].text}</span>
                </div>
                <span className="text-amber-700 shrink-0 tabular-nums">
                  {pinnedMessages.length} pinned
                </span>
              </div>
            )}

            {/* Message Feed */}
            <div className="flex-1 p-5 space-y-3.5 overflow-y-auto max-h-[420px] bg-slate-50/40">
              {messages.length === 0 ? (
                <div className="py-16 text-center text-sm text-slate-500">
                  No announcements or discussion messages yet in {activeClass.code}.
                </div>
              ) : (
                messages.map((msg) => {
                  const isSelf = msg.senderId === currentUser.uid;
                  const isAnnouncement = msg.type === 'announcement';
                  const isMaterial = msg.type === 'material';
                  const canDeleteThis = canModerate || isSelf;

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-xl px-4 py-3 border ${
                          isAnnouncement
                            ? 'bg-emerald-50/75 border-emerald-200 text-slate-900'
                            : isSelf
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'bg-white border-slate-200 text-slate-900'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-4 mb-1">
                          <span
                            className={`text-xs font-semibold ${
                              isSelf && !isAnnouncement ? 'text-emerald-300' : 'text-emerald-800'
                            }`}
                          >
                            {msg.senderName} ·{' '}
                            {msg.senderRole === 'staff'
                              ? 'Lecturer'
                              : msg.senderRole === 'admin'
                              ? 'Admin'
                              : 'Student'}
                            {isAnnouncement ? ' · Announcement' : isMaterial ? ' · Material' : ''}
                          </span>

                          <div className="flex items-center gap-1.5">
                            {canModerate && activeClass.chatSpaceName && (
                              <button
                                type="button"
                                onClick={() => handleBridgeToGoogleChat(msg)}
                                title="Send to Google Chat Space"
                                className="text-xs opacity-70 hover:opacity-100 p-0.5"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canModerate && (
                              <button
                                type="button"
                                onClick={() => void handleTogglePin(msg)}
                                title={msg.pinned ? 'Unpin' : 'Pin'}
                                className="opacity-70 hover:opacity-100 p-0.5"
                              >
                                <Pin className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDeleteThis && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteMessage(msg)}
                                title="Delete message"
                                className="opacity-70 hover:opacity-100 p-0.5"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <p className="text-sm whitespace-pre-wrap leading-relaxed">{msg.text}</p>

                        {msg.attachmentKind !== 'none' && msg.attachmentUrl && (
                          <div
                            className={`mt-2.5 pt-2.5 border-t flex flex-wrap items-center justify-between gap-3 ${
                              isSelf && !isAnnouncement ? 'border-slate-700' : 'border-slate-200'
                            }`}
                          >
                            <div className="flex items-center gap-2 text-xs font-medium min-w-0">
                              {msg.attachmentKind === 'doc' && <FileText className="w-4 h-4 shrink-0" />}
                              {msg.attachmentKind === 'slides' && (
                                <Presentation className="w-4 h-4 shrink-0" />
                              )}
                              {msg.attachmentKind === 'form' && <ListChecks className="w-4 h-4 shrink-0" />}
                              {msg.attachmentKind === 'meet' && <Video className="w-4 h-4 shrink-0" />}
                              <span className="truncate">
                                {msg.attachmentTitle || msg.attachmentUrl}
                              </span>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {(msg.attachmentKind === 'doc' ||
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
                                  className="px-2 py-1 text-xs font-medium rounded bg-emerald-700 text-white hover:bg-emerald-800"
                                >
                                  Preview
                                </button>
                              )}
                              <a
                                href={msg.attachmentUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-xs underline"
                              >
                                Open
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          </div>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400 mt-1 px-1 tabular-nums">
                        {msg.createdAt?.toDate
                          ? msg.createdAt.toDate().toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : 'Sending...'}
                      </span>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            {/* Composer */}
            <div className="p-4 border-t border-slate-200 bg-white">
              {localError && (
                <p className="text-xs text-rose-700 mb-2">{localError}</p>
              )}

              {!canPost ? (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 text-center">
                  {currentUser.suspended
                    ? 'Your account is currently suspended by Administration.'
                    : currentUser.muted
                    ? 'You have been muted from posting in class channels.'
                    : 'Broadcast Only is enabled. Only the course lecturer can post here.'}
                </div>
              ) : (
                <form onSubmit={handleSendMessage} className="space-y-3">
                  {canModerate && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={msgType}
                        onChange={(e) => setMsgType(e.target.value as MessageType)}
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                      >
                        <option value="chat">Discussion Message</option>
                        <option value="announcement">Pinned Announcement</option>
                        <option value="material">Lecture Material</option>
                      </select>

                      <select
                        value={attachmentKind}
                        onChange={(e) => setAttachmentKind(e.target.value as AttachmentKind)}
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                      >
                        <option value="none">No Attachment</option>
                        <option value="doc">Attach Google Doc</option>
                        <option value="slides">Attach Google Slides</option>
                        <option value="form">Attach Google Form Quiz</option>
                        <option value="meet">Attach Google Meet Link</option>
                        <option value="link">Attach External Link</option>
                      </select>

                      {attachmentKind !== 'none' && (
                        <>
                          <input
                            type="text"
                            maxLength={FIELD_LIMITS.attachmentTitle}
                            value={attachmentTitle}
                            onChange={(e) => setAttachmentTitle(e.target.value)}
                            placeholder="Material title"
                            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md flex-1 min-w-[140px]"
                          />
                          <input
                            type="url"
                            maxLength={FIELD_LIMITS.url}
                            value={attachmentUrl}
                            onChange={(e) => setAttachmentUrl(e.target.value)}
                            placeholder="https://docs.google.com/..."
                            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md flex-1 min-w-[180px]"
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
                      placeholder={
                        canModerate
                          ? `Message ${activeClass.code} channel...`
                          : `Ask a question in ${activeClass.code}...`
                      }
                      className="flex-1 px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    <button
                      type="submit"
                      disabled={sending || !text.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-50 whitespace-nowrap"
                    >
                      <Send className="w-4 h-4" />
                      Send
                    </button>
                  </div>
                </form>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
};
