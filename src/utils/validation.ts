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

export const FIELD_LIMITS = {
  schoolName: 120,
  school: 120,
  activeTerm: 80,
  displayName: 100,
  emailDomain: 100,
  department: 100,
  currentLevel: 32,
  academicId: 64,
  email: 200,
  parentPhone: 32,
  courseCode: 24,
  courseTitle: 140,
  venue: 120,
  url: 400,
  messageText: 2000,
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
