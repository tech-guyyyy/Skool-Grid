import { Timestamp } from 'firebase/firestore';

export type UserRole = 'student' | 'staff';

export interface SchoolSettings {
  schoolName: string;
  activeTerm: string;
  approvedDomains: string[];
  updatedAt?: Timestamp;
  updatedBy: string;
}

export interface AdminRecord {
  uid: string;
  email: string;
  displayName?: string;
  addedBy: string;
  inviteId?: string;
  level: 'superadmin' | 'admin';
  createdAt?: Timestamp;
}

export interface AdminInvite {
  id: string;
  email: string;
  addedBy: string;
  addedByEmail?: string;
  createdAt?: Timestamp;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  username?: string;
  usernameLower?: string;
  emailDomain: string;
  role: UserRole;
  verified: boolean;
  verifiedTick?: boolean;
  suspended: boolean;
  muted: boolean;
  school?: string;
  department?: string;
  currentLevel?: string;
  academicId?: string;
  bio?: string;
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

export type PageStatus = 'pending' | 'approved' | 'rejected';

export interface CampusPage {
  id: string;
  name: string;
  handle: string;
  handleLower: string;
  category: string;
  description: string;
  avatarUrl?: string;
  bannerUrl?: string;
  ownerId: string;
  ownerName: string;
  ownerHandle?: string;
  status: PageStatus;
  verifiedTick: boolean;
  followersCount?: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type FeedCategory =
  | 'general'
  | 'announcement'
  | 'opportunity'
  | 'academic'
  | 'event'
  | 'tutorial';

export interface FeedPost {
  id: string;
  authorType: 'user' | 'page';
  authorId: string;
  ownerUid: string;
  authorName: string;
  authorHandle: string;
  authorAvatarUrl?: string;
  authorRole: 'student' | 'staff' | 'admin' | 'page';
  verifiedTick: boolean;
  category: FeedCategory;
  text: string;
  imageUrl?: string;
  linkUrl?: string;
  linkLabel?: string;
  likesCount: number;
  commentsCount: number;
  repostsCount: number;
  pinned?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PostComment {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  verifiedTick: boolean;
  text: string;
  createdAt?: Timestamp;
}

export interface CampusEvent {
  id: string;
  kind: 'event' | 'tutorial';
  title: string;
  courseCode?: string;
  description: string;
  hostId: string;
  hostName: string;
  hostHandle: string;
  hostVerifiedTick: boolean;
  date: string;
  startTime: string;
  endTime: string;
  venue: string;
  meetLink?: string;
  imageUrl?: string;
  maxAttendees?: number;
  rsvpCount: number;
  isActive: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface EventRsvp {
  uid: string;
  eventId: string;
  userName: string;
  userHandle: string;
  createdAt?: Timestamp;
}

export interface FollowRelation {
  id: string;
  followerId: string;
  targetType: 'user' | 'page';
  targetId: string;
  targetName: string;
  targetHandle: string;
  createdAt?: Timestamp;
}

export interface DirectThread {
  id: string;
  participants: string[];
  uidA: string;
  uidAName: string;
  uidAHandle: string;
  uidAVerified?: boolean;
  uidB: string;
  uidBName: string;
  uidBHandle: string;
  uidBVerified?: boolean;
  lastMessage: string;
  lastSenderId: string;
  updatedAt?: Timestamp;
}

export interface DirectMessage {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string;
  senderHandle: string;
  text: string;
  replyToText?: string;
  status: 'sent' | 'read';
  createdAt?: Timestamp;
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
