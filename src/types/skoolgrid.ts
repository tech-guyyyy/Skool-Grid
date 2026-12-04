import { Timestamp } from 'firebase/firestore';

export type UserRole = 'student' | 'staff';

export interface SchoolSettings {
  schoolName: string;
  activeTerm: string;
  approvedDomains: string[];
  updatedAt?: Timestamp;
  updatedBy: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  emailDomain: string;
  role: UserRole;
  verified: boolean;
  suspended: boolean;
  muted: boolean;
  school?: string;
  department?: string;
  currentLevel?: string;
  academicId?: string;
  photoUrl?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface LevelProgressionEntry {
  id: string;
  uid: string;
  fromLevel: string;
  toLevel: string;
  academicTerm: string;
  changedBy: string;
  recordedAt?: Timestamp;
}

export interface UserPrivateContact {
  uid: string;
  email: string;
  parentName?: string;
  parentEmail?: string;
  parentPhone?: string;
  updatedAt?: Timestamp;
}

export interface CourseClass {
  id: string;
  code: string;
  title: string;
  department?: string;
  semester?: string;
  lecturerId: string;
  lecturerName: string;
  venue?: string;
  meetLink?: string;
  chatSpaceName?: string;
  broadcastOnly: boolean;
  isActive: boolean;
  scheduleSummary?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ClassMember {
  uid: string;
  classId: string;
  lecturerId: string;
  displayName: string;
  academicId?: string;
  studentEmail?: string;
  parentName?: string;
  parentEmail?: string;
  joinedAt?: Timestamp;
}

export type MessageType = 'announcement' | 'material' | 'chat';
export type AttachmentKind = 'none' | 'doc' | 'slides' | 'form' | 'meet' | 'link';

export interface ChannelMessage {
  id: string;
  classId: string;
  senderId: string;
  senderName: string;
  senderRole: 'student' | 'staff' | 'admin';
  text: string;
  type: MessageType;
  attachmentTitle?: string;
  attachmentUrl?: string;
  attachmentKind: AttachmentKind;
  pinned: boolean;
  createdAt?: Timestamp;
}

export interface ClassSession {
  id: string;
  classId: string;
  lecturerId: string;
  topic: string;
  date: string;
  startTime: string;
  endTime: string;
  venue?: string;
  meetLink?: string;
  calendarEventId?: string;
  checkInCodeHash?: string;
  isOpen: boolean;
  expiresAt?: Timestamp;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SessionAttendance {
  uid: string;
  classId: string;
  sessionId: string;
  lecturerId: string;
  studentName: string;
  academicId?: string;
  submittedCodeHash: string;
  checkedInAt?: Timestamp;
}

export interface Assignment {
  id: string;
  classId: string;
  classCode: string;
  lecturerId: string;
  title: string;
  description?: string;
  docUrl?: string;
  formUrl?: string;
  dueDateTime: string;
  maxScore: number;
  isActive: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AssignmentSubmission {
  id: string;
  assignmentId: string;
  classId: string;
  lecturerId: string;
  studentId: string;
  studentName: string;
  academicId?: string;
  responseUrl?: string;
  notes?: string;
  status: 'submitted' | 'graded';
  submittedAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GradeRecord {
  id: string;
  studentId: string;
  studentName: string;
  classId: string;
  classCode: string;
  lecturerId: string;
  assignmentId?: string;
  title: string;
  assessmentType: 'assignment' | 'ca' | 'exam';
  score: number;
  maxScore: number;
  feedback?: string;
  published: boolean;
  parentNotified: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AppNotification {
  id: string;
  recipientId: string;
  classId?: string;
  title: string;
  body: string;
  kind: 'schedule' | 'assignment' | 'grade' | 'announcement' | 'system';
  read: boolean;
  emailDispatched: boolean;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface WorkspaceActionConfirmation {
  title: string;
  description: string;
  details: string[];
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}
