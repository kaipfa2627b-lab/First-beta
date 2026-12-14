import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  deleteDoc,
} from 'firebase/firestore';
import type {
  MappeNote,
  OrdnerMappe,
  ScannedDocRecord,
  ScheduleDay,
  ScheduleEntry,
} from '../types/os';
import { db, handleFirestoreError, OperationType } from './firebase';

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const TIME_HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function sanitizeFirestoreId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  if (VALID_ID_RE.test(cleaned)) return cleaned;
  return `${fallbackPrefix}_${Date.now()}`;
}

function toMillis(val: unknown, fallback = Date.now()): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (
    typeof val === 'object' &&
    val !== null &&
    'toMillis' in val &&
    typeof (val as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return fallback;
}

function sanitizeTime(raw: string | undefined, fallback: string): string {
  const val = String(raw || '').trim();
  return TIME_HHMM_RE.test(val) ? val : fallback;
}

function sanitizeColor(raw: string | undefined, fallback = '#0284C7'): string {
  const val = String(raw || '').trim();
  return HEX_COLOR_RE.test(val) ? val : fallback;
}

function normalizeSchedulePayload(uid: string, entry: ScheduleEntry) {
  const day = Number.isFinite(entry.day)
    ? (Math.min(4, Math.max(0, Math.round(entry.day))) as ScheduleDay)
    : 0;
  return {
    ownerId: uid,
    day,
    startTime: sanitizeTime(entry.startTime, '08:00'),
    endTime: sanitizeTime(entry.endTime, '09:30'),
    subject: (entry.subject.trim() || 'Unterricht').slice(0, 120),
    ce: (entry.ce || '').trim().slice(0, 60),
    room: (entry.room || '').trim().slice(0, 60),
    teacher: (entry.teacher || '').trim().slice(0, 100),
    color: sanitizeColor(entry.color, '#0284C7'),
    note: (entry.note || '').trim().slice(0, 300),
  };
}

function normalizeScannedDocPayload(uid: string, docRecord: ScannedDocRecord) {
  const validStatus: ScannedDocRecord['syncStatus'] =
    docRecord.syncStatus === 'local' ||
    docRecord.syncStatus === 'pending' ||
    docRecord.syncStatus === 'scanning' ||
    docRecord.syncStatus === 'synced' ||
    docRecord.syncStatus === 'docs_linked'
      ? docRecord.syncStatus
      : 'synced';

  const base: {
    ownerId: string;
    title: string;
    subject: string;
    content: string;
    sourceDevice: 'smartphone' | 'tablet';
    syncStatus: ScannedDocRecord['syncStatus'];
    googleDocId?: string;
    googleDocUrl?: string;
  } = {
    ownerId: uid,
    title: (docRecord.title.trim() || 'Arbeitsblatt').slice(0, 200),
    subject: (docRecord.subject || 'Allgemein').trim().slice(0, 120),
    content: (docRecord.content || '').slice(0, 100000),
    sourceDevice: docRecord.sourceDevice === 'tablet' ? 'tablet' : 'smartphone',
    syncStatus: validStatus,
  };

  if (docRecord.googleDocId) {
    base.googleDocId = docRecord.googleDocId.trim().slice(0, 160);
  }
  if (docRecord.googleDocUrl) {
    base.googleDocUrl = docRecord.googleDocUrl.trim().slice(0, 500);
  }
  return base;
}

export async function upsertUserProfile(user: User): Promise<void> {
  if (!user.uid || !user.emailVerified || !user.email) return;
  const uid = sanitizeFirestoreId(user.uid, 'user');
  const docPath = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  const email = user.email.trim().slice(0, 254);
  const displayName = (user.displayName || email.split('@')[0] || 'LernOS').trim().slice(0, 120);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }

  if (!snap.exists()) {
    try {
      await setDoc(ref, {
        uid,
        email,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
    return;
  }

  const prev = snap.data() as { email?: string; displayName?: string };
  if (prev.email === email && prev.displayName === displayName) return;

  try {
    await updateDoc(ref, {
      email,
      displayName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

// ==========================================
// SCHEDULE ENTRIES CLOUD SYNC
// ==========================================

export async function syncScheduleToCloud(
  uid: string,
  entries: ScheduleEntry[]
): Promise<void> {
  const ownerId = sanitizeFirestoreId(uid, 'user');
  const colPath = `users/${ownerId}/scheduleEntries`;
  const colRef = collection(db, 'users', ownerId, 'scheduleEntries');

  let existingSnap;
  try {
    existingSnap = await getDocs(
      query(colRef, where('ownerId', '==', ownerId), limit(100))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }

  const existingById = new Map<string, Record<string, unknown>>();
  existingSnap.forEach((d) => {
    existingById.set(d.id, d.data() as Record<string, unknown>);
  });

  const targetIds = new Set<string>();
  const batch = writeBatch(db);
  let opCount = 0;

  for (const entry of entries.slice(0, 100)) {
    const entryId = sanitizeFirestoreId(entry.id, 'tt');
    targetIds.add(entryId);
    const payload = normalizeSchedulePayload(ownerId, entry);
    const ref = doc(db, 'users', ownerId, 'scheduleEntries', entryId);
    const prev = existingById.get(entryId);

    if (!prev) {
      batch.set(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      opCount++;
    } else {
      const changed =
        prev.day !== payload.day ||
        prev.startTime !== payload.startTime ||
        prev.endTime !== payload.endTime ||
        prev.subject !== payload.subject ||
        (prev.ce || '') !== payload.ce ||
        (prev.room || '') !== payload.room ||
        (prev.teacher || '') !== payload.teacher ||
        prev.color !== payload.color ||
        (prev.note || '') !== payload.note;

      if (changed) {
        batch.update(ref, {
          day: payload.day,
          startTime: payload.startTime,
          endTime: payload.endTime,
          subject: payload.subject,
          ce: payload.ce,
          room: payload.room,
          teacher: payload.teacher,
          color: payload.color,
          note: payload.note,
          updatedAt: serverTimestamp(),
        });
        opCount++;
      }
    }
  }

  for (const existingId of existingById.keys()) {
    if (!targetIds.has(existingId)) {
      batch.delete(doc(db, 'users', ownerId, 'scheduleEntries', existingId));
      opCount++;
    }
  }

  if (opCount === 0) return;

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, colPath);
  }
}

export function subscribeCloudSchedule(
  uid: string,
  onData: (entries: ScheduleEntry[]) => void
): () => void {
  const ownerId = sanitizeFirestoreId(uid, 'user');
  const colPath = `users/${ownerId}/scheduleEntries`;
  const q = query(
    collection(db, 'users', ownerId, 'scheduleEntries'),
    where('ownerId', '==', ownerId),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: ScheduleEntry[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          day: Math.min(4, Math.max(0, Number(data.day) || 0)) as ScheduleDay,
          startTime: String(data.startTime || '08:00'),
          endTime: String(data.endTime || '09:30'),
          subject: String(data.subject || ''),
          ce: data.ce ? String(data.ce) : undefined,
          room: String(data.room || ''),
          teacher: String(data.teacher || ''),
          color: String(data.color || '#0284C7'),
          note: data.note ? String(data.note) : undefined,
        };
      });
      onData(items.sort((a, b) => a.day - b.day || a.startTime.localeCompare(b.startTime)));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  );
}

// ==========================================
// SCANNED DOCS CLOUD SYNC
// ==========================================

export async function upsertScannedDocToCloud(
  uid: string,
  docRecord: ScannedDocRecord
): Promise<void> {
  const ownerId = sanitizeFirestoreId(uid, 'user');
  const docId = sanitizeFirestoreId(docRecord.id, 'scan');
  const docPath = `users/${ownerId}/scannedDocs/${docId}`;
  const ref = doc(db, 'users', ownerId, 'scannedDocs', docId);
  const payload = normalizeScannedDocPayload(ownerId, docRecord);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }

  if (!snap.exists()) {
    try {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
    return;
  }

  const updateFields: Record<string, unknown> = {
    title: payload.title,
    subject: payload.subject,
    content: payload.content,
    sourceDevice: payload.sourceDevice,
    syncStatus: payload.syncStatus,
    updatedAt: serverTimestamp(),
  };
  if (payload.googleDocId !== undefined) {
    updateFields.googleDocId = payload.googleDocId;
  }
  if (payload.googleDocUrl !== undefined) {
    updateFields.googleDocUrl = payload.googleDocUrl;
  }

  try {
    await updateDoc(ref, updateFields);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteScannedDocInCloud(uid: string, docIdRaw: string): Promise<void> {
  const ownerId = sanitizeFirestoreId(uid, 'user');
  const docId = sanitizeFirestoreId(docIdRaw, 'scan');
  const docPath = `users/${ownerId}/scannedDocs/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', ownerId, 'scannedDocs', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export function subscribeCloudScannedDocs(
  uid: string,
  onData: (docs: ScannedDocRecord[]) => void
): () => void {
  const ownerId = sanitizeFirestoreId(uid, 'user');
  const colPath = `users/${ownerId}/scannedDocs`;
  const q = query(
    collection(db, 'users', ownerId, 'scannedDocs'),
    where('ownerId', '==', ownerId),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: ScannedDocRecord[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          title: String(data.title || 'Arbeitsblatt'),
          subject: String(data.subject || 'Allgemein'),
          content: String(data.content || ''),
          googleDocId: data.googleDocId ? String(data.googleDocId) : undefined,
          googleDocUrl: data.googleDocUrl ? String(data.googleDocUrl) : undefined,
          sourceDevice: data.sourceDevice === 'tablet' ? 'tablet' : 'smartphone',
          syncStatus:
            (data.syncStatus as ScannedDocRecord['syncStatus']) || 'synced',
          createdAt: toMillis(data.createdAt),
          updatedAt: toMillis(data.updatedAt),
        };
      });
      onData(items.sort((a, b) => b.updatedAt - a.updatedAt));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  );
}

// ==========================================
// MEIN ORDNER MAPPEN & NOTES CLOUD SYNC
// ==========================================

export async function upsertMappeToCloud(uid: string, mappe: OrdnerMappe): Promise<void> {
  const ownerId = sanitizeFirestoreId(uid, 'user');
  const mappeId = sanitizeFirestoreId(mappe.id, 'mappe');
  const mappePath = `users/${ownerId}/mappen/${mappeId}`;
  const mappeRef = doc(db, 'users', ownerId, 'mappen', mappeId);

  const ce = (mappe.ce.trim() || 'CE').slice(0, 80);
  const subject = (mappe.subject || ce).trim().slice(0, 120);
  const teacher = (mappe.teacher || '').trim().slice(0, 100);
  const color = sanitizeColor(mappe.color, '#0284C7');

  let snap;
  try {
    snap = await getDoc(mappeRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, mappePath);
  }

  if (!snap.exists()) {
    try {
      await setDoc(mappeRef, {
        ownerId,
        ce,
        subject,
        teacher,
        color,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, mappePath);
    }
  } else {
    try {
      await updateDoc(mappeRef, {
        ce,
        subject,
        teacher,
        color,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, mappePath);
    }
  }

  // Sync subcollection notes after parent exists
  const notesPath = `${mappePath}/notes`;
  const notesColRef = collection(db, 'users', ownerId, 'mappen', mappeId, 'notes');
  let existingNotesSnap;
  try {
    existingNotesSnap = await getDocs(
      query(notesColRef, where('ownerId', '==', ownerId), limit(100))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, notesPath);
  }

  const existingById = new Map<string, Record<string, unknown>>();
  existingNotesSnap.forEach((d) => existingById.set(d.id, d.data() as Record<string, unknown>));

  const targetNoteIds = new Set<string>();
  const batch = writeBatch(db);
  let opCount = 0;

  for (const n of mappe.notes.slice(0, 100)) {
    const noteId = sanitizeFirestoreId(n.id, 'note');
    targetNoteIds.add(noteId);
    const noteRef = doc(db, 'users', ownerId, 'mappen', mappeId, 'notes', noteId);
    const title = (n.title.trim() || 'Notiz').slice(0, 200);
    const content = (n.content || '').slice(0, 20000);
    const attachmentType: MappeNote['attachmentType'] =
      n.attachmentType === 'collegeblock' ||
      n.attachmentType === 'scan' ||
      n.attachmentType === 'pdf' ||
      n.attachmentType === 'doc' ||
      n.attachmentType === 'note'
        ? n.attachmentType
        : 'note';
    const notebookName = n.notebookName ? n.notebookName.trim().slice(0, 120) : undefined;
    const pageNumber =
      typeof n.pageNumber === 'number' && Number.isFinite(n.pageNumber)
        ? Math.min(9999, Math.max(1, Math.round(n.pageNumber)))
        : undefined;
    const attachmentName = n.attachmentName ? n.attachmentName.trim().slice(0, 200) : undefined;

    const noteFields: Record<string, unknown> = {
      title,
      content,
      attachmentType,
    };
    if (notebookName) noteFields.notebookName = notebookName;
    if (pageNumber !== undefined) noteFields.pageNumber = pageNumber;
    if (attachmentName) noteFields.attachmentName = attachmentName;

    const prev = existingById.get(noteId);
    if (!prev) {
      batch.set(noteRef, {
        ownerId,
        mappeId,
        ...noteFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      opCount++;
    } else {
      const changed =
        prev.title !== title ||
        prev.content !== content ||
        (prev.attachmentType || 'note') !== attachmentType ||
        (prev.notebookName || undefined) !== notebookName ||
        (prev.pageNumber ?? undefined) !== pageNumber ||
        (prev.attachmentName || undefined) !== attachmentName;

      if (changed) {
        batch.update(noteRef, {
          ...noteFields,
          updatedAt: serverTimestamp(),
        });
        opCount++;
      }
    }
  }

  for (const oldId of existingById.keys()) {
    if (!targetNoteIds.has(oldId)) {
      batch.delete(doc(db, 'users', ownerId, 'mappen', mappeId, 'notes', oldId));
      opCount++;
    }
  }

  if (opCount > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, notesPath);
    }
  }
}

export async function deleteMappeInCloud(uid: string, mappeIdRaw: string): Promise<void> {
  const ownerId = sanitizeFirestoreId(uid, 'user');
  const mappeId = sanitizeFirestoreId(mappeIdRaw, 'mappe');
  const mappePath = `users/${ownerId}/mappen/${mappeId}`;
  const notesPath = `${mappePath}/notes`;
  const notesColRef = collection(db, 'users', ownerId, 'mappen', mappeId, 'notes');

  let notesSnap;
  try {
    notesSnap = await getDocs(
      query(notesColRef, where('ownerId', '==', ownerId), limit(100))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, notesPath);
  }

  const batch = writeBatch(db);
  notesSnap.forEach((n) => batch.delete(n.ref));
  batch.delete(doc(db, 'users', ownerId, 'mappen', mappeId));

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, mappePath);
  }
}

export async function fetchMappeNotesFromCloud(
  uid: string,
  mappeIdRaw: string
): Promise<MappeNote[]> {
  const ownerId = sanitizeFirestoreId(uid, 'user');
  const mappeId = sanitizeFirestoreId(mappeIdRaw, 'mappe');
  const notesPath = `users/${ownerId}/mappen/${mappeId}/notes`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'users', ownerId, 'mappen', mappeId, 'notes'),
        where('ownerId', '==', ownerId),
        limit(100)
      )
    );
    const notes: MappeNote[] = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const attType = data.attachmentType;
      return {
        id: d.id,
        title: String(data.title || 'Notiz'),
        content: String(data.content || ''),
        attachmentType:
          attType === 'collegeblock' ||
          attType === 'scan' ||
          attType === 'pdf' ||
          attType === 'doc' ||
          attType === 'note'
            ? attType
            : undefined,
        notebookName: data.notebookName ? String(data.notebookName) : undefined,
        pageNumber:
          typeof data.pageNumber === 'number' && Number.isFinite(data.pageNumber)
            ? data.pageNumber
            : undefined,
        attachmentName: data.attachmentName ? String(data.attachmentName) : undefined,
        createdAt: toMillis(data.createdAt),
      };
    });
    return notes.sort((a, b) => b.createdAt - a.createdAt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, notesPath);
  }
}

export function subscribeCloudMappen(
  uid: string,
  onData: (mappen: OrdnerMappe[]) => void
): () => void {
  const ownerId = sanitizeFirestoreId(uid, 'user');
  const colPath = `users/${ownerId}/mappen`;
  const q = query(
    collection(db, 'users', ownerId, 'mappen'),
    where('ownerId', '==', ownerId),
    limit(100)
  );

  return onSnapshot(
    q,
    async (snapshot) => {
      try {
        const list: OrdnerMappe[] = await Promise.all(
          snapshot.docs.map(async (d) => {
            const data = d.data() as Record<string, unknown>;
            const notes = await fetchMappeNotesFromCloud(ownerId, d.id);
            return {
              id: d.id,
              ce: String(data.ce || 'CE'),
              subject: String(data.subject || ''),
              teacher: String(data.teacher || ''),
              color: String(data.color || '#0284C7'),
              notes,
              createdAt: toMillis(data.createdAt),
              updatedAt: toMillis(data.updatedAt),
            };
          })
        );
        onData(list.sort((a, b) => b.updatedAt - a.updatedAt));
      } catch (err) {
        console.error('Failed loading mappen notes:', err);
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  );
}
