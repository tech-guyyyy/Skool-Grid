import React, { useState } from 'react';
import {
  Calendar,
  ExternalLink,
  FileText,
  ListChecks,
  Mail,
  MessageSquare,
  Presentation,
  RefreshCw,
  Video,
  X,
} from 'lucide-react';
import {
  CalendarEventItem,
  CHAT_CONSOLE_URL,
  fetchGoogleDocPreview,
  fetchGoogleFormPreview,
  fetchGoogleFormResponses,
  fetchGoogleSlidesPreview,
  GmailMessagePreview,
  GoogleChatSpace,
  GoogleDocPreview,
  GoogleFormPreview,
  GoogleFormResponseSummary,
  GoogleSlidesPreview,
  listCalendarEvents,
  listGoogleChatSpaces,
  listRecentGmailMessages,
} from '../services/workspaceApi';

type InspectorTab = 'calendar' | 'gmail' | 'docs' | 'slides' | 'forms' | 'chat';

interface WorkspaceInspectorModalProps {
  open: boolean;
  initialTab?: InspectorTab;
  initialUrl?: string;
  accessToken: string | null;
  onReconnect: () => Promise<string | null>;
  onClose: () => void;
}

export const WorkspaceInspectorModal: React.FC<WorkspaceInspectorModalProps> = ({
  open,
  initialTab = 'calendar',
  initialUrl = '',
  accessToken,
  onReconnect,
  onClose,
}) => {
  const [tab, setTab] = useState<InspectorTab>(initialTab);
  const [resourceInput, setResourceInput] = useState(initialUrl);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [emails, setEmails] = useState<GmailMessagePreview[]>([]);
  const [docPreview, setDocPreview] = useState<GoogleDocPreview | null>(null);
  const [slidesPreview, setSlidesPreview] = useState<GoogleSlidesPreview | null>(null);
  const [formPreview, setFormPreview] = useState<GoogleFormPreview | null>(null);
  const [formResponses, setFormResponses] = useState<GoogleFormResponseSummary[]>([]);
  const [chatSpaces, setChatSpaces] = useState<GoogleChatSpace[]>([]);
  const [isChatConfigError, setIsChatConfigError] = useState(false);

  if (!open) return null;

  const ensureToken = async (): Promise<string> => {
    if (accessToken) return accessToken;
    const fresh = await onReconnect();
    if (!fresh) throw new Error('Google Workspace authorization is required.');
    return fresh;
  };

  const handleLoadTab = async (targetTab: InspectorTab) => {
    setTab(targetTab);
    setError(null);
    setIsChatConfigError(false);

    if (targetTab === 'calendar' || targetTab === 'gmail' || targetTab === 'chat') {
      setLoading(true);
      try {
        const token = await ensureToken();
        if (targetTab === 'calendar') {
          setEvents(await listCalendarEvents(token, 8));
        } else if (targetTab === 'gmail') {
          setEmails(await listRecentGmailMessages(token, 5));
        } else if (targetTab === 'chat') {
          setChatSpaces(await listGoogleChatSpaces(token));
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to fetch Google Workspace data.';
        setError(msg);
        if (
          targetTab === 'chat' &&
          (msg.includes('Chat app not found') || msg.includes('404') || msg.includes('Workspace'))
        ) {
          setIsChatConfigError(true);
        }
      } finally {
        setLoading(false);
      }
    }
  };

  const handleInspectResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resourceInput.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const token = await ensureToken();
      if (tab === 'docs') {
        setDocPreview(await fetchGoogleDocPreview(token, resourceInput));
      } else if (tab === 'slides') {
        setSlidesPreview(await fetchGoogleSlidesPreview(token, resourceInput));
      } else if (tab === 'forms') {
        const [form, resps] = await Promise.all([
          fetchGoogleFormPreview(token, resourceInput),
          fetchGoogleFormResponses(token, resourceInput).catch(() => []),
        ]);
        setFormPreview(form);
        setFormResponses(resps);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not inspect the Google file.');
    } finally {
      setLoading(false);
    }
  };

  const tabs: { id: InspectorTab; label: string; icon: React.ReactNode }[] = [
    { id: 'calendar', label: 'Calendar', icon: <Calendar className="w-3.5 h-3.5" /> },
    { id: 'gmail', label: 'Gmail', icon: <Mail className="w-3.5 h-3.5" /> },
    { id: 'docs', label: 'Docs', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'slides', label: 'Slides', icon: <Presentation className="w-3.5 h-3.5" /> },
    { id: 'forms', label: 'Forms', icon: <ListChecks className="w-3.5 h-3.5" /> },
    { id: 'chat', label: 'Chat', icon: <MessageSquare className="w-3.5 h-3.5" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Google Workspace Hub</h2>
            <p className="text-xs text-slate-500">
              Live Calendar, Gmail, Docs, Slides, Forms, and Chat integration
            </p>
          </div>
          <div className="flex items-center gap-3">
            {!accessToken && (
              <button
                type="button"
                onClick={() => void onReconnect()}
                className="px-3 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap"
              >
                Connect Workspace Token
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
              aria-label="Close Workspace Hub"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1 px-6 py-2.5 bg-slate-50 border-b border-slate-200 overflow-x-auto">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => void handleLoadTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'bg-white text-slate-900 border border-slate-200 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {error && (
            <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-2">
              <p className="font-medium">{error}</p>
              {isChatConfigError && (
                <div className="text-rose-900 space-y-1.5 pt-1 border-t border-rose-200">
                  <p>
                    Google Chat API requires a Business or Enterprise Google Workspace account
                    (consumer @gmail.com accounts are not supported) and configuring the Chat app
                    in Google Cloud Console.
                  </p>
                  <a
                    href={CHAT_CONSOLE_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold underline text-rose-950"
                  >
                    Configure Google Chat App in Cloud Console
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
          )}

          {tab === 'calendar' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Upcoming Google Calendar Events</h3>
                <button
                  type="button"
                  onClick={() => void handleLoadTab('calendar')}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Sync Calendar
                </button>
              </div>
              {events.length === 0 && !loading ? (
                <p className="text-sm text-slate-500 py-8 text-center border border-dashed border-slate-200 rounded-lg">
                  Click Sync Calendar to fetch upcoming events from your Google Calendar.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {events.map((ev) => (
                    <div key={ev.id} className="p-3.5 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">{ev.summary}</p>
                        <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                          {ev.start?.dateTime
                            ? new Date(ev.start.dateTime).toLocaleString()
                            : ev.start?.date || 'Scheduled'}
                          {ev.location ? ` · ${ev.location}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {ev.hangoutLink && (
                          <a
                            href={ev.hangoutLink}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 rounded-md hover:bg-emerald-100"
                          >
                            <Video className="w-3.5 h-3.5" />
                            Meet
                          </a>
                        )}
                        {ev.htmlLink && (
                          <a
                            href={ev.htmlLink}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs font-medium text-slate-600 hover:text-slate-900"
                          >
                            Open
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'gmail' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Recent Gmail Messages</h3>
                <button
                  type="button"
                  onClick={() => void handleLoadTab('gmail')}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Load Inbox
                </button>
              </div>
              {emails.length === 0 && !loading ? (
                <p className="text-sm text-slate-500 py-8 text-center border border-dashed border-slate-200 rounded-lg">
                  Click Load Inbox to read your latest academic messages from Gmail.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {emails.map((mail) => (
                    <div key={mail.id} className="p-3.5 space-y-1">
                      <div className="flex items-center justify-between gap-4">
                        <p className="text-sm font-medium text-slate-900 truncate">{mail.subject}</p>
                        <span className="text-xs text-slate-400 shrink-0 tabular-nums">
                          {mail.date.slice(0, 16)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 truncate">{mail.from}</p>
                      <p className="text-xs text-slate-600 line-clamp-2">{mail.snippet}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {(tab === 'docs' || tab === 'slides' || tab === 'forms') && (
            <div className="space-y-4">
              <form onSubmit={handleInspectResource} className="flex gap-2">
                <input
                  type="text"
                  value={resourceInput}
                  onChange={(e) => setResourceInput(e.target.value)}
                  placeholder={
                    tab === 'docs'
                      ? 'Paste Google Docs URL or Document ID...'
                      : tab === 'slides'
                      ? 'Paste Google Slides URL or Presentation ID...'
                      : 'Paste Google Forms URL or Form ID...'
                  }
                  className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-2 text-sm font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap"
                >
                  {loading ? 'Loading...' : 'Inspect'}
                </button>
              </form>

              {tab === 'docs' && docPreview && (
                <div className="border border-slate-200 rounded-lg p-5 space-y-3 bg-slate-50">
                  <h4 className="text-base font-semibold text-slate-900">{docPreview.title}</h4>
                  <p className="text-xs text-slate-500 font-mono">ID: {docPreview.documentId}</p>
                  <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                    {docPreview.excerpt}
                  </p>
                </div>
              )}

              {tab === 'slides' && slidesPreview && (
                <div className="border border-slate-200 rounded-lg p-5 space-y-3 bg-slate-50">
                  <div className="flex items-center justify-between">
                    <h4 className="text-base font-semibold text-slate-900">{slidesPreview.title}</h4>
                    <span className="text-xs text-slate-600 tabular-nums">
                      {slidesPreview.slideCount} slides
                    </span>
                  </div>
                  <ul className="space-y-1.5 text-sm text-slate-700">
                    {slidesPreview.slideTitles.map((s, idx) => (
                      <li key={idx} className="py-1 border-b border-slate-200 last:border-0">
                        {s}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {tab === 'forms' && formPreview && (
                <div className="border border-slate-200 rounded-lg p-5 space-y-4 bg-slate-50">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h4 className="text-base font-semibold text-slate-900">{formPreview.title}</h4>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {formPreview.questionCount} questions · {formResponses.length} recorded
                        responses
                      </p>
                    </div>
                    {formPreview.responderUri && (
                      <a
                        href={formPreview.responderUri}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                      >
                        Open Quiz
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                  {formPreview.questions.length > 0 && (
                    <ul className="space-y-1 text-sm text-slate-700">
                      {formPreview.questions.map((q, i) => (
                        <li key={i}>{q}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === 'chat' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Google Chat Spaces</h3>
                <button
                  type="button"
                  onClick={() => void handleLoadTab('chat')}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  List Spaces
                </button>
              </div>
              <p className="text-xs text-slate-500">
                Google Chat bridging requires a Business/Enterprise Workspace account and a
                configured Chat app in Google Cloud Console.
              </p>
              {chatSpaces.length > 0 && (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {chatSpaces.map((sp) => (
                    <div key={sp.name} className="p-3.5 flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-slate-900">
                          {sp.displayName || sp.name}
                        </p>
                        <p className="text-xs text-slate-500 font-mono">{sp.name}</p>
                      </div>
                      <span className="text-xs text-slate-500">{sp.spaceType || 'SPACE'}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
