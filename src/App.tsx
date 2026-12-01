import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AddEditStudySubjectDialog } from './components/AddEditStudySubjectDialog';
import { ConfirmDialog } from './components/ConfirmDialog';
import { EmailImportDialog } from './components/EmailImportDialog';
import { useExpandableCardRegistry } from './components/ExpandableText';
import { GmailCheckDialog } from './components/GmailCheckDialog';
import { Icon } from './components/Icons';
import { IosInstallBanner } from './components/IosInstallBanner';
import { ScheduleReviewDialog } from './components/ScheduleReviewDialog';
import { Snackbar, type SnackbarMessage } from './components/Snackbar';
import { SyllabusImportDialog } from './components/SyllabusImportDialog';
import { dbApi } from './db/database';
import { I18nProvider, useI18n } from './i18n/I18nContext';
import { AboutScreen } from './screens/AboutScreen';
import { AttendanceTab } from './screens/AttendanceTab';
import { DeadlinesScreen } from './screens/DeadlinesScreen';
import { DebtsScreen } from './screens/DebtsScreen';
import { GradesTab } from './screens/GradesTab';
import { OnboardingScreen } from './screens/OnboardingScreen';
import { PlansScreen } from './screens/PlansScreen';
import { PrivacyScreen } from './screens/PrivacyScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { ThemeProvider, useTheme } from './theme/ThemeContext';
import { getThemeTokens, updateThemeColorMeta } from './theme/themeSpecs';
import type {
  AppScreen,
  Deadline,
  Debt,
  GradeComponent,
  MainTab,
  PersonalPlan,
  QuickLink,
  ScheduleItem,
  StudySubject,
  StudySubjectWithComponents,
  StudySubTab,
} from './types/models';
import {
  buildSourceKey,
  canonicalTaskKey,
  reconcileIncomingDeadlines,
} from './utils/dateAndPriority';
import {
  analyzeSyllabusFile,
  GeminiError,
  inferDocumentMimeType,
  MAX_GEMINI_FILE_BYTES,
  recognizeScheduleFromFile,
} from './utils/geminiClient';
import {
  getGeminiApiKeys,
  getMailCheckStatus,
  markFirstGeminiWarningSeen,
  shouldShowOnboardingOnLaunch,
} from './utils/settingsStorage';
import { normalizeSubjectName } from './utils/studyCalculations';
import {
  saveReviewedSyllabi,
  toEditableSyllabusResult,
  type SyllabusFileEntry,
} from './utils/syllabusImporter';

let nextToastId = 1;
let nextSyllabusEntryId = 1;

type PendingGeminiTransfer =
  | { kind: 'SYLLABUS'; files: File[] }
  | { kind: 'SCHEDULE'; file: File };

