import type { GradeComponent, ScheduleItem } from '../types/models';

export type AttendanceStatus = 'NOT_CONFIGURED' | 'OK' | 'NEAR_LIMIT' | 'EXCEEDED';

export interface AttendanceSummary {
  totalHours: number;
  missedHours: number;
  maxAllowedMissedHours: number;
  remainingSkippableHours: number;
  overLimitHours: number;
  currentAttendancePercent: number;
  status: AttendanceStatus;
}

export type WeightValidationStatus = 'EMPTY' | 'VALID' | 'UNDER_100' | 'OVER_100';

export type TargetProgressStatus =
  | 'NO_TARGET'
  | 'WEIGHTS_INVALID'
  | 'ALL_GRADED_REACHED'
  | 'ALL_GRADED_MISSED'
  | 'ALREADY_SECURED'
  | 'NEEDED'
  | 'UNREACHABLE_OVER_100';

export interface GradesSummary {
  totalWeightPercent: number;
  gradedWeightPercent: number;
  remainingConfiguredWeightPercent: number;
  currentAverage: number | null;
  currentTotal: number;
  weightStatus: WeightValidationStatus;
  weightDeltaFrom100: number;
  targetProgressStatus: TargetProgressStatus;
  requiredScoreOnRemaining: number | null;
}

const TIME_TOKEN_REGEX = /(\d{1,2})[:.](\d{2})/g;
const WHITESPACE_REGEX = /\s+/g;

export function normalizeSubjectName(name: string): string {
  return name.trim().replace(WHITESPACE_REGEX, ' ').toLowerCase();
}

export function parseScheduleItemDurationHours(timeStr: string): number {
  const matches = Array.from(timeStr.matchAll(TIME_TOKEN_REGEX));
  if (matches.length < 2) {
    return 1.0;
  }

  const startH = Math.min(23, Math.max(0, Number.parseInt(matches[0][1], 10)));
  const startM = Math.min(59, Math.max(0, Number.parseInt(matches[0][2], 10)));
  const endH = Math.min(23, Math.max(0, Number.parseInt(matches[1][1], 10)));
  const endM = Math.min(59, Math.max(0, Number.parseInt(matches[1][2], 10)));

  if ([startH, startM, endH, endM].some(Number.isNaN)) {
    return 1.0;
  }

  const startTotal = startH * 60 + startM;
  const endTotal = endH * 60 + endM;
  const diffMinutes = endTotal - startTotal;
  if (diffMinutes <= 0) {
    return 1.0;
  }

  // University 50-minute academic hours ending at :50 (e.g. 09:00-09:50 = 1h, 09:00-10:50 = 2h)
  const remainder = diffMinutes % 60;
  if (remainder >= 45 && remainder <= 59) {
    return Math.floor(diffMinutes / 60) + 1;
  }

  return Math.max(0.5, Math.round((diffMinutes / 60.0) * 2.0) / 2.0);
}

export function calculateWeeklyHoursFromSchedule(
  subjectName: string,
  scheduleItems: ScheduleItem[]
): number {
  const targetNorm = normalizeSubjectName(subjectName);
  if (!targetNorm) return 0.0;

  const exactMatches = scheduleItems.filter(
    (item) => normalizeSubjectName(item.subject) === targetNorm
  );

  const matchedItems =
    exactMatches.length > 0
      ? exactMatches
      : scheduleItems.filter((item) => {
          const itemNorm = normalizeSubjectName(item.subject);
          return (
            itemNorm.startsWith(`${targetNorm} `) ||
            itemNorm.startsWith(`${targetNorm}(`) ||
            itemNorm.startsWith(`${targetNorm}:`) ||
            itemNorm.startsWith(`${targetNorm}-`) ||
            targetNorm.startsWith(`${itemNorm} `) ||
            targetNorm.startsWith(`${itemNorm}(`)
          );
        });

  const sum = matchedItems.reduce(
    (acc, item) => acc + parseScheduleItemDurationHours(item.time),
    0
  );
  return Math.round(sum * 10.0) / 10.0;
}

