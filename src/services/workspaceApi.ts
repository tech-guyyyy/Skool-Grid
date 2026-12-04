import firebaseConfig from '../../firebase-applet-config.json';

export interface MeetSpaceResult {
  name: string;
  meetingUri: string;
  meetingCode?: string;
}

export interface CalendarEventItem {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  hangoutLink?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

export interface GmailMessagePreview {
  id: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

export interface GoogleDocPreview {
  documentId: string;
  title: string;
  excerpt: string;
}

export interface GoogleSlidesPreview {
  presentationId: string;
  title: string;
  slideCount: number;
  slideTitles: string[];
}

export interface GoogleFormPreview {
  formId: string;
  title: string;
  description?: string;
  questionCount: number;
  questions: string[];
  responderUri?: string;
}

export interface GoogleFormResponseSummary {
  responseId: string;
  lastSubmittedTime: string;
  respondentEmail?: string;
  answerCount: number;
}

export interface GoogleChatSpace {
  name: string;
  displayName: string;
  spaceType?: string;
}

function encodeBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function workspaceFetch<T>(url: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  if (!res.ok) {
    const text = await res.text();
    let parsedMessage = text;
    try {
      const json = JSON.parse(text);
      parsedMessage = json?.error?.message || text;
    } catch {
      // keep raw text
    }
    const err = new Error(parsedMessage || `Workspace API error (${res.status})`) as Error & {
      status?: number;
      rawBody?: string;
    };
    err.status = res.status;
    err.rawBody = text;
    throw err;
  }

  return (await res.json()) as T;
}

// 1. Google Meet
export async function createMeetSpace(token: string): Promise<MeetSpaceResult> {
  return workspaceFetch<MeetSpaceResult>('https://meet.googleapis.com/v2/spaces', token, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

// 2. Google Calendar
export async function listCalendarEvents(token: string, maxResults = 8): Promise<CalendarEventItem[]> {
  const timeMin = new Date().toISOString();
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(
    timeMin
  )}&singleEvents=true&orderBy=startTime&maxResults=${maxResults}`;
  const data = await workspaceFetch<{ items?: CalendarEventItem[] }>(url, token);
  return data.items || [];
}

export async function createCalendarEvent(
  token: string,
  payload: {
    summary: string;
    description: string;
    location?: string;
    startIso: string;
    endIso: string;
  }
): Promise<CalendarEventItem> {
  return workspaceFetch<CalendarEventItem>(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        summary: payload.summary,
        description: payload.description,
        location: payload.location || '',
        start: { dateTime: payload.startIso },
        end: { dateTime: payload.endIso },
      }),
    }
  );
}

// 3. Gmail
export async function sendGmailMessage(
  token: string,
  payload: { to: string; subject: string; body: string }
): Promise<{ id: string }> {
  const rfc2822 = [
    `To: ${payload.to}`,
    `Subject: ${payload.subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    payload.body,
  ].join('\r\n');

  return workspaceFetch<{ id: string }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    token,
    {
      method: 'POST',
      body: JSON.stringify({ raw: encodeBase64Url(rfc2822) }),
    }
  );
}

export async function listRecentGmailMessages(token: string, maxResults = 5): Promise<GmailMessagePreview[]> {
  const list = await workspaceFetch<{ messages?: { id: string }[] }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}`,
    token
  );
  const ids = list.messages || [];
  const results = await Promise.all(
    ids.map(async (item) => {
      const msg = await workspaceFetch<{
        id: string;
        snippet?: string;
        payload?: { headers?: { name: string; value: string }[] };
      }>(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(item.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        token
      );
      const headers = msg.payload?.headers || [];
      const getHeader = (name: string) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
      return {
        id: msg.id,
        subject: getHeader('Subject') || '(No subject)',
        from: getHeader('From') || 'Unknown sender',
        date: getHeader('Date') || '',
        snippet: msg.snippet || '',
      };
    })
  );
  return results;
}

// 4. Google Docs
export function extractGoogleResourceId(urlOrId: string): string {
  const trimmed = urlOrId.trim();
  const match = trimmed.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (match && match[1]) return match[1];
  return trimmed;
}

export async function fetchGoogleDocPreview(token: string, urlOrId: string): Promise<GoogleDocPreview> {
  const documentId = encodeURIComponent(extractGoogleResourceId(urlOrId));
  const data = await workspaceFetch<{
    documentId: string;
    title: string;
    body?: {
      content?: Array<{
        paragraph?: {
          elements?: Array<{ textRun?: { content?: string } }>;
        };
      }>;
    };
  }>(`https://docs.googleapis.com/v1/documents/${documentId}`, token);

