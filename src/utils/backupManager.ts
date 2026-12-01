import { dbApi } from '../db/database';
import {
  normalizePlanCategory,
  normalizePlanUrgency,
  type BackupData,
  type Deadline,
  type DeadlineSourceType,
  type Debt,
  type GradeComponent,
  type PersonalPlan,
  type QuickLink,
  type ScheduleItem,
  type StudySubjectBackup,
} from '../types/models';
import { normalizePriority } from './dateAndPriority';
import {
  effectiveAmountValue,
  effectiveCurrency,
  effectiveDirection,
  normalizeDebtFields,
} from './debtHelper';

const BACKUP_APP_NAME = 'DueDay';
const CURRENT_BACKUP_VERSION = 4;

export type BackupValidationErrorCode =
  | 'EMPTY_FILE'
  | 'INVALID_FORMAT'
  | 'UNSUPPORTED_VERSION'
  | 'CORRUPTED_DATA';

export type BackupValidationResult =
  | { ok: true; data: BackupData }
  | { ok: false; error: BackupValidationErrorCode };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function optString(obj: Record<string, unknown>, key: string): string {
  const val = obj[key];
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' || typeof val === 'boolean') return String(val).trim();
  return '';
}

function optBoolean(obj: Record<string, unknown>, key: string, fallback = false): boolean {
  const val = obj[key];
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  return fallback;
}

