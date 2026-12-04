import React, { useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  BookOpen,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  MapPin,
  Plus,
  Users,
  Video,
} from 'lucide-react';
import { db } from '../firebase';
import { createCalendarEvent } from '../services/workspaceApi';
import {
  CampusEvent,
  UserProfile,
  WorkspaceActionConfirmation,
} from '../types/skoolgrid';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { clampStr, FIELD_LIMITS, isSafeHttpUrl } from '../utils/validation';
import { VerifiedBadge } from './VerifiedBadge';

interface EventsTutorialsPanelProps {
  currentUser: UserProfile;
  isAdmin: boolean;
  events: CampusEvent[];
  rsvpEventIds: Set<string>;
  accessToken?: string | null;
  onReconnectToken?: () => Promise<string | null>;
  onRequestConfirm?: (conf: WorkspaceActionConfirmation) => void;
  demoHandlers?: {
    onCreateEvent: (ev: Omit<CampusEvent, 'id' | 'createdAt' | 'updatedAt'>) => void;
    onToggleRsvp: (eventId: string) => void;
  };
}

export const EventsTutorialsPanel: React.FC<EventsTutorialsPanelProps> = ({
  currentUser,
  isAdmin,
  events,
  rsvpEventIds,
  accessToken,
  onReconnectToken,
  onRequestConfirm,
  demoHandlers,
}) => {
  const [filterKind, setFilterKind] = useState<'all' | 'tutorial' | 'event'>('all');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [kind, setKind] = useState<'tutorial' | 'event'>('tutorial');
  const [title, setTitle] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('15:00');
  const [endTime, setEndTime] = useState('17:00');
  const [venue, setVenue] = useState('');
  const [meetLink, setMeetLink] = useState('');
  const [maxAttendees, setMaxAttendees] = useState(60);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());

  const visibleEvents = events.filter((ev) => {
    if (filterKind === 'all') return true;
    return ev.kind === filterKind;
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim() || !venue.trim()) return;
    if (currentUser.suspended || currentUser.muted) return;

    const payload: Omit<CampusEvent, 'id' | 'createdAt' | 'updatedAt'> = {
      kind,
      title: clampStr(title, FIELD_LIMITS.eventTitle),
      ...(kind === 'tutorial' && courseCode.trim()
        ? { courseCode: clampStr(courseCode.toUpperCase(), FIELD_LIMITS.courseCode) }
        : {}),
      description: clampStr(description, FIELD_LIMITS.eventDescription),
      hostId: currentUser.uid,
      hostName: clampStr(currentUser.displayName, FIELD_LIMITS.displayName),
      hostHandle: currentUser.username || 'futminna_student',
      hostVerifiedTick: Boolean(currentUser.verifiedTick || isAdmin),
      date,
      startTime,
      endTime,
      venue: clampStr(venue, FIELD_LIMITS.venue),
      ...(isSafeHttpUrl(meetLink) ? { meetLink: clampStr(meetLink, FIELD_LIMITS.url) } : {}),
      maxAttendees: Number(maxAttendees) || 50,
      rsvpCount: 1,
      isActive: true,
    };

    if (demoHandlers) {
      demoHandlers.onCreateEvent(payload);
      setTitle('');
      setCourseCode('');
      setDescription('');
      setVenue('');
      setMeetLink('');
      setShowCreateForm(false);
      setNotice(
        kind === 'tutorial'
          ? 'Peer tutorial published to the campus schedule.'
          : 'Campus event published.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const ref = await addDoc(collection(db, 'events'), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'events', ref.id, 'rsvps', currentUser.uid), {
        uid: currentUser.uid,
        eventId: ref.id,
        userName: clampStr(currentUser.displayName, FIELD_LIMITS.displayName),
        userHandle: currentUser.username || 'futminna_student',
        createdAt: serverTimestamp(),
      });
      setTitle('');
      setCourseCode('');
      setDescription('');
      setVenue('');
      setMeetLink('');
      setShowCreateForm(false);
      setNotice(
        kind === 'tutorial'
          ? 'Peer tutorial published and open for student RSVPs.'
          : 'Campus event published.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'events');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleRsvp = async (ev: CampusEvent) => {
    if (demoHandlers) {
      demoHandlers.onToggleRsvp(ev.id);
      return;
    }

    const joined = rsvpEventIds.has(ev.id);
    const rsvpRef = doc(db, 'events', ev.id, 'rsvps', currentUser.uid);
    const evRef = doc(db, 'events', ev.id);

    try {
      if (joined) {
        await deleteDoc(rsvpRef);
        await updateDoc(evRef, {
          rsvpCount: Math.max(0, ev.rsvpCount - 1),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(rsvpRef, {
          uid: currentUser.uid,
          eventId: ev.id,
          userName: clampStr(currentUser.displayName, FIELD_LIMITS.displayName),
          userHandle: currentUser.username || 'futminna_student',
          createdAt: serverTimestamp(),
        });
        await updateDoc(evRef, {
          rsvpCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `events/${ev.id}/rsvps/${currentUser.uid}`);
    }
  };

  const handleAddToCalendar = (ev: CampusEvent) => {
    if (!onRequestConfirm || !onReconnectToken) return;
    const startIso = new Date(`${ev.date}T${ev.startTime}:00`).toISOString();
    const endIso = new Date(`${ev.date}T${ev.endTime}:00`).toISOString();
    onRequestConfirm({
      title: 'Add to Google Calendar?',
      description: `Saves "${ev.title}" to your Google Calendar.`,
      details: [`${ev.date} · ${ev.startTime}–${ev.endTime}`, `Venue: ${ev.venue}`],
      confirmLabel: 'Save Event',
      onConfirm: async () => {
        const token = accessToken || (await onReconnectToken());
        if (!token) throw new Error('Google Workspace sign-in required.');
        await createCalendarEvent(token, {
          summary: `${ev.courseCode ? `[${ev.courseCode}] ` : ''}${ev.title}`,
          description: `${ev.description}\nHosted by @${ev.hostHandle}`,
          location: ev.venue,
          startIso,
          endIso,
        });
        setNotice(`Saved "${ev.title}" to your Google Calendar.`);
      },
    });
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Campus Events & Peer Tutorials</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Host departmental workshops, organize student study tutorials, or RSVP for campus activities.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'tutorial', label: 'Peer Tutorials' },
                { id: 'event', label: 'Campus Events' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterKind(f.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  filterKind === f.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {!currentUser.muted && !currentUser.suspended && (
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {showCreateForm ? 'Close Form' : 'Host Event / Tutorial'}
            </button>
          )}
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

      {showCreateForm && (
        <form
          onSubmit={handleCreate}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-semibold text-slate-900">
              Create Student Event or Peer Tutorial
            </h3>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setKind('tutorial')}
                className={`px-3 py-1 text-xs font-semibold rounded-md ${
                  kind === 'tutorial' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Peer Tutorial
              </button>
              <button
                type="button"
                onClick={() => setKind('event')}
                className={`px-3 py-1 text-xs font-semibold rounded-md ${
                  kind === 'event' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Campus Event
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.eventTitle}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                kind === 'tutorial'
                  ? 'Tutorial Title (e.g. CPT 311 Deadlock Clinic)'
                  : 'Event Title (e.g. FUTMINNA Builders Demo Day)'
              }
              className="sm:col-span-2 px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            />
            {kind === 'tutorial' && (
              <input
                type="text"
                maxLength={FIELD_LIMITS.courseCode}
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                placeholder="Course Code (CPT 311)"
                className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            )}
          </div>

          <textarea
            rows={2}
            required
            maxLength={FIELD_LIMITS.eventDescription}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe topics, speakers, or what students should bring..."
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
          />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg tabular-nums"
            />
            <input
              type="time"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg tabular-nums"
            />
            <input
              type="time"
              required
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg tabular-nums"
            />
            <input
              type="number"
              min={5}
              max={5000}
              value={maxAttendees}
              onChange={(e) => setMaxAttendees(Number(e.target.value))}
              placeholder="Seats"
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg tabular-nums"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.venue}
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              placeholder="Venue (e.g. SICT Study Lounge, Gidan Kwano)"
              className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="url"
              maxLength={FIELD_LIMITS.url}
              value={meetLink}
              onChange={(e) => setMeetLink(e.target.value)}
              placeholder="Optional Google Meet URL"
              className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60"
            >
              {submitting ? 'Publishing...' : 'Publish to Campus'}
            </button>
          </div>
        </form>
      )}

      {visibleEvents.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-2">
          <Calendar className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-900">No upcoming events or tutorials</p>
          <p className="text-xs text-slate-500">
            Click "Host Event / Tutorial" above to organize a session for your peers.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {visibleEvents.map((ev) => {
            const joined = rsvpEventIds.has(ev.id);
            return (
              <div
                key={ev.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
              >
                <div>
                  {ev.imageUrl && !failedImages.has(ev.id) && (
                    <div className="h-40 w-full bg-slate-100 overflow-hidden border-b border-slate-200">
                      <img
                        src={ev.imageUrl}
                        alt={ev.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => new Set(prev).add(ev.id))
                        }
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}

                  <div className="p-5 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-emerald-800">
                        {ev.kind === 'tutorial' ? 'Peer Tutorial' : 'Campus Event'}
                      </span>
                      {ev.courseCode && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-slate-700">{ev.courseCode}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{ev.date}</span>
                    </div>

                    <h3 className="text-base font-bold text-slate-900">{ev.title}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{ev.description}</p>

                    <div className="pt-2 space-y-1 text-xs text-slate-600">
                      <div className="flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>Host: {ev.hostName}</span>
                        {ev.hostVerifiedTick && <VerifiedBadge />}
                        <span className="font-mono text-slate-400">@{ev.hostHandle}</span>
                      </div>
                      <div className="flex items-center gap-1.5 tabular-nums">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>
                          {ev.venue} · {ev.startTime}–{ev.endTime}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 tabular-nums">
                    <Users className="w-3.5 h-3.5 text-slate-400" />
                    {ev.rsvpCount}
                    {ev.maxAttendees ? ` / ${ev.maxAttendees}` : ''} attending
                  </span>

                  <div className="flex items-center gap-2">
                    {ev.meetLink && isSafeHttpUrl(ev.meetLink) && (
                      <a
                        href={ev.meetLink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                      >
                        <Video className="w-3.5 h-3.5" />
                        Meet
                      </a>
                    )}
                    {onRequestConfirm && !demoHandlers && (
                      <button
                        type="button"
                        onClick={() => handleAddToCalendar(ev)}
                        title="Add to Google Calendar"
                        className="p-1.5 text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleToggleRsvp(ev)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        joined
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                          : 'bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      {joined ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Going
                        </>
                      ) : (
                        'RSVP Seat'
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