  const chunks: string[] = [];
  for (const el of data.body?.content || []) {
    if (el.paragraph?.elements) {
      const line = el.paragraph.elements.map((e) => e.textRun?.content || '').join('');
      if (line.trim()) chunks.push(line.trim());
    }
    if (chunks.join(' ').length > 600) break;
  }

  return {
    documentId: data.documentId,
    title: data.title,
    excerpt: chunks.join('\n').slice(0, 650) || 'Document loaded with no text paragraphs.',
  };
}

// 5. Google Slides
export async function fetchGoogleSlidesPreview(token: string, urlOrId: string): Promise<GoogleSlidesPreview> {
  const presentationId = encodeURIComponent(extractGoogleResourceId(urlOrId));
  const data = await workspaceFetch<{
    presentationId: string;
    title: string;
    slides?: Array<{
      pageElements?: Array<{
        shape?: {
          text?: {
            textElements?: Array<{ textRun?: { content?: string } }>;
          };
        };
      }>;
    }>;
  }>(`https://slides.googleapis.com/v1/presentations/${presentationId}`, token);

  const slides = data.slides || [];
  const slideTitles = slides.slice(0, 8).map((slide, idx) => {
    for (const el of slide.pageElements || []) {
      const text = (el.shape?.text?.textElements || [])
        .map((t) => t.textRun?.content || '')
        .join('')
        .trim();
      if (text) return `Slide ${idx + 1}: ${text.split('\n')[0].slice(0, 80)}`;
    }
    return `Slide ${idx + 1}`;
  });

  return {
    presentationId: data.presentationId,
    title: data.title,
    slideCount: slides.length,
    slideTitles,
  };
}

// 6. Google Forms
export async function fetchGoogleFormPreview(token: string, urlOrId: string): Promise<GoogleFormPreview> {
  const formId = encodeURIComponent(extractGoogleResourceId(urlOrId));
  const data = await workspaceFetch<{
    formId: string;
    info?: { title?: string; description?: string };
    responderUri?: string;
    items?: Array<{ title?: string }>;
  }>(`https://forms.googleapis.com/v1/forms/${formId}`, token);

  const items = data.items || [];
  return {
    formId: data.formId,
    title: data.info?.title || 'Untitled Form',
    description: data.info?.description,
    questionCount: items.length,
    questions: items.slice(0, 6).map((i, idx) => `${idx + 1}. ${i.title || 'Question'}`),
    responderUri: data.responderUri,
  };
}

export async function fetchGoogleFormResponses(
  token: string,
  urlOrId: string
): Promise<GoogleFormResponseSummary[]> {
  const formId = encodeURIComponent(extractGoogleResourceId(urlOrId));
  const data = await workspaceFetch<{
    responses?: Array<{
      responseId: string;
      lastSubmittedTime: string;
      respondentEmail?: string;
      answers?: Record<string, unknown>;
    }>;
  }>(`https://forms.googleapis.com/v1/forms/${formId}/responses`, token);

  return (data.responses || []).map((r) => ({
    responseId: r.responseId,
    lastSubmittedTime: r.lastSubmittedTime,
    respondentEmail: r.respondentEmail,
    answerCount: r.answers ? Object.keys(r.answers).length : 0,
  }));
}

// 7. Google Chat (requires Business/Enterprise Workspace + Chat App config)
export const CHAT_CONSOLE_URL = `https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat?project=${firebaseConfig.projectId}`;

export async function listGoogleChatSpaces(token: string): Promise<GoogleChatSpace[]> {
  const data = await workspaceFetch<{ spaces?: GoogleChatSpace[] }>(
    'https://chat.googleapis.com/v1/spaces',
    token
  );
  return data.spaces || [];
}

export async function postGoogleChatMessage(
  token: string,
  spaceName: string,
  text: string
): Promise<{ name: string }> {
  const cleanSpace = spaceName.startsWith('spaces/') ? spaceName : `spaces/${spaceName}`;
  return workspaceFetch<{ name: string }>(
    `https://chat.googleapis.com/v1/${cleanSpace}/messages`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ text }),
    }
  );
}