function optNumber(obj: Record<string, unknown>, key: string, fallback: number): number {
  const val = obj[key];
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function optInt(obj: Record<string, unknown>, key: string, fallback: number): number {
  const num = optNumber(obj, key, Number.NaN);
  return Number.isFinite(num) ? Math.trunc(num) : fallback;
}

function hasHttpsPrefix(url: string): boolean {
  return /^https:\/\//i.test(url);
}

export function countBackupRecords(data: BackupData): number {
  const totalComponents = data.studySubjects.reduce(
    (sum, entry) => sum + entry.components.length,
    0
  );
  return (
    data.deadlines.length +
    data.scheduleItems.length +
    data.personalPlans.length +
    data.debts.length +
    data.quickLinks.length +
    data.studySubjects.length +
    totalComponents
  );
}

export function backupToJsonString(data: BackupData): string {
  const payload = {
    app: BACKUP_APP_NAME,
    backupVersion: CURRENT_BACKUP_VERSION,
    exportedAt: data.exportedAt > 0 ? data.exportedAt : Date.now(),
    deadlines: data.deadlines.map((d) => ({
      goal: d.goal,
      whatToSubmit: d.whatToSubmit,
      priority: d.priority,
      date: d.date,
      dateMillis: d.dateMillis,
      link: d.link,
      isCompleted: d.isCompleted,
      completedAt: d.completedAt,
      sourceKey: d.sourceKey,
      sourceEmailId: d.sourceEmailId,
      sourceType: d.sourceType,
      isUserEdited: d.isUserEdited,
    })),
    scheduleItems: data.scheduleItems.map((s) => ({
      dayOfWeek: s.dayOfWeek,
      subject: s.subject,
      time: s.time,
      classroom: s.classroom,
    })),
    personalPlans: data.personalPlans.map((p) => ({
      title: p.title,
      description: p.description,
      date: p.date,
      isDone: p.isDone,
      category: normalizePlanCategory(p.category),
      urgency: normalizePlanUrgency(p.urgency),
    })),
    debts: data.debts.map((debt) => ({
      borrower: debt.borrower,
      lender: debt.lender,
      amount: debt.amount,
      dueDate: debt.dueDate,
      note: debt.note,
      isRepaid: debt.isRepaid,
      direction: effectiveDirection(debt),
      amountValue: effectiveAmountValue(debt),
      currency: effectiveCurrency(debt),
    })),
    quickLinks: data.quickLinks.map((link) => ({
      title: link.title,
      url: link.url,
      linkType: 'URL',
      packageName: '',
    })),
    studySubjects: data.studySubjects.map((entry) => ({
      name: entry.subject.name,
      weeks: entry.subject.weeks,
      hoursPerWeek: entry.subject.hoursPerWeek,
      minAttendancePercent: entry.subject.minAttendancePercent,
      missedHours: entry.subject.missedHours,
      targetGrade: entry.subject.targetGrade,
      attendanceRuleNote: entry.subject.attendanceRuleNote,
      gradeComponents: entry.components.map((comp) => ({
        name: comp.name,
        weightPercent: comp.weightPercent,
        score: comp.score,
        sortOrder: comp.sortOrder,
      })),
    })),
  };

  return JSON.stringify(payload, null, 2);
}

export async function buildBackupFromDatabase(): Promise<BackupData> {
  const [deadlines, scheduleItems, personalPlans, debts, quickLinks, subjectsWithComponents] =
    await Promise.all([
      dbApi.getAllDeadlines(),
      dbApi.getAllScheduleItems(),
      dbApi.getAllPersonalPlansAsc(),
      dbApi.getAllDebtsAsc(),
      dbApi.getAllQuickLinks(),
      dbApi.getSubjectsWithComponents(),
    ]);

  return {
    version: CURRENT_BACKUP_VERSION,
    exportedAt: Date.now(),
    deadlines: deadlines.map(({ id: _id, ...rest }) => rest),
    scheduleItems: scheduleItems.map(({ id: _id, ...rest }) => rest),
    personalPlans: personalPlans.map(({ id: _id, ...rest }) => rest),
    debts: debts.map(({ id: _id, ...rest }) => rest),
    quickLinks: quickLinks.map(({ id: _id, ...rest }) => rest),
    studySubjects: subjectsWithComponents.map((entry) => ({
      subject: {
        name: entry.subject.name,
        weeks: entry.subject.weeks,
        hoursPerWeek: entry.subject.hoursPerWeek,
        minAttendancePercent: entry.subject.minAttendancePercent,
        missedHours: entry.subject.missedHours,
        targetGrade: entry.subject.targetGrade,
        attendanceRuleNote: entry.subject.attendanceRuleNote,
      },
      components: [...entry.components]
        .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
        .map(({ id: _id, subjectId: _subjectId, ...compRest }) => compRest),
    })),
  };
}

export function parseAndValidateBackup(rawJson: string): BackupValidationResult {
  if (!rawJson.trim()) {
    return { ok: false, error: 'EMPTY_FILE' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'INVALID_FORMAT' };
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: 'INVALID_FORMAT' };
  }

  if (parsed.app !== BACKUP_APP_NAME) {
    return { ok: false, error: 'INVALID_FORMAT' };
  }

  const version = typeof parsed.backupVersion === 'number' ? Math.trunc(parsed.backupVersion) : -1;
  if (version < 1 || version > CURRENT_BACKUP_VERSION) {
    return { ok: false, error: 'UNSUPPORTED_VERSION' };
  }

  const requiredArrays = ['deadlines', 'scheduleItems', 'personalPlans', 'debts', 'quickLinks'];
  if (version >= 2) {
    requiredArrays.push('studySubjects');
  }
  for (const key of requiredArrays) {
    if (!Array.isArray(parsed[key])) {
      return { ok: false, error: 'INVALID_FORMAT' };
    }
  }

  // Validate deadlines
  const deadlines: Array<Omit<Deadline, 'id'>> = [];
  for (const rawItem of parsed.deadlines as unknown[]) {
    if (!isRecord(rawItem)) return { ok: false, error: 'CORRUPTED_DATA' };
    const goal = optString(rawItem, 'goal');
    if (!goal) return { ok: false, error: 'CORRUPTED_DATA' };
    const link = optString(rawItem, 'link');
    if (link && !hasHttpsPrefix(link)) return { ok: false, error: 'CORRUPTED_DATA' };

    const sourceKey = optString(rawItem, 'sourceKey');
    const sourceEmailId = optString(rawItem, 'sourceEmailId');
    const rawSourceType = optString(rawItem, 'sourceType').toUpperCase();
    let sourceType: DeadlineSourceType;
    if (
      rawSourceType === 'MANUAL' ||
      rawSourceType === 'EMAIL' ||
      rawSourceType === 'SYLLABUS' ||
      rawSourceType === 'UNKNOWN'
    ) {
      sourceType = rawSourceType;
    } else if (sourceEmailId) {
      sourceType = 'EMAIL';
    } else if (!sourceKey) {
      sourceType = 'MANUAL';
    } else {
      sourceType = 'UNKNOWN';
    }

    deadlines.push({
      goal,
      whatToSubmit: optString(rawItem, 'whatToSubmit'),
      priority: normalizePriority(optString(rawItem, 'priority') || 'MEDIUM'),
      date: optString(rawItem, 'date'),
      dateMillis: Math.max(0, Math.trunc(optNumber(rawItem, 'dateMillis', 0))),
      link,
      isCompleted: optBoolean(rawItem, 'isCompleted', false),
      completedAt: Math.max(0, Math.trunc(optNumber(rawItem, 'completedAt', 0))),
      sourceKey,
      sourceEmailId,
      sourceType,
      isUserEdited: optBoolean(rawItem, 'isUserEdited', false),
    });
  }

  // Validate scheduleItems
  const scheduleItems: Array<Omit<ScheduleItem, 'id'>> = [];
  for (const rawItem of parsed.scheduleItems as unknown[]) {
    if (!isRecord(rawItem)) return { ok: false, error: 'CORRUPTED_DATA' };
    const subject = optString(rawItem, 'subject');
    const dayOfWeek = optInt(rawItem, 'dayOfWeek', -1);
    if (!subject || dayOfWeek < 1 || dayOfWeek > 7) {
      return { ok: false, error: 'CORRUPTED_DATA' };
    }
    scheduleItems.push({
      dayOfWeek,
      subject,
      time: optString(rawItem, 'time'),
      classroom: optString(rawItem, 'classroom'),
    });
  }

  // Validate personalPlans
  const personalPlans: Array<Omit<PersonalPlan, 'id'>> = [];
  for (const rawItem of parsed.personalPlans as unknown[]) {
    if (!isRecord(rawItem)) return { ok: false, error: 'CORRUPTED_DATA' };
    const title = optString(rawItem, 'title');
    if (!title) return { ok: false, error: 'CORRUPTED_DATA' };
    personalPlans.push({
      title,
      description: optString(rawItem, 'description'),
      date: optString(rawItem, 'date'),
      isDone: optBoolean(rawItem, 'isDone', false),
      category: normalizePlanCategory(optString(rawItem, 'category')),
      urgency: normalizePlanUrgency(optString(rawItem, 'urgency')),
    });
  }

  // Validate debts (supports v1/v2 legacy format and v3/v4 direction + amountValue + currency)
  const debts: Array<Omit<Debt, 'id'>> = [];
  for (const rawItem of parsed.debts as unknown[]) {
    if (!isRecord(rawItem)) return { ok: false, error: 'CORRUPTED_DATA' };
    const borrower = optString(rawItem, 'borrower');
    const lender = optString(rawItem, 'lender');
    const amount = optString(rawItem, 'amount');
    let rawAmountValue: number | null = null;
    if (rawItem.amountValue !== undefined && rawItem.amountValue !== null) {
      const num = optNumber(rawItem, 'amountValue', Number.NaN);
      if (!Number.isFinite(num) || num < 0) {
        return { ok: false, error: 'CORRUPTED_DATA' };
      }
      rawAmountValue = num;
    }
    if (!borrower || !lender || (!amount && rawAmountValue === null)) {
      return { ok: false, error: 'CORRUPTED_DATA' };
    }
    debts.push(
      normalizeDebtFields({
        borrower,
        lender,
        amount,
        dueDate: optString(rawItem, 'dueDate'),
        note: optString(rawItem, 'note'),
        isRepaid: optBoolean(rawItem, 'isRepaid', false),
        direction: optString(rawItem, 'direction') || null,
        amountValue: rawAmountValue,
        currency: optString(rawItem, 'currency'),
      })
    );
  }

  // Validate quickLinks (on Web, skip Android-only APP shortcuts gracefully)
  const quickLinks: Array<Omit<QuickLink, 'id'>> = [];
  for (const rawItem of parsed.quickLinks as unknown[]) {
    if (!isRecord(rawItem)) return { ok: false, error: 'CORRUPTED_DATA' };
    const title = optString(rawItem, 'title');
    if (!title) return { ok: false, error: 'CORRUPTED_DATA' };
    const linkType = optString(rawItem, 'linkType').toUpperCase();
    const packageName = optString(rawItem, 'packageName');
    if (linkType === 'APP' || (!linkType && packageName !== '')) {
      continue;
    }
    const url = optString(rawItem, 'url');
    if (url && !hasHttpsPrefix(url)) {
      return { ok: false, error: 'CORRUPTED_DATA' };
    }
    quickLinks.push({ title, url });
  }

  // Validate studySubjects (optional in v1, required in v2)
  const studySubjects: StudySubjectBackup[] = [];
  const rawSubjects = Array.isArray(parsed.studySubjects) ? parsed.studySubjects : [];
  for (const rawSubj of rawSubjects) {
    if (!isRecord(rawSubj)) return { ok: false, error: 'CORRUPTED_DATA' };
    const name = optString(rawSubj, 'name');
    if (!name) return { ok: false, error: 'CORRUPTED_DATA' };

    const weeks = optInt(rawSubj, 'weeks', 14);
    const hoursPerWeek = optNumber(rawSubj, 'hoursPerWeek', 0);
    const missedHours = optInt(rawSubj, 'missedHours', 0);
    if (weeks < 1 || !Number.isFinite(hoursPerWeek) || hoursPerWeek < 0 || missedHours < 0) {
      return { ok: false, error: 'CORRUPTED_DATA' };
    }

    let minAttendancePercent: number | null = null;
    if (
      rawSubj.minAttendancePercent !== undefined &&
      rawSubj.minAttendancePercent !== null
    ) {
      const v = optNumber(rawSubj, 'minAttendancePercent', Number.NaN);
      if (!Number.isFinite(v) || v < 0 || v > 100) {
        return { ok: false, error: 'CORRUPTED_DATA' };
      }
      minAttendancePercent = v;
    }

    let targetGrade: number | null = null;
    if (rawSubj.targetGrade !== undefined && rawSubj.targetGrade !== null) {
      const v = optNumber(rawSubj, 'targetGrade', Number.NaN);
      if (!Number.isFinite(v) || v < 0) {
        return { ok: false, error: 'CORRUPTED_DATA' };
      }
      targetGrade = v;
    }

    const rawComponents = Array.isArray(rawSubj.gradeComponents) ? rawSubj.gradeComponents : [];
    const components: Array<Omit<GradeComponent, 'id' | 'subjectId'>> = [];
    for (let j = 0; j < rawComponents.length; j++) {
      const cObj = rawComponents[j];
      if (!isRecord(cObj)) return { ok: false, error: 'CORRUPTED_DATA' };
      const cName = optString(cObj, 'name');
      const weight = optNumber(cObj, 'weightPercent', Number.NaN);
      if (!cName || !Number.isFinite(weight) || weight < 0) {
        return { ok: false, error: 'CORRUPTED_DATA' };
      }
      let score: number | null = null;
      if (cObj.score !== undefined && cObj.score !== null) {
        const s = optNumber(cObj, 'score', Number.NaN);
        if (!Number.isFinite(s) || s < 0) {
          return { ok: false, error: 'CORRUPTED_DATA' };
        }
        score = s;
      }
      components.push({
        name: cName,
        weightPercent: weight,
        score,
        sortOrder: optInt(cObj, 'sortOrder', j),
      });
    }

    studySubjects.push({
      subject: {
        name,
        weeks,
        hoursPerWeek,
        minAttendancePercent,
        missedHours,
        targetGrade,
        attendanceRuleNote: optString(rawSubj, 'attendanceRuleNote'),
      },
      components,
    });
  }

  return {
    ok: true,
    data: {
      version,
      exportedAt: Math.max(0, Math.trunc(optNumber(parsed, 'exportedAt', 0))),
      deadlines,
      scheduleItems,
      personalPlans,
      debts,
      quickLinks,
      studySubjects,
    },
  };
}

export function triggerJsonDownload(jsonString: string): void {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const filename = `DueDay_backup_${y}-${m}-${d}.json`;

  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
