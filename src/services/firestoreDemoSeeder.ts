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
 * 15-minute 4-digit check-in code), Campus Wave & FUTMINNA IEEE verified pages,
 * rich social feed posts with generated images, and campus events/tutorials into Firestore.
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

  // Seed Campus Wave & FUTMINNA IEEE Purple-Ticked Pages
  const demoPages = [
    {
      id: 'page-campus-wave',
      name: 'Campus Wave',
      handle: 'campuswave',
      handleLower: 'campuswave',
      category: 'Media & Campus Radio',
      description:
        'Official FUTMINNA student media collective — campus music sessions, Student Union coverage, and creative showcases across Gidan Kwano & Bosso.',
      avatarUrl: '/src/assets/images/campus_wave_avatar_1796387666781.jpg',
      followersCount: 1840,
    },
    {
      id: 'page-futminna-ieee',
      name: 'FUTMINNA IEEE',
      handle: 'futminna_ieee',
      handleLower: 'futminna_ieee',
      category: 'Tech & Engineering Society',
      description:
        'IEEE Student Branch, Federal University of Technology Minna. Robotics sprints, embedded systems labs, hackathons, and research mentorship.',
      avatarUrl: '/src/assets/images/ieee_futminna_avatar_1796387666146.jpg',
      followersCount: 1425,
    },
  ];

  for (const pg of demoPages) {
    try {
      await setDoc(doc(db, 'pages', pg.id), {
        ...pg,
        ownerId: actor.uid,
        ownerName: clampStr(actor.displayName, FIELD_LIMITS.displayName),
        ownerHandle: actor.username || 'enyiadiubt251133',
        status: 'approved',
        verifiedTick: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `pages/${pg.id}`);
    }
  }

  // Seed Campus Wave, FUTMINNA IEEE & Peer Tutorial Social Feed Posts
  const demoPosts = [
    {
      id: 'demo-post-campus-wave',
      authorType: 'page',
      authorId: 'page-campus-wave',
      ownerUid: actor.uid,
      authorName: 'Campus Wave',
      authorHandle: 'campuswave',
      authorAvatarUrl: '/src/assets/images/campus_wave_avatar_1796387666781.jpg',
      authorRole: 'page',
      verifiedTick: true,
      category: 'announcement',
      text: 'LIVE FROM GIDAN KWANO! Campus Wave Friday Acoustics, Creative Showcase & Open Mic kicks off tomorrow at 4:00 PM at the Student Union Courtyard. Bring your department squad!',
      imageUrl: '/src/assets/images/campus_wave_event_1796387666494.jpg',
      likesCount: 184,
      commentsCount: 0,
      repostsCount: 41,
      pinned: true,
    },
    {
      id: 'demo-post-ieee',
      authorType: 'page',
      authorId: 'page-futminna-ieee',
      ownerUid: actor.uid,
      authorName: 'FUTMINNA IEEE',
      authorHandle: 'futminna_ieee',
      authorAvatarUrl: '/src/assets/images/ieee_futminna_avatar_1796387666146.jpg',
      authorRole: 'page',
      verifiedTick: true,
      category: 'opportunity',
      text: 'Applications are OPEN for the FUTMINNA IEEE Embedded Systems & Robotics Hardware Sprint 2026! Hardware kits, IoT mentorship, and IEEE certificates for SICT & SEET students.',
      imageUrl: '/src/assets/images/futminna_ieee_robotics_1796387667085.jpg',
      linkUrl: 'https://www.ieee.org',
      linkLabel: 'Apply for IEEE Hardware Sprint',
      likesCount: 142,
      commentsCount: 0,
      repostsCount: 33,
      pinned: false,
    },
  ];

  for (const post of demoPosts) {
    try {
      await setDoc(doc(db, 'posts', post.id), {
        ...post,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `posts/${post.id}`);
    }
  }

  // Seed Sample Event & Peer Tutorial
  const demoEvents = [
    {
      id: 'demo-ev-tutorial-cpt311',
      kind: 'tutorial',
      title: "CPT 311 Deadlock Avoidance & Banker's Algorithm Clinic",
      courseCode: 'CPT 311',
      description:
        'Peer-led study tutorial covering safe sequences, semaphores, and past exam questions.',
      hostId: actor.uid,
      hostName: clampStr(actor.displayName, FIELD_LIMITS.displayName),
      hostHandle: actor.username || 'enyiadiubt251133',
      hostVerifiedTick: true,
      date: todayIso,
      startTime: '15:00',
      endTime: '17:00',
      venue: 'SICT Study Lounge, Gidan Kwano',
      imageUrl: '/src/assets/images/campus_tutorial_session_1796387667792.jpg',
      maxAttendees: 50,
      rsvpCount: 14,
      isActive: true,
    },
    {
      id: 'demo-ev-campus-wave',
      kind: 'event',
      title: 'Campus Wave Sunset Acoustics & Open Mic',
      description: 'Live outdoor student showcase and radio session at Gidan Kwano.',
      hostId: actor.uid,
      hostName: 'Campus Wave',
      hostHandle: 'campuswave',
      hostVerifiedTick: true,
      date: tomorrowIso,
      startTime: '16:00',
      endTime: '19:00',
      venue: 'Student Union Courtyard, Gidan Kwano',
      imageUrl: '/src/assets/images/campus_wave_event_1796387666494.jpg',
      maxAttendees: 350,
      rsvpCount: 128,
      isActive: true,
    },
  ];

  for (const ev of demoEvents) {
    try {
      await setDoc(doc(db, 'events', ev.id), {
        ...ev,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `events/${ev.id}`);
    }
  }

  return { coursesCreated: sampleCourses.length, code: demoCode };
}
