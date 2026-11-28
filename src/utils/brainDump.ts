import type { TranslationKey } from '../i18n/translations';
import {
  ALL_PLAN_CATEGORIES,
  normalizePlanCategory,
  normalizePlanUrgency,
  type PersonalPlan,
  type PlanCategory,
  type PlanUrgency,
} from '../types/models';
import type { CourseColorStyle } from './scheduleTimeline';

export const BRAIN_DUMP_MAX_LENGTH = 3000;

export interface BrainDumpItem {
  title: string;
  category: PlanCategory;
  date: string;
  urgency: PlanUrgency;
}

export interface BrainDumpDraftItem {
  localId: number;
  title: string;
  category: PlanCategory;
  date: string;
  urgency: PlanUrgency;
}

export interface PlanCategoryGroup {
  category: PlanCategory;
  plans: PersonalPlan[];
}

export function appendRecognizedSpeech(existingText: string, recognized: string): string {
  const cleanNew = recognized.trim();
  if (!cleanNew) return existingText;
  if (!existingText.trim()) return cleanNew.slice(0, BRAIN_DUMP_MAX_LENGTH);
  const separator = existingText.endsWith(' ') || existingText.endsWith('\n') ? '' : ' ';
  return (existingText + separator + cleanNew).slice(0, BRAIN_DUMP_MAX_LENGTH);
}

export function groupAndSortPlans(plans: PersonalPlan[]): PlanCategoryGroup[] {
  if (plans.length === 0) return [];
  const grouped = new Map<PlanCategory, PersonalPlan[]>();
  for (const plan of plans) {
    const cat = normalizePlanCategory(plan.category);
    const list = grouped.get(cat) ?? [];
    list.push({
      ...plan,
      category: cat,
      urgency: normalizePlanUrgency(plan.urgency),
    });
    grouped.set(cat, list);
  }

  const result: PlanCategoryGroup[] = [];
  for (const category of ALL_PLAN_CATEGORIES) {
    const items = grouped.get(category);
    if (!items || items.length === 0) continue;
    const sorted = [...items].sort((a, b) => {
      if (a.isDone !== b.isDone) return a.isDone ? 1 : -1;
      const aUrgent = normalizePlanUrgency(a.urgency) === 'URGENT' ? 0 : 1;
      const bUrgent = normalizePlanUrgency(b.urgency) === 'URGENT' ? 0 : 1;
      if (aUrgent !== bUrgent) return aUrgent - bUrgent;
      return b.id - a.id;
    });
    result.push({ category, plans: sorted });
  }
  return result;
}

export function toDraftItems(items: BrainDumpItem[]): BrainDumpDraftItem[] {
  const result: BrainDumpDraftItem[] = [];
  let nextId = 1;
  for (const item of items) {
    const trimmedTitle = item.title.trim();
    if (!trimmedTitle) continue;
    result.push({
      localId: nextId++,
      title: trimmedTitle,
      category: normalizePlanCategory(item.category),
      date: item.date.trim(),
      urgency: normalizePlanUrgency(item.urgency),
    });
  }
  return result;
}

export function toPersonalPlans(drafts: BrainDumpDraftItem[]): Array<Omit<PersonalPlan, 'id'>> {
  const result: Array<Omit<PersonalPlan, 'id'>> = [];
  for (const draft of drafts) {
    const cleanTitle = draft.title.trim();
    if (!cleanTitle) continue;
    result.push({
      title: cleanTitle,
      description: '',
      date: draft.date.trim(),
      isDone: false,
      category: normalizePlanCategory(draft.category),
      urgency: normalizePlanUrgency(draft.urgency),
    });
  }
  return result;
}

export function categoryLabelKey(category: string): TranslationKey {
  switch (normalizePlanCategory(category)) {
    case 'SHOPPING':
      return 'plan_cat_shopping';
    case 'HOME':
      return 'plan_cat_home';
    case 'STUDY':
      return 'plan_cat_study';
    case 'PETS':
      return 'plan_cat_pets';
    default:
      return 'plan_cat_other';
  }
}

export function categoryColorStyle(category: string, darkTheme: boolean): CourseColorStyle {
  switch (normalizePlanCategory(category)) {
    case 'SHOPPING':
      return darkTheme
        ? { accent: '#34D399', container: '#064E3B', onContainer: '#D1FAE5', onAccent: '#03281E' }
        : { accent: '#047857', container: '#ECFDF5', onContainer: '#064E3B', onAccent: '#FFFFFF' };
    case 'HOME':
      return darkTheme
        ? { accent: '#FBBF24', container: '#451A03', onContainer: '#FEF3C7', onAccent: '#230E02' }
        : { accent: '#B45309', container: '#FFFBEB', onContainer: '#78350F', onAccent: '#FFFFFF' };
    case 'STUDY':
      return darkTheme
        ? { accent: '#60A5FA', container: '#172554', onContainer: '#DBEAFE', onAccent: '#0B1528' }
        : { accent: '#1D4ED8', container: '#EFF6FF', onContainer: '#1E3A8A', onAccent: '#FFFFFF' };
    case 'PETS':
      return darkTheme
        ? { accent: '#F472B6', container: '#500724', onContainer: '#FCE7F3', onAccent: '#2A0413' }
        : { accent: '#BE185D', container: '#FDF2F8', onContainer: '#831843', onAccent: '#FFFFFF' };
    default:
      return darkTheme
        ? { accent: '#A78BFA', container: '#2E1065', onContainer: '#EDE9FE', onAccent: '#180838' }
        : { accent: '#6D28D9', container: '#F5F3FF', onContainer: '#4C1D95', onAccent: '#FFFFFF' };
  }
}