function DueDayApp() {
  const { language, t } = useI18n();
  const { appTheme, resolvedTheme } = useTheme();

  const [currentScreen, setCurrentScreen] = useState<AppScreen>(() =>
    shouldShowOnboardingOnLaunch() ? 'ONBOARDING' : 'MAIN'
  );
  const [onboardingReturnScreen, setOnboardingReturnScreen] = useState<AppScreen>('MAIN');
  const [privacyReturnScreen, setPrivacyReturnScreen] = useState<'SETTINGS' | 'ABOUT'>('SETTINGS');
  const [selectedTab, setSelectedTab] = useState<MainTab>('STUDY');
  const [studySubTab, setStudySubTab] = useState<StudySubTab>('DEADLINES');
  const [mailCheckStatus, setMailCheckStatus] = useState(() => getMailCheckStatus());
  const studyExpandable = useExpandableCardRegistry();

  useEffect(() => {
    const tokens = getThemeTokens(appTheme, resolvedTheme === 'dark');
    updateThemeColorMeta(currentScreen === 'MAIN' ? tokens.surfaceContainer : tokens.background);
  }, [appTheme, resolvedTheme, currentScreen]);

  const [deadlines, setDeadlines] = useState<Deadline[]>([]);
  const [quickLinks, setQuickLinks] = useState<QuickLink[]>([]);
  const [scheduleItems, setScheduleItems] = useState<ScheduleItem[]>([]);
  const [personalPlans, setPersonalPlans] = useState<PersonalPlan[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [subjectsWithComponents, setSubjectsWithComponents] = useState<
    StudySubjectWithComponents[]
  >([]);

  const [subjectDialogOpen, setSubjectDialogOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<StudySubject | null>(null);
  const [subjectToDelete, setSubjectToDelete] = useState<StudySubject | null>(null);

  // Gemini upload & review states
  const syllabusInputRef = useRef<HTMLInputElement | null>(null);
  const scheduleInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingTransfer, setPendingTransfer] = useState<PendingGeminiTransfer | null>(null);

  const [syllabusFiles, setSyllabusFiles] = useState<SyllabusFileEntry[]>([]);
  const [showSyllabusDialog, setShowSyllabusDialog] = useState(false);
  const [isSavingSyllabus, setIsSavingSyllabus] = useState(false);
  const processingSyllabusRef = useRef(false);

  const [isRecognizingSchedule, setIsRecognizingSchedule] = useState(false);
  const [recognizedSchedule, setRecognizedSchedule] = useState<Array<
    Omit<ScheduleItem, 'id'>
  > | null>(null);
  const [showEmailImportDialog, setShowEmailImportDialog] = useState(false);
  const [showGmailCheckDialog, setShowGmailCheckDialog] = useState(false);

  const [snackbar, setSnackbar] = useState<SnackbarMessage | null>(null);
  const [isWideLayout, setIsWideLayout] = useState(false);
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const onOffline = () => setIsOffline(true);
    const onOnline = () => setIsOffline(false);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  const showSnackbar = useCallback(
    (text: string, actionLabel?: string, onAction?: () => void) => {
      setSnackbar({
        id: nextToastId++,
        text,
        actionLabel,
        onAction,
      });
    },
    []
  );

  const reloadData = useCallback(async () => {
    const [dls, links, sched, plans, allDebts, subjects] = await Promise.all([
      dbApi.getAllDeadlines(),
      dbApi.getAllQuickLinks(),
      dbApi.getAllScheduleItems(),
      dbApi.getAllPersonalPlans(),
      dbApi.getAllDebts(),
      dbApi.getSubjectsWithComponents(),
    ]);
    setDeadlines(dls);
    setQuickLinks(links);
    setScheduleItems(sched);
    setPersonalPlans(plans);
    setDebts(allDebts);
    setSubjectsWithComponents(subjects);
  }, []);

  useEffect(() => {
    void dbApi.init().then(reloadData);
  }, [reloadData]);

  const existingSubjectNames = useMemo(
    () => new Set(subjectsWithComponents.map((s) => normalizeSubjectName(s.subject.name))),
    [subjectsWithComponents]
  );

  const existingDeadlineKeys = useMemo(() => {
    const sourceKeys = new Set<string>();
    const goalMillisPairs = new Set<string>();
    for (const d of deadlines) {
      sourceKeys.add(buildSourceKey(d.goal, d.date));
      if (d.sourceKey.trim()) sourceKeys.add(d.sourceKey.trim());
      if (d.dateMillis > 0) {
        goalMillisPairs.add(`${normalizeSubjectName(d.goal)}|${d.dateMillis}`);
      }
    }
    return { sourceKeys, goalMillisPairs };
  }, [deadlines]);

  const formatGeminiError = useCallback(
    (err: unknown, mode: 'syllabus' | 'schedule' | 'email'): string => {
      if (err instanceof GeminiError) {
        switch (err.code) {
          case 'NO_KEYS':
            return t('error_gemini_no_keys');
          case 'QUOTA_EXHAUSTED':
            return t('error_gemini_quota_exhausted', err.keyCount ?? 1);
          case 'API_ERROR':
            return t('error_gemini_api', err.httpStatus ?? 0, err.detail ?? '');
          case 'INVALID_JSON':
            return t(
              mode === 'syllabus'
                ? 'error_gemini_invalid_syllabus_json'
                : mode === 'schedule'
                  ? 'error_gemini_invalid_schedule_json'
                  : 'error_gemini_invalid_json',
              err.detail ?? ''
            );
          case 'MAX_ATTEMPTS':
            return t(
              mode === 'syllabus'
                ? 'error_gemini_syllabus_max_attempts'
                : mode === 'schedule'
                  ? 'error_gemini_schedule_max_attempts'
                  : 'error_gemini_max_attempts'
            );
          case 'NETWORK':
            return err.detail || t('mail_unknown_gemini_error');
          case 'TOO_LONG':
            return err.message;
        }
      }
      return err instanceof Error ? err.message : t('mail_unknown_gemini_error');
    },
    [t]
  );

  // Sequential per-file syllabus processor (one file at a time, never retries succeeded files)
  useEffect(() => {
    if (!showSyllabusDialog || processingSyllabusRef.current) return;
    const nextPending = syllabusFiles.find((f) => f.status === 'PENDING');
    if (!nextPending) return;

    processingSyllabusRef.current = true;
    const targetId = nextPending.id;

    setSyllabusFiles((prev) =>
      prev.map((f) =>
        f.id === targetId ? { ...f, status: 'PROCESSING', errorMessage: null } : f
      )
    );

    void (async () => {
      try {
        const keys = getGeminiApiKeys();
        if (!keys.trim()) {
          throw new GeminiError('NO_KEYS', 'No keys');
        }
        if (nextPending.file.size === 0) {
          throw new Error(t('snackbar_file_read_failed'));
        }
        if (nextPending.file.size > MAX_GEMINI_FILE_BYTES) {
          throw new Error(t('syllabus_error_file_too_large'));
        }
        const parsed = await analyzeSyllabusFile(nextPending.file, keys, language);
        const editable = toEditableSyllabusResult(parsed, targetId * 1000);
        processingSyllabusRef.current = false;
        setSyllabusFiles((prev) =>
          prev.map((f) =>
            f.id === targetId
              ? { ...f, status: 'SUCCESS', errorMessage: null, result: editable }
              : f
          )
        );
      } catch (err) {
        const msg = formatGeminiError(err, 'syllabus');
        processingSyllabusRef.current = false;
        setSyllabusFiles((prev) =>
          prev.map((f) =>
            f.id === targetId ? { ...f, status: 'ERROR', errorMessage: msg } : f
          )
        );
      }
    })();
  }, [showSyllabusDialog, syllabusFiles, formatGeminiError, language, t]);

  const ensureGeminiKeysOrWarn = (): boolean => {
    if (!getGeminiApiKeys().trim()) {
      showSnackbar(t('snackbar_gemini_keys_missing'), t('action_settings'), () =>
        setCurrentScreen('SETTINGS')
      );
      return false;
    }
    return true;
  };

  const handleTriggerSyllabusPicker = () => {
    if (!ensureGeminiKeysOrWarn()) return;
    syllabusInputRef.current?.click();
  };

  const handleTriggerSchedulePicker = () => {
    if (!ensureGeminiKeysOrWarn()) return;
    scheduleInputRef.current?.click();
  };

  const handleSyllabusFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (selected.length === 0) return;
    setPendingTransfer({ kind: 'SYLLABUS', files: selected });
  };

  const handleScheduleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPendingTransfer({ kind: 'SCHEDULE', file });
  };

  const handleConfirmGeminiTransfer = async () => {
    if (!pendingTransfer) return;
    markFirstGeminiWarningSeen();
    const transfer = pendingTransfer;
    setPendingTransfer(null);

    if (transfer.kind === 'SYLLABUS') {
      const entries: SyllabusFileEntry[] = transfer.files.map((file) => ({
        id: nextSyllabusEntryId++,
        file,
        fileName: file.name || `syllabus_${nextSyllabusEntryId}`,
        mimeType: inferDocumentMimeType(file, 'application/pdf'),
        status: 'PENDING',
        errorMessage: null,
        result: null,
        includeInSave: true,
      }));
      setSyllabusFiles((prev) => [...prev, ...entries]);
      setShowSyllabusDialog(true);
      return;
    }

    // Schedule recognition
    const keys = getGeminiApiKeys();
    if (!keys.trim()) {
      showSnackbar(t('snackbar_gemini_keys_missing'), t('action_settings'), () =>
        setCurrentScreen('SETTINGS')
      );
      return;
    }

    if (transfer.file.size === 0) {
      showSnackbar(t('snackbar_file_read_failed'));
      return;
    }
    if (transfer.file.size > MAX_GEMINI_FILE_BYTES) {
      showSnackbar(t('syllabus_error_file_too_large'));
      return;
    }

    setIsRecognizingSchedule(true);
    try {
      const items = await recognizeScheduleFromFile(transfer.file, keys, language);
      if (items.length === 0) {
        showSnackbar(t('snackbar_gemini_no_classes'));
      } else {
        setRecognizedSchedule(items);
      }
    } catch (err) {
      showSnackbar(t('snackbar_recognition_error', formatGeminiError(err, 'schedule')));
    } finally {
      setIsRecognizingSchedule(false);
    }
  };

  const handleSaveAllSyllabi = async () => {
    const resultsToSave = syllabusFiles
      .filter((f) => f.status === 'SUCCESS' && f.includeInSave && f.result !== null)
      .map((f) => f.result!);
    if (resultsToSave.length === 0 || isSavingSyllabus) return;

    setIsSavingSyllabus(true);
    try {
      const summary = await saveReviewedSyllabi(resultsToSave, t('not_specified'));
      await reloadData();
      setShowSyllabusDialog(false);
      setSyllabusFiles([]);

      const totalSubjects = summary.subjectsCreated + summary.subjectsUpdated;
      const totalDups = summary.componentsSkippedDuplicate + summary.deadlinesSkippedDuplicate;
      const msg =
        totalDups > 0
          ? t(
              'snackbar_syllabus_saved_with_dups',
              totalSubjects,
              summary.componentsAdded,
              summary.deadlinesAdded,
              totalDups
            )
          : t(
              'snackbar_syllabus_saved',
              totalSubjects,
              summary.componentsAdded,
              summary.deadlinesAdded
            );
      showSnackbar(msg);
    } finally {
      setIsSavingSyllabus(false);
    }
  };

  const handleSaveEmailDeadlines = async (
    items: Array<Omit<Deadline, 'id'>>
  ): Promise<{ added: number; updated: number; skippedDuplicates: number }> => {
    const [existing, deletedKeys] = await Promise.all([
      dbApi.getAllDeadlines(),
      dbApi.getDeletedDeadlineKeys(),
    ]);

    const { toAdd, toUpdate, skippedDuplicates } = reconcileIncomingDeadlines(
      items,
      existing,
      deletedKeys,
      t('mail_see_email')
    );

    for (const updated of toUpdate) {
      await dbApi.updateDeadline(updated);
    }
    for (const created of toAdd) {
      await dbApi.addDeadline(created);
    }

    await reloadData();
    return {
      added: toAdd.length,
      updated: toUpdate.length,
      skippedDuplicates,
    };
  };

  // Deadlines handlers
  const handleAddDeadline = async (item: Omit<Deadline, 'id'>) => {
    const taskKey = canonicalTaskKey(item.goal);
    if (taskKey) {
      await dbApi.removeDeletedDeadlineKey(taskKey);
    }
    await dbApi.addDeadline(item);
    await reloadData();
  };

  const handleUpdateDeadline = async (item: Deadline) => {
    await dbApi.updateDeadline({ ...item, isUserEdited: true });
    await reloadData();
  };

  const handleCompleteDeadline = async (item: Deadline) => {
    await dbApi.setDeadlineCompleted(item.id, true, Date.now());
    await reloadData();
    showSnackbar(t('snackbar_deadline_completed', item.goal), t('btn_undo'), () => {
      void dbApi.setDeadlineCompleted(item.id, false, 0).then(reloadData);
    });
  };

  const handleRestoreDeadline = async (item: Deadline) => {
    await dbApi.setDeadlineCompleted(item.id, false, 0);
    await reloadData();
  };

  const handleDeleteDeadline = async (item: Deadline) => {
    const taskKey = canonicalTaskKey(item.goal);
    await dbApi.deleteDeadline(item.id);
    if (taskKey) {
      await dbApi.markDeletedDeadlineKey(taskKey);
    }
    await reloadData();
    const { id: _id, ...rest } = item;
    showSnackbar(t('snackbar_deleted_undo_title', item.goal), t('action_undo'), () => {
      void (async () => {
        if (taskKey) {
          await dbApi.removeDeletedDeadlineKey(taskKey);
        }
        await dbApi.addDeadline(rest);
        await reloadData();
      })();
    });
  };

  // Quick links handlers
  const handleAddQuickLink = async (title: string, url: string) => {
    await dbApi.addQuickLink({ title, url });
    await reloadData();
  };

  const handleUpdateQuickLink = async (link: QuickLink) => {
    await dbApi.updateQuickLink(link);
    await reloadData();
  };

  const handleDeleteQuickLink = async (id: number) => {
    const existing = quickLinks.find((l) => l.id === id);
    await dbApi.deleteQuickLink(id);
    await reloadData();
    if (existing) {
      showSnackbar(t('snackbar_deleted_undo_title', existing.title), t('action_undo'), () => {
        void dbApi.addQuickLink({ title: existing.title, url: existing.url }).then(reloadData);
      });
    }
  };

  // Study subjects & grade components handlers
  const handleSaveSubject = async (
    subjectData: Omit<StudySubject, 'id'>,
    existingId?: number
  ) => {
    if (existingId === undefined) {
      const normName = normalizeSubjectName(subjectData.name);
      const duplicate = subjectsWithComponents.find(
        (s) => normalizeSubjectName(s.subject.name) === normName
      );
      if (duplicate) {
        await dbApi.updateStudySubject({
          ...duplicate.subject,
          weeks: subjectData.weeks,
          hoursPerWeek: subjectData.hoursPerWeek,
          minAttendancePercent:
            subjectData.minAttendancePercent ?? duplicate.subject.minAttendancePercent,
          targetGrade: subjectData.targetGrade ?? duplicate.subject.targetGrade,
        });
      } else {
        await dbApi.addStudySubject(subjectData);
      }
    } else {
      await dbApi.updateStudySubject({ ...subjectData, id: existingId });
    }
    setSubjectDialogOpen(false);
    setEditingSubject(null);
    await reloadData();
  };

  const handleChangeMissedHours = async (subject: StudySubject, delta: number) => {
    const next = Math.max(0, subject.missedHours + delta);
    if (next === subject.missedHours) return;
    await dbApi.updateSubjectMissedHours(subject.id, next);
    await reloadData();
  };

  const handleUpdateTargetGrade = async (subjectId: number, targetGrade: number | null) => {
    await dbApi.updateSubjectTargetGrade(subjectId, targetGrade);
    await reloadData();
  };

  const handleAddComponent = async (comp: Omit<GradeComponent, 'id'>) => {
    await dbApi.addGradeComponent(comp);
    await reloadData();
  };

  const handleUpdateComponent = async (comp: GradeComponent) => {
    await dbApi.updateGradeComponent(comp);
    await reloadData();
  };

  const handleDeleteComponent = async (id: number) => {
    await dbApi.deleteGradeComponent(id);
    await reloadData();
  };

  // Schedule & Personal plans handlers
  const handleAddClass = async (item: Omit<ScheduleItem, 'id'>) => {
    await dbApi.addScheduleItem(item);
    await reloadData();
  };

  const handleUpdateClass = async (item: ScheduleItem) => {
    await dbApi.updateScheduleItem(item);
    await reloadData();
  };

  const handleDeleteClass = async (item: ScheduleItem) => {
    await dbApi.deleteScheduleItem(item.id);
    await reloadData();
    const { id: _id, ...rest } = item;
    showSnackbar(t('snackbar_deleted_undo_title', item.subject), t('action_undo'), () => {
      void dbApi.addScheduleItem(rest).then(reloadData);
    });
  };

  const handleAddPlan = async (item: Omit<PersonalPlan, 'id'>) => {
    await dbApi.addPersonalPlan(item);
    await reloadData();
  };

  const handleAddPlansBatch = async (items: Array<Omit<PersonalPlan, 'id'>>) => {
    await dbApi.addPersonalPlans(items);
    await reloadData();
  };

  const handleUpdatePlan = async (item: PersonalPlan) => {
    await dbApi.updatePersonalPlan(item);
    await reloadData();
  };

  const handleDeletePlan = async (item: PersonalPlan) => {
    await dbApi.deletePersonalPlan(item.id);
    await reloadData();
    const { id: _id, ...rest } = item;
    showSnackbar(t('snackbar_deleted_undo_title', item.title), t('action_undo'), () => {
      void dbApi.addPersonalPlan(rest).then(reloadData);
    });
  };

  // Debts handlers (strictly local, never sent to Gemini)
  const handleAddDebt = async (debt: Omit<Debt, 'id'>) => {
    await dbApi.addDebt(debt);
    await reloadData();
  };

  const handleUpdateDebt = async (debt: Debt) => {
    await dbApi.updateDebt(debt);
    await reloadData();
  };

  const handleDeleteDebt = async (debt: Debt) => {
    await dbApi.deleteDebt(debt.id);
    await reloadData();
    const { id: _id, ...rest } = debt;
    showSnackbar(t('snackbar_deleted_undo_title', debt.amount), t('action_undo'), () => {
      void dbApi.addDebt(rest).then(reloadData);
    });
  };

  const tabTitleKey =
    selectedTab === 'STUDY'
      ? 'tab_study'
      : selectedTab === 'PLANS'
        ? 'tab_plans'
        : 'tab_debts';

  const topBarTitle =
    currentScreen === 'SETTINGS'
      ? t('screen_settings')
      : currentScreen === 'ABOUT'
        ? t('screen_about')
        : currentScreen === 'PRIVACY'
          ? t('screen_privacy')
          : `${t('app_name')} • ${t(tabTitleKey)}`;

  const pendingFileNames = pendingTransfer
    ? pendingTransfer.kind === 'SYLLABUS'
      ? pendingTransfer.files.map((f) => `• ${f.name}`).join('\n')
      : `• ${pendingTransfer.file.name}`
    : '';

  const handleOpenGmailCheck = () => {
    if (!ensureGeminiKeysOrWarn()) return;
    setShowGmailCheckDialog(true);
  };

  return (
    <div
      className={`app-shell ${currentScreen === 'MAIN' ? 'app-shell--has-nav' : ''} ${
        isWideLayout && currentScreen === 'MAIN' && selectedTab === 'PLANS' ? 'app-shell--wide' : ''
      }`}
    >
      <input
        ref={syllabusInputRef}
        type="file"
        accept="application/pdf,image/*"
        multiple
        style={{ display: 'none' }}
        onChange={handleSyllabusFilesSelected}
      />
      <input
        ref={scheduleInputRef}
        type="file"
        accept="image/*,application/pdf"
        style={{ display: 'none' }}
        onChange={handleScheduleFileSelected}
      />

      {currentScreen !== 'ONBOARDING' && (
        <header className="top-bar">
          <div className="top-bar-left">
            {currentScreen !== 'MAIN' && (
              <button
                type="button"
                className="icon-btn"
                aria-label={t('cd_back')}
                onClick={() => {
                  if (currentScreen === 'PRIVACY') {
                    setCurrentScreen(privacyReturnScreen);
                  } else if (currentScreen === 'ABOUT') {
                    setCurrentScreen('SETTINGS');
                  } else {
                    setCurrentScreen('MAIN');
                  }
                }}
              >
                <Icon name="back" size={22} />
              </button>
            )}
            <h1 className="top-bar-title">{topBarTitle}</h1>
          </div>

          {currentScreen === 'MAIN' && (
            <div className="top-bar-actions">
              {selectedTab === 'STUDY' && (
                <button
                  type="button"
                  className="btn btn--tonal top-bar-check-btn"
                  onClick={handleOpenGmailCheck}
                >
                  <Icon name="refresh" size={18} />
                  <span>{t('btn_check')}</span>
                </button>
              )}
              <button
                type="button"
                className="icon-btn"
                aria-label={t('cd_settings')}
                onClick={() => setCurrentScreen('SETTINGS')}
              >
                <Icon name="settings" size={22} />
              </button>
            </div>
          )}
        </header>
      )}

      <main
        className={`main-content ${currentScreen !== 'MAIN' ? 'main-content--no-nav' : ''}`}
      >
        {isOffline && (
          <div className="offline-bar" role="status">
            {t('offline_banner')}
          </div>
        )}
        {currentScreen === 'MAIN' && <IosInstallBanner />}

        {currentScreen === 'MAIN' && selectedTab === 'STUDY' && (
          <>
            <div className="sub-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={studySubTab === 'DEADLINES'}
                className={`sub-tab ${studySubTab === 'DEADLINES' ? 'active' : ''}`}
                onClick={() => setStudySubTab('DEADLINES')}
              >
                {t('study_tab_deadlines')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={studySubTab === 'ATTENDANCE'}
                className={`sub-tab ${studySubTab === 'ATTENDANCE' ? 'active' : ''}`}
                onClick={() => setStudySubTab('ATTENDANCE')}
              >
                {t('study_tab_attendance')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={studySubTab === 'GRADES'}
                className={`sub-tab ${studySubTab === 'GRADES' ? 'active' : ''}`}
                onClick={() => setStudySubTab('GRADES')}
              >
                {t('study_tab_grades')}
              </button>
            </div>

            {studySubTab === 'DEADLINES' && (
              <DeadlinesScreen
                deadlines={deadlines}
                quickLinks={quickLinks}
                mailCheckStatus={mailCheckStatus}
                onAddDeadline={handleAddDeadline}
                onUpdateDeadline={handleUpdateDeadline}
                onCompleteDeadline={handleCompleteDeadline}
                onRestoreDeadline={handleRestoreDeadline}
                onDeleteDeadline={handleDeleteDeadline}
                onAddQuickLink={handleAddQuickLink}
                onUpdateQuickLink={handleUpdateQuickLink}
                onDeleteQuickLink={handleDeleteQuickLink}
                onCheckGmail={handleOpenGmailCheck}
                onImportFromEmail={() => setShowEmailImportDialog(true)}
                onUploadSyllabus={handleTriggerSyllabusPicker}
                onShowMessage={(msg) => showSnackbar(msg)}
              />
            )}

            {studySubTab === 'ATTENDANCE' && (
              <AttendanceTab
                subjects={subjectsWithComponents}
                expandable={studyExpandable}
                onAddSubject={() => {
                  setEditingSubject(null);
                  setSubjectDialogOpen(true);
                }}
                onEditSubject={(subj) => {
                  setEditingSubject(subj);
                  setSubjectDialogOpen(true);
                }}
                onDeleteSubject={(subj) => setSubjectToDelete(subj)}
                onChangeMissedHours={handleChangeMissedHours}
                onUploadSyllabus={handleTriggerSyllabusPicker}
              />
            )}

            {studySubTab === 'GRADES' && (
              <GradesTab
                subjects={subjectsWithComponents}
                expandable={studyExpandable}
                onAddSubject={() => {
                  setEditingSubject(null);
                  setSubjectDialogOpen(true);
                }}
                onEditSubject={(subj) => {
                  setEditingSubject(subj);
                  setSubjectDialogOpen(true);
                }}
                onDeleteSubject={(subj) => setSubjectToDelete(subj)}
                onUpdateTargetGrade={handleUpdateTargetGrade}
                onAddComponent={handleAddComponent}
                onUpdateComponent={handleUpdateComponent}
                onDeleteComponent={handleDeleteComponent}
                onUploadSyllabus={handleTriggerSyllabusPicker}
              />
            )}
          </>
        )}

        {currentScreen === 'MAIN' && selectedTab === 'PLANS' && (
          <PlansScreen
            scheduleItems={scheduleItems}
            personalPlans={personalPlans}
            onAddClass={handleAddClass}
            onUpdateClass={handleUpdateClass}
            onDeleteClass={handleDeleteClass}
            onAddPlan={handleAddPlan}
            onAddPlansBatch={handleAddPlansBatch}
            onUpdatePlan={handleUpdatePlan}
            onDeletePlan={handleDeletePlan}
            onUploadSchedule={handleTriggerSchedulePicker}
            isRecognizingSchedule={isRecognizingSchedule}
            onWideLayoutChange={setIsWideLayout}
            onShowSnackbar={showSnackbar}
            onOpenSettings={() => setCurrentScreen('SETTINGS')}
          />
        )}

        {currentScreen === 'MAIN' && selectedTab === 'DEBTS' && (
          <DebtsScreen
            debts={debts}
            onAddDebt={handleAddDebt}
            onUpdateDebt={handleUpdateDebt}
            onDeleteDebt={handleDeleteDebt}
          />
        )}

        {currentScreen === 'SETTINGS' && (
          <SettingsScreen
            deadlines={deadlines}
            onDataChanged={reloadData}
            onSaved={() => setCurrentScreen('MAIN')}
            onOpenAbout={() => setCurrentScreen('ABOUT')}
            onOpenPrivacy={() => {
              setPrivacyReturnScreen('SETTINGS');
              setCurrentScreen('PRIVACY');
            }}
            onOpenSetupGuide={() => {
              setOnboardingReturnScreen('SETTINGS');
              setCurrentScreen('ONBOARDING');
            }}
            onShowMessage={(msg) => showSnackbar(msg)}
          />
        )}

        {currentScreen === 'ABOUT' && (
          <AboutScreen
            onShowMessage={(msg) => showSnackbar(msg)}
            onOpenPrivacy={() => {
              setPrivacyReturnScreen('ABOUT');
              setCurrentScreen('PRIVACY');
            }}
          />
        )}

        {currentScreen === 'PRIVACY' && (
          <PrivacyScreen onOpenSettings={() => setCurrentScreen('SETTINGS')} />
        )}

        {currentScreen === 'ONBOARDING' && (
          <OnboardingScreen
            onClose={(savedChanges) => {
              if (savedChanges) {
                showSnackbar(t('snackbar_settings_saved'));
              }
              setCurrentScreen(onboardingReturnScreen);
              setOnboardingReturnScreen('MAIN');
            }}
          />
        )}
      </main>

      {currentScreen === 'MAIN' && (
        <nav className="bottom-nav" aria-label="Main navigation">
          {(
            [
              { id: 'STUDY', icon: 'book_ribbon', label: t('tab_study') },
              { id: 'PLANS', icon: 'calendar', label: t('tab_plans') },
              { id: 'DEBTS', icon: 'debts', label: t('tab_debts') },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`bottom-nav-item ${selectedTab === tab.id ? 'active' : ''}`}
              onClick={() => setSelectedTab(tab.id)}
            >
              <span className="bottom-nav-pill">
                <Icon name={tab.icon} size={24} />
              </span>
              <span>{tab.label}</span>
            </button>
          ))}
        </nav>
      )}

      {subjectDialogOpen && (
        <AddEditStudySubjectDialog
          initialSubject={editingSubject}
          scheduleItems={scheduleItems}
          existingSubjectNames={existingSubjectNames}
          onDismiss={() => {
            setSubjectDialogOpen(false);
            setEditingSubject(null);
          }}
          onSave={handleSaveSubject}
        />
      )}

      {subjectToDelete && (
        <ConfirmDialog
          title={t('dialog_delete_subject_title')}
          message={t('dialog_delete_subject_message', subjectToDelete.name)}
          onCancel={() => setSubjectToDelete(null)}
          onConfirm={async () => {
            const target = subjectToDelete;
            setSubjectToDelete(null);
            await dbApi.deleteStudySubject(target.id);
            await reloadData();
          }}
        />
      )}

      {/* Explicit warning before transmitting file(s) to Google Gemini */}
      {pendingTransfer && (
        <ConfirmDialog
          title={t('gemini_privacy_warning_title')}
          message={`${t('gemini_privacy_warning_body')}\n\n${pendingFileNames}`}
          confirmLabel={t('btn_send_to_gemini')}
          danger={false}
          onCancel={() => setPendingTransfer(null)}
          onConfirm={() => void handleConfirmGeminiTransfer()}
        />
      )}

      {/* Syllabus review & edit modal */}
      {showSyllabusDialog && (
        <SyllabusImportDialog
          files={syllabusFiles}
          scheduleItems={scheduleItems}
          existingSubjectNames={existingSubjectNames}
          existingDeadlineKeys={existingDeadlineKeys}
          isSaving={isSavingSyllabus}
          onUpdateFile={(updated) =>
            setSyllabusFiles((prev) =>
              prev.map((item) => (item.id === updated.id ? updated : item))
            )
          }
          onRetryFile={(entryId) =>
            setSyllabusFiles((prev) =>
              prev.map((item) =>
                item.id === entryId
                  ? { ...item, status: 'PENDING', errorMessage: null }
                  : item
              )
            )
          }
          onRemoveFile={(entryId) => {
            setSyllabusFiles((prev) => {
              const next = prev.filter((item) => item.id !== entryId);
              if (next.length === 0) setShowSyllabusDialog(false);
              return next;
            });
          }}
          onAddMoreFiles={handleTriggerSyllabusPicker}
          onDismiss={() => {
            if (!isSavingSyllabus) {
              setShowSyllabusDialog(false);
              setSyllabusFiles([]);
            }
          }}
          onSaveAll={() => void handleSaveAllSyllabi()}
        />
      )}

      {/* Schedule review & edit modal */}
      {recognizedSchedule && (
        <ScheduleReviewDialog
          initialItems={recognizedSchedule}
          onDismiss={() => setRecognizedSchedule(null)}
          onConfirmSave={async (confirmed) => {
            await dbApi.addScheduleItems(confirmed);
            await reloadData();
            setRecognizedSchedule(null);
            showSnackbar(t('snackbar_classes_added', confirmed.length));
          }}
        />
      )}

      {/* Gmail read-only check & review modal */}
      {showGmailCheckDialog && (
        <GmailCheckDialog
          existingDeadlines={deadlines}
          formatGeminiError={(err) => formatGeminiError(err, 'email')}
          onSaveDeadlines={handleSaveEmailDeadlines}
          onStatusChanged={() => setMailCheckStatus(getMailCheckStatus())}
          onDismiss={() => setShowGmailCheckDialog(false)}
          onShowMessage={(msg) => showSnackbar(msg)}
        />
      )}

      {/* Email deadlines import & review modal */}
      {showEmailImportDialog && (
        <EmailImportDialog
          existingDeadlines={deadlines}
          formatGeminiError={(err) => formatGeminiError(err, 'email')}
          onSaveDeadlines={handleSaveEmailDeadlines}
          onDismiss={() => setShowEmailImportDialog(false)}
          onOpenSettings={() => setCurrentScreen('SETTINGS')}
          onShowMessage={(msg) => showSnackbar(msg)}
        />
      )}

      <Snackbar message={snackbar} onClose={() => setSnackbar(null)} />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <DueDayApp />
      </I18nProvider>
    </ThemeProvider>
  );
}
