import { dbApi } from '../db/database';
import type {
  GradeComponent,
  ParsedSyllabus,
  PriorityLevel,
  StudySubject,
} from '../types/models';
import {
  buildSourceKey,
  canonicalTaskKey,
  normalizePriority,
  parseSyllabusDate,
} from './dateAndPriority';
import { formatCleanNumber, normalizeSubjectName } from './studyCalculations';

export type SyllabusFileStatus = 'PENDING' | 'PROCESSING' | 'SUCCESS' | 'ERROR';

export interface EditableSyllabusComponent {
  id: number;
  name: string;
  weightText: string;
  quote: string;
}

export interface EditableSyllabusDeadline {
  id: number;
  included: boolean;
  title: string;
  deliverable: string;
  date: string;
  dateMillis: number;
  priority: PriorityLevel;
  quote: string;
}

export interface EditableSyllabusResult {
  subjectName: string;
  subjectQuote: string;
  weeksText: string;
  weeksQuote: string;
  hoursPerWeekText: string;
  hoursQuote: string;
  minAttendanceText: string;
  attendanceRuleText: string;
  attendanceQuote: string;
  components: EditableSyllabusComponent[];
  deadlines: EditableSyllabusDeadline[];
}

export interface SyllabusFileEntry {
  id: number;
  file: File;
  fileName: string;
  mimeType: string;
  status: SyllabusFileStatus;
  errorMessage: string | null;
  result: EditableSyllabusResult | null;
  includeInSave: boolean;
}

export interface SyllabusSaveSummary {
  subjectsCreated: number;
  subjectsUpdated: number;
  componentsAdded: number;
  componentsSkippedDuplicate: number;
  deadlinesAdded: number;
  deadlinesSkippedDuplicate: number;
}

export function buildDeadlineGoal(subjectName: string, rawTitle: string): string {
  const cleanTitle = rawTitle.trim();
  const cleanSubject = subjectName.trim();
  if (!cleanSubject || !cleanTitle) return cleanTitle;
  const normTitle = normalizeSubjectName(cleanTitle);
  const normSubject = normalizeSubjectName(cleanSubject);
  return normTitle.includes(normSubject) ? cleanTitle : `${cleanSubject}: ${cleanTitle}`;
}

export function toEditableSyllabusResult(
  parsed: ParsedSyllabus,
  idSeed = 1
): EditableSyllabusResult {
  let nextId = idSeed;

  const components: EditableSyllabusComponent[] = parsed.gradeComponents.map((item) => ({
    id: nextId++,
    name: item.name,
    weightText: item.weightPercent !== null ? formatCleanNumber(item.weightPercent) : '',
    quote: item.quote,
  }));

  const deadlines: EditableSyllabusDeadline[] = [];
  for (const item of parsed.deadlines) {
    const { date, dateMillis } = parseSyllabusDate(item.date, item.dateDisplay);
    if (dateMillis <= 0) continue;
    deadlines.push({
      id: nextId++,
      included: false,
      title: buildDeadlineGoal(parsed.subjectName, item.title),
      deliverable: item.deliverable,
      date,
      dateMillis,
      priority: normalizePriority(item.priority),
      quote: item.quote,
    });
  }

  return {
    subjectName: parsed.subjectName,
    subjectQuote: parsed.subjectQuote,
    weeksText: parsed.weeks !== null ? String(parsed.weeks) : '',
    weeksQuote: parsed.weeksQuote,
    hoursPerWeekText:
      parsed.hoursPerWeek !== null ? formatCleanNumber(parsed.hoursPerWeek) : '',
    hoursQuote: parsed.hoursQuote,
    minAttendanceText:
      parsed.minAttendancePercent !== null
        ? formatCleanNumber(parsed.minAttendancePercent)
        : '',
    attendanceRuleText: parsed.attendanceRuleText,
    attendanceQuote: parsed.attendanceQuote,
    components,
    deadlines,
  };
}

export function isDuplicateDeadline(
  goal: string,
  date: string,
  dateMillis: number,
  existingSourceKeys: Set<string>,
  existingGoalMillisPairs: Set<string>
): boolean {
  const sourceKey = buildSourceKey(goal, date);
  if (existingSourceKeys.has(sourceKey)) return true;
  if (dateMillis > 0) {
    const pairKey = `${normalizeSubjectName(goal)}|${dateMillis}`;
    if (existingGoalMillisPairs.has(pairKey)) return true;
  }
  return false;
}