export function calculateAttendance(
  weeks: number,
  hoursPerWeek: number,
  minAttendancePercent: number | null,
  missedHours: number
): AttendanceSummary {
  const safeWeeks = Math.max(0, weeks);
  const safeHoursPerWeek = Math.max(0.0, hoursPerWeek);
  const safeMissed = Math.max(0, missedHours);
  const totalHours = safeWeeks * safeHoursPerWeek;

  if (totalHours <= 0.0 || minAttendancePercent === null) {
    const pct =
      totalHours > 0.0
        ? Math.min(100.0, Math.max(0.0, ((totalHours - safeMissed) / totalHours) * 100.0))
        : 100.0;
    return {
      totalHours,
      missedHours: safeMissed,
      maxAllowedMissedHours: 0,
      remainingSkippableHours: 0,
      overLimitHours: 0,
      currentAttendancePercent: pct,
      status: 'NOT_CONFIGURED',
    };
  }

  const clampedMin = Math.min(100.0, Math.max(0.0, minAttendancePercent));
  const maxAllowedExact = (totalHours * (100.0 - clampedMin)) / 100.0;
  const maxAllowedWhole = Math.max(0, Math.floor(maxAllowedExact + 1e-9));
  const currentAttendancePercent = Math.min(
    100.0,
    Math.max(0.0, ((totalHours - safeMissed) / totalHours) * 100.0)
  );

  const remaining = Math.max(0, maxAllowedWhole - safeMissed);
  const overLimit = Math.max(0, safeMissed - maxAllowedWhole);

  const nearLimitThreshold =
    maxAllowedWhole <= 0
      ? 0
      : Math.min(3, Math.max(1, Math.trunc(maxAllowedWhole * 0.2)));

  let status: AttendanceStatus = 'OK';
  if (safeMissed > maxAllowedWhole) {
    status = 'EXCEEDED';
  } else if (safeMissed > 0 && remaining <= nearLimitThreshold) {
    status = 'NEAR_LIMIT';
  }

  return {
    totalHours,
    missedHours: safeMissed,
    maxAllowedMissedHours: maxAllowedWhole,
    remainingSkippableHours: remaining,
    overLimitHours: overLimit,
    currentAttendancePercent,
    status,
  };
}

export function calculateGrades(
  components: GradeComponent[],
  targetGrade: number | null
): GradesSummary {
  const totalWeight = components.reduce((acc, c) => acc + Math.max(0, c.weightPercent), 0);
  const gradedComponents = components.filter((c) => c.score !== null);
  const ungradedComponents = components.filter((c) => c.score === null);

  const gradedWeight = gradedComponents.reduce((acc, c) => acc + Math.max(0, c.weightPercent), 0);
  const remainingConfiguredWeight = ungradedComponents.reduce(
    (acc, c) => acc + Math.max(0, c.weightPercent),
    0
  );
  const earnedPoints = gradedComponents.reduce(
    (acc, c) => acc + ((c.score ?? 0) * Math.max(0, c.weightPercent)) / 100.0,
    0
  );

  const currentAverage = gradedWeight > 0.0 ? (earnedPoints / gradedWeight) * 100.0 : null;

  const weightDelta = totalWeight - 100.0;
  let weightStatus: WeightValidationStatus;
  if (components.length === 0) {
    weightStatus = 'EMPTY';
  } else if (Math.abs(weightDelta) < 0.01) {
    weightStatus = 'VALID';
  } else if (weightDelta < 0.0) {
    weightStatus = 'UNDER_100';
  } else {
    weightStatus = 'OVER_100';
  }

  let targetProgressStatus: TargetProgressStatus;
  let requiredScoreOnRemaining: number | null = null;

  if (targetGrade === null) {
    targetProgressStatus = 'NO_TARGET';
  } else if (weightStatus !== 'VALID') {
    targetProgressStatus = 'WEIGHTS_INVALID';
  } else if (remainingConfiguredWeight <= 0.0001) {
    if (earnedPoints + 1e-6 >= targetGrade) {
      targetProgressStatus = 'ALL_GRADED_REACHED';
      requiredScoreOnRemaining = 0.0;
    } else {
      targetProgressStatus = 'ALL_GRADED_MISSED';
    }
  } else {
    const needed = ((targetGrade - earnedPoints) / remainingConfiguredWeight) * 100.0;
    if (needed <= 0.0) {
      targetProgressStatus = 'ALREADY_SECURED';
      requiredScoreOnRemaining = 0.0;
    } else if (needed > 100.0 + 1e-6) {
      targetProgressStatus = 'UNREACHABLE_OVER_100';
      requiredScoreOnRemaining = needed;
    } else {
      targetProgressStatus = 'NEEDED';
      requiredScoreOnRemaining = needed;
    }
  }

  return {
    totalWeightPercent: totalWeight,
    gradedWeightPercent: gradedWeight,
    remainingConfiguredWeightPercent: remainingConfiguredWeight,
    currentAverage,
    currentTotal: earnedPoints,
    weightStatus,
    weightDeltaFrom100: weightDelta,
    targetProgressStatus,
    requiredScoreOnRemaining,
  };
}

export function formatCleanNumber(value: number): string {
  const rounded = Math.round(value * 10.0) / 10.0;
  if (Math.abs(rounded - Math.trunc(rounded)) < 0.05) {
    return String(Math.trunc(rounded));
  }
  return rounded.toFixed(1);
}
