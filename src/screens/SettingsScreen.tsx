import { useRef, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Icon } from '../components/Icons';
import { ThemePicker } from '../components/ThemePicker';
import { dbApi } from '../db/database';
import { useI18n } from '../i18n/I18nContext';
import type { AppLanguage, BackupData, Deadline } from '../types/models';
import {
  backupToJsonString,
  buildBackupFromDatabase,
  countBackupRecords,
  parseAndValidateBackup,
  triggerJsonDownload,
} from '../utils/backupManager';
import { canonicalTaskKey, formatDeadlineDate } from '../utils/dateAndPriority';
import { getGeminiApiKeys, saveGeminiApiKeys } from '../utils/settingsStorage';

interface SettingsScreenProps {
  deadlines: Deadline[];
  onDataChanged: () => Promise<void>;
  onSaved: () => void;
  onOpenAbout: () => void;
  onOpenPrivacy: () => void;
  onOpenSetupGuide: () => void;
  onShowMessage: (text: string) => void;
}

function isSyllabusCleanupCandidate(deadline: Deadline): boolean {
  if (deadline.isUserEdited) return false;
  return deadline.sourceType === 'SYLLABUS' || deadline.sourceType === 'UNKNOWN';
}

function isDefaultSelectedForCleanup(deadline: Deadline): boolean {
  return !deadline.isUserEdited && deadline.sourceType === 'SYLLABUS';
}