function parsePositiveInt(raw: string): number | null {
  const n = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseNonNegDecimal(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export async function saveReviewedSyllabi(
  results: EditableSyllabusResult[],
  defaultDeliverableFallback: string
): Promise<SyllabusSaveSummary> {
  let subjectsCreated = 0;
  let subjectsUpdated = 0;
  let componentsAdded = 0;
  let componentsSkippedDuplicate = 0;
  let deadlinesAdded = 0;
  let deadlinesSkippedDuplicate = 0;

  const [existingSubjectsWithComps, existingDeadlines, deletedKeys] = await Promise.all([
    dbApi.getSubjectsWithComponents(),
    dbApi.getAllDeadlines(),
    dbApi.getDeletedDeadlineKeys(),
  ]);

  const existingSubjectMap = new Map<
    string,
    { subject: StudySubject; components: GradeComponent[] }
  >();
  for (const entry of existingSubjectsWithComps) {
    existingSubjectMap.set(normalizeSubjectName(entry.subject.name), {
      subject: entry.subject,
      components: [...entry.components],
    });
  }

  const existingSourceKeys = new Set<string>();
  const existingGoalMillisPairs = new Set<string>();
  const existingCanonicalKeys = new Set<string>();
  for (const d of existingDeadlines) {
    existingSourceKeys.add(buildSourceKey(d.goal, d.date));
    if (d.sourceKey.trim()) existingSourceKeys.add(d.sourceKey.trim());
    const tk = canonicalTaskKey(d.goal);
    if (tk) existingCanonicalKeys.add(tk);
    if (d.dateMillis > 0) {
      existingGoalMillisPairs.add(`${normalizeSubjectName(d.goal)}|${d.dateMillis}`);
    }
  }

  for (const draft of results) {
    const cleanName = draft.subjectName.trim();
    const parsedWeeks = parsePositiveInt(draft.weeksText);
    const parsedHours = parseNonNegDecimal(draft.hoursPerWeekText);
    const rawMinAtt = parseNonNegDecimal(draft.minAttendanceText);
    const parsedMinAtt = rawMinAtt !== null && rawMinAtt <= 100 ? rawMinAtt : null;
    const cleanRuleNote = draft.attendanceRuleText.trim();

    if (cleanName) {
      const normName = normalizeSubjectName(cleanName);
      let existingEntry = existingSubjectMap.get(normName);

      if (!existingEntry) {
        const newSubjData: Omit<StudySubject, 'id'> = {
          name: cleanName,
          weeks: parsedWeeks ?? 14,
          hoursPerWeek: parsedHours ?? 0,
          minAttendancePercent: parsedMinAtt,
          missedHours: 0,
          targetGrade: null,
          attendanceRuleNote: cleanRuleNote,
        };
        const insertedId = await dbApi.addStudySubject(newSubjData);
        existingEntry = {
          subject: { ...newSubjData, id: insertedId },
          components: [],
        };
        existingSubjectMap.set(normName, existingEntry);
        subjectsCreated++;
      } else {
        const cur = existingEntry.subject;
        const merged: StudySubject = {
          ...cur,
          weeks: cur.weeks === 14 && parsedWeeks !== null ? parsedWeeks : cur.weeks,
          hoursPerWeek:
            cur.hoursPerWeek <= 0 && parsedHours !== null && parsedHours > 0
              ? parsedHours
              : cur.hoursPerWeek,
          minAttendancePercent: cur.minAttendancePercent ?? parsedMinAtt,
          attendanceRuleNote: cur.attendanceRuleNote.trim()
            ? cur.attendanceRuleNote
            : cleanRuleNote,
        };
        const changed =
          merged.weeks !== cur.weeks ||
          merged.hoursPerWeek !== cur.hoursPerWeek ||
          merged.minAttendancePercent !== cur.minAttendancePercent ||
          merged.attendanceRuleNote !== cur.attendanceRuleNote;
        if (changed) {
          await dbApi.updateStudySubject(merged);
          existingEntry.subject = merged;
          subjectsUpdated++;
        }
      }

      if (draft.components.length > 0) {
        const existingCompNames = new Set(
          existingEntry.components.map((c) => normalizeSubjectName(c.name))
        );
        let nextOrder =
          existingEntry.components.reduce((max, c) => Math.max(max, c.sortOrder), -1) + 1;
        const toInsert: Array<Omit<GradeComponent, 'id'>> = [];

        for (const comp of draft.components) {
          const compName = comp.name.trim();
          if (!compName) continue;
          const normComp = normalizeSubjectName(compName);
          if (existingCompNames.has(normComp)) {
            componentsSkippedDuplicate++;
            continue;
          }
          const rawWeight = parseNonNegDecimal(comp.weightText) ?? 0;
          const weightPercent = Math.min(100, Math.max(0, rawWeight));
          existingCompNames.add(normComp);
          toInsert.push({
            subjectId: existingEntry.subject.id,
            name: compName,
            weightPercent,
            score: null,
            sortOrder: nextOrder++,
          });
        }

        if (toInsert.length > 0) {
          await dbApi.addGradeComponents(toInsert);
          for (const inserted of toInsert) {
            existingEntry.components.push({ ...inserted, id: 0 });
          }
          componentsAdded += toInsert.length;
        }
      }
    }

    for (const dl of draft.deadlines) {
      if (!dl.included) continue;
      const goal = dl.title.trim();
      if (!goal) continue;
      const dateStr = dl.date.trim();
      const dateMillis = dl.dateMillis;

      const taskKey = canonicalTaskKey(goal);
      if (
        (taskKey && (deletedKeys.has(taskKey) || existingCanonicalKeys.has(taskKey))) ||
        isDuplicateDeadline(
          goal,
          dateStr,
          dateMillis,
          existingSourceKeys,
          existingGoalMillisPairs
        )
      ) {
        deadlinesSkippedDuplicate++;
        continue;
      }

      const sourceKey = buildSourceKey(goal, dateStr);
      existingSourceKeys.add(sourceKey);
      if (taskKey) existingCanonicalKeys.add(taskKey);
      if (dateMillis > 0) {
        existingGoalMillisPairs.add(`${normalizeSubjectName(goal)}|${dateMillis}`);
      }

      await dbApi.addDeadline({
        goal,
        whatToSubmit: dl.deliverable.trim() || defaultDeliverableFallback,
        priority: normalizePriority(dl.priority),
        date: dateStr,
        dateMillis,
        link: '',
        isCompleted: false,
        completedAt: 0,
        sourceKey,
        sourceEmailId: '',
        sourceType: 'SYLLABUS',
        isUserEdited: false,
      });
      deadlinesAdded++;
    }
  }

  return {
    subjectsCreated,
    subjectsUpdated,
    componentsAdded,
    componentsSkippedDuplicate,
    deadlinesAdded,
    deadlinesSkippedDuplicate,
  };
}
