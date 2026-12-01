export type DeadlineSourceType = 'MANUAL' | 'EMAIL' | 'SYLLABUS' | 'UNKNOWN';
export type PriorityLevel = 'HIGH' | 'MEDIUM';

export type PlanCategory = 'SHOPPING' | 'HOME' | 'STUDY' | 'PETS' | 'OTHER';
export type PlanUrgency = 'URGENT' | 'NORMAL';

export const ALL_PLAN_CATEGORIES: readonly PlanCategory[] = [
  'SHOPPING',
  'HOME',
  'STUDY',
  'PETS',
  'OTHER',
] as const;

export function normalizePlanCategory(raw: string | null | undefined): PlanCategory {
  const norm = (raw ?? '').trim().toUpperCase();
  if (!norm) return 'OTHER';
  if (
    norm === 'SHOPPING' ||
    norm === 'GROCERIES' ||
    norm === 'BUY' ||
    norm.includes('ПОКУП') ||
    norm.includes('МАГАЗ') ||
    norm.includes('ALIŞVER') ||
    norm.includes('ALISVER') ||
    norm.includes('MARKET')
  ) {
    return 'SHOPPING';
  }
  if (
    norm === 'HOME' ||
    norm === 'HOUSE' ||
    norm === 'HOUSEHOLD' ||
    norm === 'CHORES' ||
    norm === 'ДОМ' ||
    norm.includes('ДОМАШ') ||
    norm === 'EV'
  ) {
    return 'HOME';
  }
  if (
    norm === 'STUDY' ||
    norm === 'ACADEMIC' ||
    norm === 'UNIVERSITY' ||
    norm === 'SCHOOL' ||
    norm.includes('УЧЁБ') ||
    norm.includes('УЧЕБ') ||
    norm.includes('DERS') ||
    norm.includes('OKUL')
  ) {
    return 'STUDY';
  }
  if (
    norm === 'PETS' ||
    norm === 'PET' ||
    norm.includes('ПИТОМ') ||
    norm.includes('ЖИВОТН') ||
    norm.includes('EVCİL') ||
    norm.includes('EVCIL')
  ) {
    return 'PETS';
  }
  if (norm === 'OTHER' || norm.includes('ДРУГ') || norm.includes('DİĞER') || norm.includes('DIGER')) {
    return 'OTHER';
  }
  return 'OTHER';
}

export function normalizePlanUrgency(raw: string | null | undefined): PlanUrgency {
  const norm = (raw ?? '').trim().toUpperCase();
  if (
    norm === 'URGENT' ||
    norm === 'HIGH' ||
    norm === 'ASAP' ||
    norm.includes('СРОЧН') ||
    norm.includes('ВЫСОК') ||
    norm.includes('ACİL') ||
    norm.includes('ACIL')
  ) {
    return 'URGENT';
  }
  return 'NORMAL';
}

export interface Deadline {
  id: number;
  goal: string;
  whatToSubmit: string;
  priority: PriorityLevel;
  date: string;
  dateMillis: number;
  link: string;
  isCompleted: boolean;
  completedAt: number;
  sourceKey: string;
  sourceEmailId: string;
  sourceType: DeadlineSourceType;
  isUserEdited: boolean;
}

export interface ScheduleItem {
  id: number;
  dayOfWeek: number; // 1 = Monday .. 7 = Sunday
  subject: string;
  time: string;
  classroom: string;
}

export interface PersonalPlan {
  id: number;
  title: string;
  description: string;
  date: string;
  isDone: boolean;
  category: PlanCategory;
  urgency: PlanUrgency;
}

export type DebtDirection = 'OWED_TO_ME' | 'I_OWE';
export type DebtDirectionFilter = 'ALL' | 'OWED_TO_ME' | 'I_OWE';

export interface Debt {
  id: number;
  borrower: string;
  lender: string;
  amount: string;
  dueDate: string;
  note: string;
  isRepaid: boolean;
  direction: DebtDirection;
  amountValue: number | null;
  currency: string;
}

export interface QuickLink {
  id: number;
  title: string;
  url: string;
}

export interface ProcessedEmailRecord {
  messageId: string;
  processedAt: number;
}

export interface DeletedDeadlineRecord {
  canonicalKey: string;
  deletedAt: number;
}

export interface StudySubject {
  id: number;
  name: string;
  weeks: number;
  hoursPerWeek: number;
  minAttendancePercent: number | null;
  missedHours: number;
  targetGrade: number | null;
  attendanceRuleNote: string;
}

export interface GradeComponent {
  id: number;
  subjectId: number;
  name: string;
  weightPercent: number;
  score: number | null;
  sortOrder: number;
}

export interface StudySubjectWithComponents {
  subject: StudySubject;
  components: GradeComponent[];
}

export interface StudySubjectBackup {
  subject: Omit<StudySubject, 'id'>;
  components: Array<Omit<GradeComponent, 'id' | 'subjectId'>>;
}

export interface BackupData {
  version: number;
  exportedAt: number;
  deadlines: Array<Omit<Deadline, 'id'>>;
  scheduleItems: Array<Omit<ScheduleItem, 'id'>>;
  personalPlans: Array<Omit<PersonalPlan, 'id'>>;
  debts: Array<Omit<Debt, 'id'>>;
  quickLinks: Array<Omit<QuickLink, 'id'>>;
  studySubjects: StudySubjectBackup[];
}

export type AppLanguage = 'en' | 'ru' | 'tr';
export type ThemeMode = 'system' | 'light' | 'dark';
export type AppTheme = 'GRAPHITE' | 'FOREST' | 'PAPER' | 'AMOLED' | 'CLASSIC';
export type AppScreen = 'MAIN' | 'SETTINGS' | 'ABOUT' | 'PRIVACY' | 'ONBOARDING';
export type MainTab = 'STUDY' | 'PLANS' | 'DEBTS';
export type StudySubTab = 'DEADLINES' | 'ATTENDANCE' | 'GRADES';
export type PlansSubTab = 'SCHEDULE' | 'PERSONAL';
export type DebtFilter = 'ALL' | 'ACTIVE' | 'REPAID';

export interface SyllabusGradeComponentItem {
  name: string;
  weightPercent: number | null;
  quote: string;
}

export interface SyllabusDeadlineItem {
  title: string;
  deliverable: string;
  date: string | null;
  dateDisplay: string;
  priority: PriorityLevel;
  quote: string;
}

export interface ParsedSyllabus {
  subjectName: string;
  subjectQuote: string;
  weeks: number | null;
  weeksQuote: string;
  hoursPerWeek: number | null;
  hoursQuote: string;
  minAttendancePercent: number | null;
  attendanceRuleText: string;
  attendanceQuote: string;
  gradeComponents: SyllabusGradeComponentItem[];
  deadlines: SyllabusDeadlineItem[];
}