export function SettingsScreen({
  deadlines,
  onDataChanged,
  onSaved,
  onOpenAbout,
  onOpenPrivacy,
  onOpenSetupGuide,
  onShowMessage,
}: SettingsScreenProps) {
  const { language, setLanguage, t } = useI18n();

  const [geminiKeys, setGeminiKeys] = useState(() => getGeminiApiKeys());
  const [keysVisible, setKeysVisible] = useState(false);

  const [isBackupBusy, setIsBackupBusy] = useState(false);
  const [pendingImport, setPendingImport] = useState<BackupData | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cleanupDialogOpen, setCleanupDialogOpen] = useState(false);
  const [cleanupCandidates, setCleanupCandidates] = useState<Deadline[]>([]);
  const [cleanupSelectedIds, setCleanupSelectedIds] = useState<Set<number>>(new Set());
  const [cleanupConfirmOpen, setCleanupConfirmOpen] = useState(false);

  const languageOptions: Array<{ code: AppLanguage; label: string }> = [
    { code: 'en', label: t('lang_en') },
    { code: 'ru', label: t('lang_ru') },
    { code: 'tr', label: t('lang_tr') },
  ];

  const handleSaveSettings = () => {
    saveGeminiApiKeys(geminiKeys);
    onShowMessage(t('snackbar_settings_saved'));
    onSaved();
  };

  const handleExportBackup = async () => {
    if (isBackupBusy) return;
    setIsBackupBusy(true);
    try {
      const backup = await buildBackupFromDatabase();
      const jsonText = backupToJsonString(backup);
      const count = countBackupRecords(backup);
      triggerJsonDownload(jsonText);
      onShowMessage(t('backup_export_success', count));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onShowMessage(t('backup_export_error', msg));
    } finally {
      setIsBackupBusy(false);
    }
  };

  const handleImportFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsBackupBusy(true);
    try {
      const rawJson = await file.text();
      const result = parseAndValidateBackup(rawJson);
      if (!result.ok) {
        const errKey =
          result.error === 'EMPTY_FILE'
            ? 'backup_error_empty_file'
            : result.error === 'UNSUPPORTED_VERSION'
              ? 'backup_error_unsupported_version'
              : result.error === 'CORRUPTED_DATA'
                ? 'backup_error_corrupted_data'
                : 'backup_error_invalid_format';
        onShowMessage(t('backup_import_error', t(errKey)));
      } else {
        setPendingImport(result.data);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('backup_error_invalid_format');
      onShowMessage(t('backup_import_error', msg));
    } finally {
      setIsBackupBusy(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport) return;
    const toImport = pendingImport;
    setPendingImport(null);
    setIsBackupBusy(true);
    try {
      await dbApi.replaceAllInTransaction(toImport);
      await onDataChanged();
      onShowMessage(t('backup_import_success', countBackupRecords(toImport)));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onShowMessage(t('backup_import_error', msg));
    } finally {
      setIsBackupBusy(false);
    }
  };

  const openSyllabusCleanup = () => {
    const candidates = deadlines.filter(isSyllabusCleanupCandidate);
    setCleanupCandidates(candidates);
    setCleanupSelectedIds(
      new Set(candidates.filter(isDefaultSelectedForCleanup).map((d) => d.id))
    );
    setCleanupDialogOpen(true);
  };

  const toggleCleanupId = (id: number) => {
    setCleanupSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirmSyllabusCleanup = async () => {
    const ids = Array.from(cleanupSelectedIds);
    setCleanupConfirmOpen(false);
    setCleanupDialogOpen(false);
    if (ids.length === 0) return;
    const selectedSet = new Set(ids);
    for (const candidate of cleanupCandidates) {
      if (selectedSet.has(candidate.id)) {
        const key = canonicalTaskKey(candidate.goal);
        if (key) {
          await dbApi.markDeletedDeadlineKey(key);
        }
      }
    }
    await dbApi.deleteDeadlinesByIds(ids);
    await onDataChanged();
    onShowMessage(t('snackbar_syllabus_cleanup_deleted', ids.length));
  };

  return (
    <div className="page-container" style={{ gap: 14 }}>
      {/* Language */}
      <section className="card col" style={{ gap: 8 }}>
        <h2 className="settings-card-title">{t('settings_language_title')}</h2>
        <p className="text-xs text-muted" style={{ margin: 0 }}>
          {t('settings_language_desc')}
        </p>
        <div className="chip-row" style={{ marginTop: 2 }}>
          {languageOptions.map((opt) => (
            <button
              key={opt.code}
              type="button"
              className={`chip ${language === opt.code ? 'selected' : ''}`}
              onClick={() => setLanguage(opt.code)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </section>

      {/* Theme */}
      <ThemePicker />

      {/* Gemini API Keys */}
      <section className="card col" style={{ gap: 10 }}>
        <div className="col" style={{ gap: 4 }}>
          <h2 className="settings-card-title">{t('settings_ai_title')}</h2>
          <p className="text-xs text-muted" style={{ margin: 0 }}>
            {t('settings_ai_desc')}
          </p>
        </div>

        <div className="col" style={{ gap: 4 }}>
          <button
            type="button"
            className="btn btn--tonal btn--full"
            onClick={onOpenSetupGuide}
          >
            {t('btn_how_to_setup')}
          </button>
          <span className="text-xs text-muted">{t('settings_setup_guide_desc')}</span>
        </div>

        <div className="field">
          <div className="row-between">
            <label htmlFor="gemini-keys-input" className="field-label">
              {t('label_gemini_keys')}
            </label>
            <button
              type="button"
              className="btn btn--text btn--sm"
              onClick={() => setKeysVisible((v) => !v)}
            >
              {t(keysVisible ? 'btn_hide' : 'btn_show')}
            </button>
          </div>
          {keysVisible ? (
            <textarea
              id="gemini-keys-input"
              className="textarea"
              value={geminiKeys}
              onChange={(e) => setGeminiKeys(e.target.value)}
              placeholder={t('placeholder_gemini_keys')}
              rows={3}
              autoComplete="off"
              spellCheck={false}
            />
          ) : (
            <input
              id="gemini-keys-input"
              type="password"
              className="input"
              value={geminiKeys}
              onChange={(e) => setGeminiKeys(e.target.value)}
              placeholder={t('placeholder_gemini_keys')}
              autoComplete="off"
            />
          )}
          <span className="field-hint">{t('support_gemini_keys')}</span>
        </div>

        <button
          type="button"
          className="btn btn--primary btn--full"
          onClick={handleSaveSettings}
        >
          {t('btn_save_settings')}
        </button>
      </section>

      {/* Backup Export / Import */}
      <section className="card col" style={{ gap: 10 }}>
        <div className="col" style={{ gap: 4 }}>
          <h2 className="settings-card-title">{t('settings_backup_title')}</h2>
          <p className="text-xs text-muted" style={{ margin: 0 }}>
            {t('settings_backup_desc')}
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json,text/plain"
          style={{ display: 'none' }}
          onChange={handleImportFileSelected}
        />

        <div className="row">
          <button
            type="button"
            className="btn btn--tonal"
            style={{ flex: 1 }}
            disabled={isBackupBusy}
            onClick={() => void handleExportBackup()}
          >
            {t('btn_export_backup')}
          </button>
          <button
            type="button"
            className="btn btn--outlined"
            style={{ flex: 1 }}
            disabled={isBackupBusy}
            onClick={() => fileInputRef.current?.click()}
          >
            {t('btn_import_backup')}
          </button>
        </div>
      </section>

      {/* Syllabus deadlines cleanup */}
      <section className="card col" style={{ gap: 10 }}>
        <div className="col" style={{ gap: 4 }}>
          <h2 className="settings-card-title">{t('settings_syllabus_cleanup_title')}</h2>
          <p className="text-xs text-muted" style={{ margin: 0 }}>
            {t('settings_syllabus_cleanup_desc')}
          </p>
        </div>
        <button
          type="button"
          className="btn btn--danger-outline btn--full"
          onClick={openSyllabusCleanup}
        >
          {t('btn_delete_syllabus_deadlines')}
        </button>
      </section>

      {/* iPhone Home Screen tip */}
      <section className="card row" style={{ gap: 12 }}>
        <div className="ios-banner-icon">
          <Icon name="ios_share" size={20} />
        </div>
        <div className="flex-1 col" style={{ gap: 2 }}>
          <strong style={{ fontSize: 14 }}>{t('settings_ios_hint_title')}</strong>
          <span className="text-xs text-muted">{t('settings_ios_hint_desc')}</span>
        </div>
      </section>

      {/* Honest browser background limitations notice */}
      <section className="card col" style={{ gap: 6 }}>
        <div className="row" style={{ gap: 8 }}>
          <Icon name="schedule" size={18} style={{ color: 'var(--accent)' }} />
          <h2 className="settings-card-title">{t('privacy_browser_limits_title')}</h2>
        </div>
        <p className="text-xs text-muted" style={{ margin: 0, whiteSpace: 'pre-line' }}>
          {t('settings_browser_limits_short')}
        </p>
      </section>

      {/* Privacy page link */}
      <section className="card col" style={{ gap: 10 }}>
        <div className="row" style={{ gap: 8 }}>
          <Icon name="shield" size={20} style={{ color: 'var(--accent)' }} />
          <h2 className="settings-card-title">{t('screen_privacy')}</h2>
        </div>
        <p className="text-xs text-muted" style={{ margin: 0 }}>
          {t('about_privacy_text')}
        </p>
        <button
          type="button"
          className="btn btn--outlined btn--full"
          onClick={onOpenPrivacy}
        >
          {t('btn_open_privacy')}
        </button>
      </section>

      {/* About developer (moved from TopBar into Settings) */}
      <section className="card col" style={{ gap: 10 }}>
        <div className="row" style={{ gap: 8 }}>
          <Icon name="developer" size={20} style={{ color: 'var(--accent)' }} />
          <h2 className="settings-card-title">{t('screen_about')}</h2>
        </div>
        <p className="text-xs text-muted" style={{ margin: 0 }}>
          {t('about_made_by')} · {t('about_description')}
        </p>
        <button
          type="button"
          className="btn btn--outlined btn--full"
          onClick={onOpenAbout}
        >
          {t('btn_open_about')}
        </button>
      </section>

      {/* Import confirmation dialog */}
      {pendingImport && (
        <ConfirmDialog
          title={t('backup_import_confirm_title')}
          message={t(
            'backup_import_confirm_message',
            pendingImport.deadlines.length,
            pendingImport.scheduleItems.length,
            pendingImport.personalPlans.length,
            pendingImport.debts.length,
            pendingImport.quickLinks.length,
            pendingImport.studySubjects.length
          )}
          confirmLabel={t('btn_import_confirm')}
          danger={false}
          onCancel={() => setPendingImport(null)}
          onConfirm={() => void handleConfirmImport()}
        />
      )}

      {/* Syllabus cleanup list modal */}
      {cleanupDialogOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setCleanupDialogOpen(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">{t('dialog_syllabus_cleanup_title')}</h2>
              <button
                type="button"
                className="icon-btn icon-btn--sm"
                aria-label={t('btn_close')}
                onClick={() => setCleanupDialogOpen(false)}
              >
                <Icon name="close" size={18} />
              </button>
            </div>

            <div className="modal-body">
              <p className="text-xs text-muted" style={{ margin: 0 }}>
                {t('dialog_syllabus_cleanup_subtitle')}
              </p>

              {cleanupCandidates.length === 0 ? (
                <p className="text-sm text-muted" style={{ margin: '8px 0' }}>
                  {t('dialog_syllabus_cleanup_empty')}
                </p>
              ) : (
                <div className="col" style={{ gap: 8 }}>
                  {cleanupCandidates.map((item) => {
                    const checked = cleanupSelectedIds.has(item.id);
                    const isSyllabus = item.sourceType === 'SYLLABUS';
                    const formattedDate = formatDeadlineDate(
                      item.date,
                      item.dateMillis,
                      language,
                      t('date_unannounced')
                    );
                    return (
                      <label key={item.id} className="cleanup-row">
                        <input
                          type="checkbox"
                          className="checkbox"
                          checked={checked}
                          onChange={() => toggleCleanupId(item.id)}
                        />
                        <div className="flex-1 col" style={{ gap: 4 }}>
                          <span className="text-sm line-clamp-2" style={{ fontWeight: 550 }}>
                            {item.goal}
                          </span>
                          <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                            <span className="text-xs text-accent">{formattedDate}</span>
                            <span
                              className={`badge ${isSyllabus ? 'badge--primary' : 'badge--secondary'}`}
                            >
                              {t(isSyllabus ? 'source_badge_syllabus' : 'source_badge_unknown')}
                            </span>
                            {item.isCompleted && (
                              <span className="badge badge--tertiary">
                                {t('deadline_completed_badge')}
                              </span>
                            )}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn--text"
                onClick={() => setCleanupDialogOpen(false)}
              >
                {t('btn_close')}
              </button>
              {cleanupCandidates.length > 0 && (
                <button
                  type="button"
                  className="btn btn--danger"
                  disabled={cleanupSelectedIds.size === 0}
                  onClick={() => setCleanupConfirmOpen(true)}
                >
                  {t('btn_delete_selected_count', cleanupSelectedIds.size)}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {cleanupConfirmOpen && (
        <ConfirmDialog
          title={t('dialog_syllabus_cleanup_confirm_title')}
          message={t('dialog_syllabus_cleanup_confirm_message', cleanupSelectedIds.size)}
          onCancel={() => setCleanupConfirmOpen(false)}
          onConfirm={() => void handleConfirmSyllabusCleanup()}
        />
      )}
    </div>
  );
}
