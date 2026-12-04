import {
  addDoc,
  collection,
  doc,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { db } from '../firebase';
import { UserProfile } from '../types/skoolgrid';
import { hashCheckInCode } from '../utils/crypto';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { clampStr, FIELD_LIMITS } from '../utils/validation';

/**
 * Seeds real FUTMINNA demonstration courses, scheduled lecture sessions (with an open
 * 15-minute 4-digit check-in code), channel feed messages, and assignments into Firestore
 * under the currently authenticated Admin or Verified Staff user.
 */
export async function seedFirestoreDemoData(
  actor: UserProfile
): Promise<{ coursesCreated: number; code: string }> {
  const todayIso = new Date().toISOString().slice(0, 10);
  const tomorrowIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const demoCode = '4829';

  const sampleCourses = [
    {
      id: `demo-cpt311-${actor.uid.slice(0, 6)}`,
      code: 'CPT 311',
      title: 'Operating Systems & Kernel Architecture',
      department: actor.department || 'Computer Science',
      venue: 'SICT Lecture Theatre A (Gidan Kwano)',
      broadcastOnly: false,
      scheduleSummary: 'Mon 10:00–12:00 · Thu 14:00–16:00',
    },
    {
      id: `demo-cpt313-${actor.uid.slice(0, 6)}`,
      code: 'CPT 313',
      title: 'Database Management Systems',
      department: actor.department || 'Computer Science',
      venue: 'SICT Lab 2',
      broadcastOnly: true,
      scheduleSummary: 'Tue 08:00–10:00 · Fri 11:00–13:00',
    },
  ];

  for (const c of sampleCourses) {
    try {
      await setDoc(doc(db, 'classes', c.id), {
        code: c.code,
        title: c.title,
        department: clampStr(c.department, FIELD_LIMITS.department),
        semester: 'First Semester 2026/2027',
        lecturerId: actor.uid,
        lecturerName: clampStr(actor.displayName, FIELD_LIMITS.displayName),
        venue: c.venue,
        meetLink: '',
        chatSpaceName: '',
        broadcastOnly: c.broadcastOnly,
        isActive: true,
        scheduleSummary: c.scheduleSummary,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `classes/${c.id}`);
    }

    try {
      await addDoc(collection(db, 'classes', c.id, 'messages'), {
        classId: c.id,
        senderId: actor.uid,
        senderName: clampStr(actor.displayName, FIELD_LIMITS.displayName),
        senderRole: 'staff',
        text:
          c.code === 'CPT 311'
            ? `Welcome to ${c.code}. Live check-in is open for 15 minutes with code ${demoCode}.`
            : `${c.code} channel is set to Broadcast Only for lab guides and announcements.`,
        type: 'announcement',
        attachmentKind: 'none',
        pinned: true,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `classes/${c.id}/messages`);
    }
  }

  // Create one live check-in session for CPT 311 + one upcoming session for CPT 313
  const liveClassId = sampleCourses[0].id;
  const liveSessionId = `demo-live-${actor.uid.slice(0, 6)}`;
  const codeHash = await hashCheckInCode(liveSessionId, demoCode);

  try {
    await setDoc(doc(db, 'classes', liveClassId, 'sessions', liveSessionId), {
      classId: liveClassId,
      lecturerId: actor.uid,
      topic: 'Process Scheduling & Semaphores',
      date: todayIso,
      startTime: '10:00',
      endTime: '12:00',
      venue: 'SICT Lecture Theatre A',
      meetLink: '',
      checkInCodeHash: codeHash,
      isOpen: true,
      expiresAt: Timestamp.fromMillis(Date.now() + 15 * 60 * 1000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(
      doc(db, 'classes', liveClassId, 'sessions', liveSessionId, 'secret', 'code'),
      {
        lecturerId: actor.uid,
        checkInCode: demoCode,
        updatedAt: serverTimestamp(),
      }
    );
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `classes/${liveClassId}/sessions/${liveSessionId}`
    );
  }

  const nextClassId = sampleCourses[1].id;
  const nextSessionId = `demo-next-${actor.uid.slice(0, 6)}`;
  try {
    await setDoc(doc(db, 'classes', nextClassId, 'sessions', nextSessionId), {
      classId: nextClassId,
      lecturerId: actor.uid,
      topic: 'Relational Algebra & BCNF Normalization',
      date: tomorrowIso,
      startTime: '08:00',
      endTime: '10:00',
      venue: 'SICT Lab 2',
      meetLink: '',
      isOpen: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `classes/${nextClassId}/sessions/${nextSessionId}`
    );
  }

  // Seed one assignment
  const assignId = `demo-assign-${actor.uid.slice(0, 6)}`;
  try {
    await setDoc(doc(db, 'assignments', assignId), {
      classId: liveClassId,
      classCode: 'CPT 311',
      lecturerId: actor.uid,
      title: 'Round-Robin CPU Scheduler Implementation',
      description: 'Submit your scheduling trace and latency analysis before the deadline.',
      docUrl: '',
      formUrl: '',
      dueDateTime: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString().slice(0, 16),
      maxScore: 30,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `assignments/${assignId}`);
  }

  return { coursesCreated: sampleCourses.length, code: demoCode };
}
