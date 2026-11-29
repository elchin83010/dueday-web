import {
  normalizePlanCategory,
  normalizePlanUrgency,
  type BackupData,
  type Deadline,
  type Debt,
  type DeletedDeadlineRecord,
  type GradeComponent,
  type PersonalPlan,
  type ProcessedEmailRecord,
  type QuickLink,
  type ScheduleItem,
  type StudySubject,
  type StudySubjectWithComponents,
} from '../types/models';
import { normalizeDebtFields, normalizeDebtRecord } from '../utils/debtHelper';

const DB_NAME = 'dueday_web_database';
const DB_VERSION = 5;
const PROCESSED_EMAIL_RETENTION_MS = 60 * 24 * 60 * 60 * 1000;

export const STORES = {
  DEADLINES: 'deadlines',
  SCHEDULE_ITEMS: 'schedule_items',
  PERSONAL_PLANS: 'personal_plans',
  DEBTS: 'debts',
  QUICK_LINKS: 'quick_links',
  STUDY_SUBJECTS: 'study_subjects',
  GRADE_COMPONENTS: 'grade_components',
  PROCESSED_EMAILS: 'processed_emails',
  DELETED_DEADLINES: 'deleted_deadlines',
} as const;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = request.result;
      const isFresh = event.oldVersion === 0;

      if (!db.objectStoreNames.contains(STORES.DEADLINES)) {
        db.createObjectStore(STORES.DEADLINES, { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains(STORES.SCHEDULE_ITEMS)) {
        db.createObjectStore(STORES.SCHEDULE_ITEMS, { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains(STORES.PERSONAL_PLANS)) {
        db.createObjectStore(STORES.PERSONAL_PLANS, { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains(STORES.DEBTS)) {
        db.createObjectStore(STORES.DEBTS, { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains(STORES.QUICK_LINKS)) {
        const quickLinksStore = db.createObjectStore(STORES.QUICK_LINKS, {
          keyPath: 'id',
          autoIncrement: true,
        });
        if (isFresh) {
          quickLinksStore.add({ title: 'Moodle / LMS', url: '' });
          quickLinksStore.add({ title: 'Portal', url: '' });
        }
      }
      if (!db.objectStoreNames.contains(STORES.STUDY_SUBJECTS)) {
        db.createObjectStore(STORES.STUDY_SUBJECTS, { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains(STORES.GRADE_COMPONENTS)) {
        const compStore = db.createObjectStore(STORES.GRADE_COMPONENTS, {
          keyPath: 'id',
          autoIncrement: true,
        });
        compStore.createIndex('subjectId', 'subjectId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.PROCESSED_EMAILS)) {
        db.createObjectStore(STORES.PROCESSED_EMAILS, { keyPath: 'messageId' });
      }
      if (!db.objectStoreNames.contains(STORES.DELETED_DEADLINES)) {
        db.createObjectStore(STORES.DELETED_DEADLINES, { keyPath: 'canonicalKey' });
      }

      // Migration v1 -> v2: backfill category & urgency on existing personal_plans without data loss
      if (event.oldVersion > 0 && event.oldVersion < 2 && request.transaction) {
        const plansStore = request.transaction.objectStore(STORES.PERSONAL_PLANS);
        const cursorReq = plansStore.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) return;
          const record = cursor.value as Partial<PersonalPlan> & { id: number };
          const nextCategory = normalizePlanCategory(record.category);
          const nextUrgency = normalizePlanUrgency(record.urgency);
          if (record.category !== nextCategory || record.urgency !== nextUrgency) {
            cursor.update({
              ...record,
              category: nextCategory,
              urgency: nextUrgency,
            });
          }
          cursor.continue();
        };
      }

      // Migration -> v4: remove university-specific default SoliClub quick link while preserving user links
      if (event.oldVersion > 0 && event.oldVersion < 4 && request.transaction) {
        const linksStore = request.transaction.objectStore(STORES.QUICK_LINKS);
        const cursorReq = linksStore.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) return;
          const record = cursor.value as Partial<QuickLink>;
          const normTitle = (record.title ?? '').trim().toLowerCase();
          const normUrl = (record.url ?? '').trim().toLowerCase();
          if (normTitle === 'soliclub' && normUrl.includes('soliclub.com')) {
            cursor.delete();
          }
          cursor.continue();
        };
      }

      // Migration -> v5: backfill direction, amountValue, currency on existing debts without data loss
      if (event.oldVersion > 0 && event.oldVersion < 5 && request.transaction) {
        const debtsStore = request.transaction.objectStore(STORES.DEBTS);
        const cursorReq = debtsStore.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) return;
          const record = cursor.value as Partial<Debt> & { id: number };
          const normalized = normalizeDebtRecord(record);
          cursor.update(normalized);
          cursor.continue();
        };
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Failed to open IndexedDB'));
    };
  });

  return dbPromise;
}

function reqToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, 'readonly');
  return reqToPromise(tx.objectStore(storeName).getAll() as IDBRequest<T[]>);
}

