/**
 * Defensive payload sanitization & boundary validation synchronized with firebase-blueprint.json
 */

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export function sanitizeId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned || `id-${Date.now()}`;
}

export function clampStr(val: string | undefined | null, maxLen: number): string {
  if (!val) return '';
  return val.trim().slice(0, maxLen);
}

export function extractEmailDomain(email: string | null | undefined): string {
  if (!email || !email.includes('@')) return '';
  return email.split('@')[1].trim().toLowerCase();
}

export function isDomainApproved(email: string | null | undefined, approvedDomains: string[]): boolean {
  const domain = extractEmailDomain(email);
  if (!domain) return false;
  return approvedDomains.some((d) => {
    const clean = d.trim().toLowerCase().replace(/^@/, '');
    return domain === clean || domain.endsWith(`.${clean}`);
  });
}

/**
 * Generates an interactive campus @username by modifying the student/staff email local part.
 * Example: enyiadiubt251133@st.futminna.edu.ng -> enyiadiubt251133
 * Example: amina.abdullahi@st.futminna.edu.ng -> amina_abdullahi
 */
export function deriveUsernameFromEmail(email: string | null | undefined, fallbackName?: string): string {
  const local = (email || '').split('@')[0] || fallbackName || 'futminna_user';
  const normalized = local
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
  return normalized.length >= 3 ? normalized : `fut_${normalized || 'student'}`;
}

export function sanitizeHandleInput(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
}

export function isSafeHttpUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/src/assets/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const FIELD_LIMITS = {
  schoolName: 120,
  school: 120,
  activeTerm: 80,
  displayName: 100,
  username: 32,
  bio: 280,
  emailDomain: 100,
  department: 100,
  currentLevel: 32,
  academicId: 64,
  email: 200,
  parentPhone: 32,
  courseCode: 24,
  courseTitle: 140,
  venue: 120,
  url: 500,
  messageText: 2000,
  postText: 1500,
  commentText: 600,
  pageName: 80,
  pageCategory: 60,
  pageDescription: 400,
  eventTitle: 140,
  eventDescription: 1200,
  attachmentTitle: 160,
  topic: 160,
  assignmentTitle: 160,
  assignmentDescription: 2000,
  notes: 1500,
  feedback: 1000,
  notificationTitle: 140,
  notificationBody: 600,
} as const;

export const FUTMINNA_SCHOOLS = [
  'School of Information & Communication Technology (SICT)',
  'School of Engineering & Engineering Technology (SEET)',
  'School of Infrastructure, Process Engineering & Technology (SIPET)',
  'School of Physical Sciences (SPS)',
  'School of Life Sciences (SLS)',
  'School of Agriculture & Agricultural Technology (SAAT)',
  'School of Environmental Technology (SET)',
  'School of Entrepreneurship & Management Technology (SEMT)',
  'School of Science & Technology Education (SSTE)',
  'Postgraduate School',
] as const;

export const ACADEMIC_LEVELS = [
  '100 Level',
  '200 Level',
  '300 Level',
  '400 Level',
  '500 Level',
  'Postgraduate',
] as const;

export const PAGE_CATEGORIES = [
  'Media & Campus Radio',
  'Tech & Engineering Society',
  'Academic & Study Guild',
  'Student Club & Community',
  'Sports & Recreation',
  'Faculty & Department',
] as const;