async function addToStore<T extends { id?: number }>(
  storeName: string,
  item: Omit<T, 'id'>
): Promise<number> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, 'readwrite');
  const key = await reqToPromise(tx.objectStore(storeName).add(item));
  await txDone(tx);
  return Number(key);
}

async function putInStore<T extends { id: number }>(
  storeName: string,
  item: T
): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).put(item);
  await txDone(tx);
}

async function deleteFromStore(storeName: string, id: number): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).delete(id);
  await txDone(tx);
}

export const dbApi = {
  init: async (): Promise<void> => {
    await openDatabase();
  },

  // Deadlines
  getAllDeadlines: async (): Promise<Deadline[]> => {
    return getAllFromStore<Deadline>(STORES.DEADLINES);
  },

  addDeadline: async (item: Omit<Deadline, 'id'>): Promise<number> => {
    return addToStore<Deadline>(STORES.DEADLINES, item);
  },

  updateDeadline: async (item: Deadline): Promise<void> => {
    return putInStore(STORES.DEADLINES, item);
  },

  setDeadlineCompleted: async (
    id: number,
    isCompleted: boolean,
    completedAt: number
  ): Promise<void> => {
    const db = await openDatabase();
    const tx = db.transaction(STORES.DEADLINES, 'readwrite');
    const store = tx.objectStore(STORES.DEADLINES);
    const existing = (await reqToPromise(store.get(id))) as Deadline | undefined;
    if (existing) {
      store.put({ ...existing, isCompleted, completedAt });
    }
    await txDone(tx);
  },

  deleteDeadline: async (id: number): Promise<void> => {
    return deleteFromStore(STORES.DEADLINES, id);
  },

  deleteDeadlinesByIds: async (ids: number[]): Promise<void> => {
    if (ids.length === 0) return;
    const db = await openDatabase();
    const tx = db.transaction(STORES.DEADLINES, 'readwrite');
    const store = tx.objectStore(STORES.DEADLINES);
    for (const id of ids) {
      store.delete(id);
    }
    await txDone(tx);
  },

  // Schedule items
  getAllScheduleItems: async (): Promise<ScheduleItem[]> => {
    const items = await getAllFromStore<ScheduleItem>(STORES.SCHEDULE_ITEMS);
    return items.sort(
      (a, b) => a.dayOfWeek - b.dayOfWeek || a.time.localeCompare(b.time) || a.id - b.id
    );
  },

  addScheduleItem: async (item: Omit<ScheduleItem, 'id'>): Promise<number> => {
    return addToStore<ScheduleItem>(STORES.SCHEDULE_ITEMS, item);
  },

  addScheduleItems: async (items: Array<Omit<ScheduleItem, 'id'>>): Promise<void> => {
    if (items.length === 0) return;
    const db = await openDatabase();
    const tx = db.transaction(STORES.SCHEDULE_ITEMS, 'readwrite');
    const store = tx.objectStore(STORES.SCHEDULE_ITEMS);
    for (const item of items) {
      store.add(item);
    }
    await txDone(tx);
  },

  updateScheduleItem: async (item: ScheduleItem): Promise<void> => {
    return putInStore(STORES.SCHEDULE_ITEMS, item);
  },

  deleteScheduleItem: async (id: number): Promise<void> => {
    return deleteFromStore(STORES.SCHEDULE_ITEMS, id);
  },

  // Personal plans (Notes)
  getAllPersonalPlans: async (): Promise<PersonalPlan[]> => {
    const items = await getAllFromStore<PersonalPlan>(STORES.PERSONAL_PLANS);
    return items
      .map((item) => ({
        ...item,
        category: normalizePlanCategory(item.category),
        urgency: normalizePlanUrgency(item.urgency),
      }))
      .sort((a, b) => Number(a.isDone) - Number(b.isDone) || b.id - a.id);
  },

  getAllPersonalPlansAsc: async (): Promise<PersonalPlan[]> => {
    const items = await getAllFromStore<PersonalPlan>(STORES.PERSONAL_PLANS);
    return items
      .map((item) => ({
        ...item,
        category: normalizePlanCategory(item.category),
        urgency: normalizePlanUrgency(item.urgency),
      }))
      .sort((a, b) => a.id - b.id);
  },

  addPersonalPlan: async (item: Omit<PersonalPlan, 'id'>): Promise<number> => {
    return addToStore<PersonalPlan>(STORES.PERSONAL_PLANS, {
      ...item,
      category: normalizePlanCategory(item.category),
      urgency: normalizePlanUrgency(item.urgency),
    });
  },

  addPersonalPlans: async (items: Array<Omit<PersonalPlan, 'id'>>): Promise<void> => {
    if (items.length === 0) return;
    const db = await openDatabase();
    const tx = db.transaction(STORES.PERSONAL_PLANS, 'readwrite');
    const store = tx.objectStore(STORES.PERSONAL_PLANS);
    for (const item of items) {
      store.add({
        ...item,
        category: normalizePlanCategory(item.category),
        urgency: normalizePlanUrgency(item.urgency),
      });
    }
    await txDone(tx);
  },

  updatePersonalPlan: async (item: PersonalPlan): Promise<void> => {
    return putInStore(STORES.PERSONAL_PLANS, {
      ...item,
      category: normalizePlanCategory(item.category),
      urgency: normalizePlanUrgency(item.urgency),
    });
  },

  deletePersonalPlan: async (id: number): Promise<void> => {
    return deleteFromStore(STORES.PERSONAL_PLANS, id);
  },

  // Debts
  getAllDebts: async (): Promise<Debt[]> => {
    const items = await getAllFromStore<Partial<Debt> & { id: number }>(STORES.DEBTS);
    return items
      .map(normalizeDebtRecord)
      .sort((a, b) => Number(a.isRepaid) - Number(b.isRepaid) || b.id - a.id);
  },

  getAllDebtsAsc: async (): Promise<Debt[]> => {
    const items = await getAllFromStore<Partial<Debt> & { id: number }>(STORES.DEBTS);
    return items.map(normalizeDebtRecord).sort((a, b) => a.id - b.id);
  },

  addDebt: async (item: Omit<Debt, 'id'>): Promise<number> => {
    return addToStore<Debt>(STORES.DEBTS, normalizeDebtFields(item));
  },

  updateDebt: async (item: Debt): Promise<void> => {
    return putInStore(STORES.DEBTS, normalizeDebtRecord(item));
  },

  deleteDebt: async (id: number): Promise<void> => {
    return deleteFromStore(STORES.DEBTS, id);
  },

  // Quick links
  getAllQuickLinks: async (): Promise<QuickLink[]> => {
    const items = await getAllFromStore<QuickLink>(STORES.QUICK_LINKS);
    return items.sort((a, b) => a.id - b.id);
  },

  addQuickLink: async (item: Omit<QuickLink, 'id'>): Promise<number> => {
    return addToStore<QuickLink>(STORES.QUICK_LINKS, item);
  },

  updateQuickLink: async (item: QuickLink): Promise<void> => {
    return putInStore(STORES.QUICK_LINKS, item);
  },

  deleteQuickLink: async (id: number): Promise<void> => {
    return deleteFromStore(STORES.QUICK_LINKS, id);
  },

  // Processed emails (14-day Gmail dedup, retained 60 days)
  getProcessedEmailIds: async (): Promise<Set<string>> => {
    const records = await getAllFromStore<ProcessedEmailRecord>(STORES.PROCESSED_EMAILS);
    return new Set(records.map((r) => r.messageId).filter(Boolean));
  },

  markProcessedEmails: async (messageIds: string[], now = Date.now()): Promise<void> => {
    const uniqueIds = Array.from(new Set(messageIds.map((id) => id.trim()).filter(Boolean)));
    if (uniqueIds.length === 0) return;

    const db = await openDatabase();
    const tx = db.transaction(STORES.PROCESSED_EMAILS, 'readwrite');
    const store = tx.objectStore(STORES.PROCESSED_EMAILS);

    for (const messageId of uniqueIds) {
      store.put({ messageId, processedAt: now } satisfies ProcessedEmailRecord);
    }

    // Prune entries older than 60 days (parity with Android MailChecker.kt)
    const cutoff = now - PROCESSED_EMAIL_RETENTION_MS;
    const cursorReq = store.openCursor();
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor) return;
      const rec = cursor.value as ProcessedEmailRecord;
      if (typeof rec.processedAt === 'number' && rec.processedAt < cutoff) {
        cursor.delete();
      }
      cursor.continue();
    };

    await txDone(tx);
  },

  // Deleted deadlines (prevents deleted items from reappearing on future email scans)
  getDeletedDeadlineKeys: async (): Promise<Set<string>> => {
    const records = await getAllFromStore<DeletedDeadlineRecord>(STORES.DELETED_DEADLINES);
    return new Set(records.map((r) => r.canonicalKey).filter(Boolean));
  },

  markDeletedDeadlineKey: async (canonicalKey: string, now = Date.now()): Promise<void> => {
    const clean = canonicalKey.trim();
    if (!clean) return;
    const db = await openDatabase();
    const tx = db.transaction(STORES.DELETED_DEADLINES, 'readwrite');
    tx.objectStore(STORES.DELETED_DEADLINES).put({
      canonicalKey: clean,
      deletedAt: now,
    } satisfies DeletedDeadlineRecord);
    await txDone(tx);
  },

  removeDeletedDeadlineKey: async (canonicalKey: string): Promise<void> => {
    const clean = canonicalKey.trim();
    if (!clean) return;
    const db = await openDatabase();
    const tx = db.transaction(STORES.DELETED_DEADLINES, 'readwrite');
    tx.objectStore(STORES.DELETED_DEADLINES).delete(clean);
    await txDone(tx);
  },

  // Study subjects & grade components
  getSubjectsWithComponents: async (): Promise<StudySubjectWithComponents[]> => {
    const db = await openDatabase();
    const tx = db.transaction([STORES.STUDY_SUBJECTS, STORES.GRADE_COMPONENTS], 'readonly');
    const [subjects, components] = await Promise.all([
      reqToPromise(tx.objectStore(STORES.STUDY_SUBJECTS).getAll() as IDBRequest<StudySubject[]>),
      reqToPromise(tx.objectStore(STORES.GRADE_COMPONENTS).getAll() as IDBRequest<GradeComponent[]>),
    ]);

    const bySubject = new Map<number, GradeComponent[]>();
    for (const comp of components) {
      const list = bySubject.get(comp.subjectId) ?? [];
      list.push(comp);
      bySubject.set(comp.subjectId, list);
    }

    return subjects
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
      .map((subject) => ({
        subject,
        components: (bySubject.get(subject.id) ?? []).sort(
          (a, b) => a.sortOrder - b.sortOrder || a.id - b.id
        ),
      }));
  },

  addStudySubject: async (item: Omit<StudySubject, 'id'>): Promise<number> => {
    return addToStore<StudySubject>(STORES.STUDY_SUBJECTS, item);
  },

  updateStudySubject: async (item: StudySubject): Promise<void> => {
    return putInStore(STORES.STUDY_SUBJECTS, item);
  },

  updateSubjectMissedHours: async (id: number, missedHours: number): Promise<void> => {
    const db = await openDatabase();
    const tx = db.transaction(STORES.STUDY_SUBJECTS, 'readwrite');
    const store = tx.objectStore(STORES.STUDY_SUBJECTS);
    const existing = (await reqToPromise(store.get(id))) as StudySubject | undefined;
    if (existing) {
      store.put({ ...existing, missedHours: Math.max(0, missedHours) });
    }
    await txDone(tx);
  },

  updateSubjectTargetGrade: async (id: number, targetGrade: number | null): Promise<void> => {
    const db = await openDatabase();
    const tx = db.transaction(STORES.STUDY_SUBJECTS, 'readwrite');
    const store = tx.objectStore(STORES.STUDY_SUBJECTS);
    const existing = (await reqToPromise(store.get(id))) as StudySubject | undefined;
    if (existing) {
      store.put({ ...existing, targetGrade });
    }
    await txDone(tx);
  },

  deleteStudySubject: async (id: number): Promise<void> => {
    const db = await openDatabase();
    const tx = db.transaction([STORES.STUDY_SUBJECTS, STORES.GRADE_COMPONENTS], 'readwrite');
    tx.objectStore(STORES.STUDY_SUBJECTS).delete(id);
    const compStore = tx.objectStore(STORES.GRADE_COMPONENTS);
    const index = compStore.index('subjectId');
    const comps = (await reqToPromise(index.getAll(id))) as GradeComponent[];
    for (const comp of comps) {
      compStore.delete(comp.id);
    }
    await txDone(tx);
  },

  addGradeComponent: async (item: Omit<GradeComponent, 'id'>): Promise<number> => {
    return addToStore<GradeComponent>(STORES.GRADE_COMPONENTS, item);
  },

  addGradeComponents: async (items: Array<Omit<GradeComponent, 'id'>>): Promise<void> => {
    if (items.length === 0) return;
    const db = await openDatabase();
    const tx = db.transaction(STORES.GRADE_COMPONENTS, 'readwrite');
    const store = tx.objectStore(STORES.GRADE_COMPONENTS);
    for (const item of items) {
      store.add(item);
    }
    await txDone(tx);
  },

  updateGradeComponent: async (item: GradeComponent): Promise<void> => {
    return putInStore(STORES.GRADE_COMPONENTS, item);
  },

  deleteGradeComponent: async (id: number): Promise<void> => {
    return deleteFromStore(STORES.GRADE_COMPONENTS, id);
  },

  // Atomic replacement for Backup import (exact parity with BackupManager.importInTransaction)
  replaceAllInTransaction: async (data: BackupData): Promise<void> => {
    const db = await openDatabase();
    const storeNames = [
      STORES.DEADLINES,
      STORES.SCHEDULE_ITEMS,
      STORES.PERSONAL_PLANS,
      STORES.DEBTS,
      STORES.QUICK_LINKS,
      STORES.GRADE_COMPONENTS,
      STORES.STUDY_SUBJECTS,
    ];
    const tx = db.transaction(storeNames, 'readwrite');

    for (const name of storeNames) {
      tx.objectStore(name).clear();
    }

    const dlStore = tx.objectStore(STORES.DEADLINES);
    for (const d of data.deadlines) {
      dlStore.add(d);
    }

    const schedStore = tx.objectStore(STORES.SCHEDULE_ITEMS);
    for (const s of data.scheduleItems) {
      schedStore.add(s);
    }

    const plansStore = tx.objectStore(STORES.PERSONAL_PLANS);
    for (const p of data.personalPlans) {
      plansStore.add(p);
    }

    const debtsStore = tx.objectStore(STORES.DEBTS);
    for (const debt of data.debts) {
      debtsStore.add(debt);
    }

    const linksStore = tx.objectStore(STORES.QUICK_LINKS);
    for (const link of data.quickLinks) {
      linksStore.add(link);
    }

    const subjStore = tx.objectStore(STORES.STUDY_SUBJECTS);
    const compStore = tx.objectStore(STORES.GRADE_COMPONENTS);

    for (const entry of data.studySubjects) {
      const addReq = subjStore.add(entry.subject);
      addReq.onsuccess = () => {
        const newSubjectId = Number(addReq.result);
        entry.components.forEach((comp, idx) => {
          compStore.add({
            ...comp,
            subjectId: newSubjectId,
            sortOrder: idx,
          });
        });
      };
    }

    await txDone(tx);
  },
};
