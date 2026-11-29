import { useState } from 'react';
import { DueDayLogo, Icon, type IconName } from '../components/Icons';
import { useI18n } from '../i18n/I18nContext';
import type { AppLanguage } from '../types/models';
import {
  testGeminiApiKeys,
  type GeminiConnectionCheckResult,
} from '../utils/geminiClient';
import {
  GmailError,
  hasValidGmailMemoryToken,
  requestGmailAccessToken,
} from '../utils/gmailClient';
import {
  getGeminiApiKeys,
  saveGeminiApiKeys,
  setOnboardingCompleted,
} from '../utils/settingsStorage';

const GEMINI_STUDIO_URL = 'https://aistudio.google.com/apikey';
const OUTLOOK_WEB_URL = 'https://outlook.office.com/mail/options/mail/forwarding';
const TOTAL_STEPS = 5;

interface OnboardingScreenProps {
  onClose: (savedChanges: boolean) => void;
}

export function OnboardingScreen({ onClose }: OnboardingScreenProps) {
  const { language, setLanguage, t } = useI18n();
  const [step, setStep] = useState(0); // 0..4
  const initialKeys = getGeminiApiKeys();
  const [geminiKeys, setGeminiKeys] = useState(initialKeys);
  const [keysVisible, setKeysVisible] = useState(false);

  const languageOptions: Array<{ code: AppLanguage; label: string }> = [
    { code: 'en', label: t('lang_en') },
    { code: 'ru', label: t('lang_ru') },
    { code: 'tr', label: t('lang_tr') },
  ];

  const [gmailConnected, setGmailConnected] = useState(() => hasValidGmailMemoryToken());
  const [gmailConnecting, setGmailConnecting] = useState(false);
  const [gmailError, setGmailError] = useState<string | null>(null);

  const [isTesting, setIsTesting] = useState(false);
  const [geminiCheck, setGeminiCheck] = useState<GeminiConnectionCheckResult | null>(null);
  const [hasTested, setHasTested] = useState(false);

  const finishSkip = () => {
    setOnboardingCompleted(true);
    onClose(false);
  };

  const finishSave = () => {
    const trimmed = geminiKeys.trim();
    const changed = trimmed !== initialKeys.trim();
    if (changed) {
      saveGeminiApiKeys(trimmed);
    }
    setOnboardingCompleted(true);
    onClose(changed);
  };

  const handleConnectGmail = async () => {
    if (gmailConnecting) return;
    setGmailConnecting(true);
    setGmailError(null);
    try {
      await requestGmailAccessToken(false);
      setGmailConnected(true);
    } catch (err) {
      if (err instanceof GmailError) {
        if (err.code === 'GIS_LOAD_FAILED') {
          setGmailError(t('gmail_error_gis_load'));
        } else if (err.code === 'AUTH_CANCELLED') {
          setGmailError(t('gmail_error_auth_cancelled'));
        } else {
          setGmailError(t('gmail_error_auth_failed', err.detail ?? err.message));
        }
      } else {
        setGmailError(err instanceof Error ? err.message : t('gmail_error_network'));
      }
    } finally {
      setGmailConnecting(false);
    }
  };

  const handleTestConnection = async () => {
    if (isTesting) return;
    setIsTesting(true);
    setHasTested(false);
    try {
      const res = await testGeminiApiKeys(geminiKeys);
      setGeminiCheck(res);
      setGmailConnected(hasValidGmailMemoryToken());
      setHasTested(true);
    } finally {
      setIsTesting(false);
    }
  };

  const formatGeminiCheckMessage = (res: GeminiConnectionCheckResult): string => {
    switch (res.reason) {
      case 'SKIPPED':
        return t('onboarding_check_gemini_skipped');
      case 'OK_SINGLE':
        return t('onboarding_check_gemini_ok_single');
      case 'OK_MULTI':
        return t('onboarding_check_gemini_ok_multi', res.validCount, res.totalCount);
      case 'PARTIAL':
        return t('onboarding_check_gemini_partial', res.validCount, res.totalCount);
      case 'INVALID':
        return t('onboarding_check_gemini_invalid');
      case 'QUOTA':
        return t('onboarding_check_gemini_quota');
      case 'NO_NETWORK':
        return t('onboarding_check_gemini_no_network');
      default:
        return t('onboarding_check_gemini_error');
    }
  };

  const hasChangesOrKey =
    geminiKeys.trim().length > 0 || geminiKeys.trim() !== initialKeys.trim();

  return (
    <div className="onboarding-shell">
      {/* Header: Step counter + Skip */}
      <div className="onboarding-header">
        <div className="row-between" style={{ width: '100%' }}>
          <span className="text-xs text-muted" style={{ fontWeight: 600 }}>
            {t('onboarding_step_counter', step + 1, TOTAL_STEPS)}
          </span>
          <button type="button" className="btn btn--text btn--sm" onClick={finishSkip}>
            {t('btn_skip')}
          </button>
        </div>

        <div className="onboarding-progress" aria-hidden="true">
          {Array.from({ length: TOTAL_STEPS }).map((_, idx) => (
            <span
              key={idx}
              className={`onboarding-progress-bar ${idx <= step ? 'active' : ''}`}
            />
          ))}
        </div>
      </div>

      {/* Body */}
      <div className="onboarding-body">
        {step === 0 && (
          <div className="col" style={{ gap: 14 }}>
            <div className="row-between" style={{ gap: 8 }}>
              <span className="text-xs text-muted" style={{ fontWeight: 600 }}>
                {t('onboarding_language_label')}
              </span>
              <div className="chip-row">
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
            </div>

            <div className="col" style={{ alignItems: 'center', textAlign: 'center', gap: 8, paddingTop: 4 }}>
              <DueDayLogo size={64} />
              <h1 className="onboarding-title">{t('onboarding_step1_title')}</h1>
              <p className="text-sm text-muted" style={{ margin: 0, maxWidth: 440 }}>
                {t('onboarding_step1_subtitle')}
              </p>
            </div>

            <div className="col" style={{ gap: 8 }}>
              <FeatureCard
                icon="book_ribbon"
                title={t('onboarding_feat_study_title')}
                desc={t('onboarding_feat_study_desc')}
              />
              <FeatureCard
                icon="calendar"
                title={t('onboarding_feat_plans_title')}
                desc={t('onboarding_feat_plans_desc')}
              />
              <FeatureCard
                icon="debts"
                title={t('onboarding_feat_debts_title')}
                desc={t('onboarding_feat_debts_desc')}
              />
              <FeatureCard
                icon="mail"
                title={t('onboarding_feat_ai_title')}
                desc={t('onboarding_feat_ai_desc')}
              />
            </div>

            <div className="card col" style={{ gap: 6, background: 'var(--surface-variant)' }}>
              <div className="row" style={{ gap: 8 }}>
                <Icon name="shield" size={18} style={{ color: 'var(--accent)' }} />
                <strong style={{ fontSize: 14 }}>{t('onboarding_offline_privacy_title')}</strong>
              </div>
              <p className="text-xs text-muted" style={{ margin: 0, whiteSpace: 'pre-line' }}>
                {t('onboarding_offline_privacy_body')}
              </p>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="col" style={{ gap: 14 }}>
            <div className="col" style={{ gap: 6 }}>
              <h1 className="onboarding-title">{t('onboarding_step2_title')}</h1>
              <p className="text-sm text-muted" style={{ margin: 0 }}>
                {t('onboarding_step2_subtitle')}
              </p>
            </div>

            <div className="card col" style={{ gap: 12 }}>
              <p className="text-sm" style={{ margin: 0, whiteSpace: 'pre-line', lineHeight: 1.6 }}>
                {t('onboarding_step2_steps')}
              </p>
              <a
                href={GEMINI_STUDIO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn--tonal btn--full"
                style={{ textDecoration: 'none' }}
              >
                <Icon name="link" size={18} />
                <span>{t('btn_open_gemini_studio')}</span>
              </a>
            </div>

            <p className="text-xs text-muted" style={{ margin: 0 }}>
              {t('onboarding_step2_note')}
            </p>
          </div>
        )}

        {step === 2 && (
          <div className="col" style={{ gap: 14 }}>
            <div className="col" style={{ gap: 6 }}>
              <h1 className="onboarding-title">{t('onboarding_step3_title')}</h1>
              <p className="text-sm text-muted" style={{ margin: 0 }}>
                {t('onboarding_step3_subtitle')}
              </p>
            </div>

            <div className="card col" style={{ gap: 6, background: 'var(--amber-bg)', borderColor: 'transparent' }}>
              <strong style={{ fontSize: 14, color: 'var(--amber)' }}>
                {t('onboarding_step3_test_title')}
              </strong>
              <p className="text-xs" style={{ margin: 0, color: 'var(--on-surface)' }}>
                {t('onboarding_step3_test_body')}
              </p>
            </div>

            <div className="card col" style={{ gap: 12 }}>
              <p className="text-sm" style={{ margin: 0, whiteSpace: 'pre-line', lineHeight: 1.6 }}>
                {t('onboarding_step3_steps')}
              </p>

              {gmailConnected ? (
                <div className="status-banner status-banner--success">
                  {t('onboarding_gmail_connected')}
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn--tonal btn--full"
                  disabled={gmailConnecting}
                  onClick={() => void handleConnectGmail()}
                >
                  {gmailConnecting ? (
                    <>
                      <span className="spinner" />
                      <span>{t('gmail_status_authorizing')}</span>
                    </>
                  ) : (
                    <>
                      <Icon name="mail" size={18} />
                      <span>{t('btn_test_gmail_signin')}</span>
                    </>
                  )}
                </button>
              )}

              {gmailError && (
                <div className="status-banner status-banner--error">{gmailError}</div>
              )}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="col" style={{ gap: 14 }}>
            <div className="col" style={{ gap: 6 }}>
              <h1 className="onboarding-title">{t('onboarding_outlook_title')}</h1>
              <p className="text-sm text-muted" style={{ margin: 0 }}>
                {t('onboarding_outlook_subtitle')}
              </p>
            </div>

            <div className="card col" style={{ gap: 6, background: 'var(--amber-bg)', borderColor: 'transparent' }}>
              <strong style={{ fontSize: 14, color: 'var(--amber)' }}>
                {t('onboarding_outlook_policy_title')}
              </strong>
              <p className="text-xs" style={{ margin: 0, color: 'var(--on-surface)' }}>
                {t('onboarding_outlook_policy_body')}
              </p>
            </div>

            <div className="card col" style={{ gap: 12 }}>
              <p className="text-sm" style={{ margin: 0, whiteSpace: 'pre-line', lineHeight: 1.6 }}>
                {t('onboarding_outlook_steps')}
              </p>
              <a
                href={OUTLOOK_WEB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn--tonal btn--full"
                style={{ textDecoration: 'none' }}
              >
                <Icon name="link" size={18} />
                <span>{t('btn_open_outlook_settings')}</span>
              </a>
            </div>

            <p className="text-xs text-muted" style={{ margin: 0 }}>
              {t('onboarding_outlook_optional_note')}
            </p>
          </div>
        )}

        {step === 4 && (
          <div className="col" style={{ gap: 14 }}>
            <div className="col" style={{ gap: 6 }}>
              <h1 className="onboarding-title">{t('onboarding_step5_title')}</h1>
              <p className="text-sm text-muted" style={{ margin: 0 }}>
                {t('onboarding_step4_subtitle')}
              </p>
            </div>

            <div className="card col" style={{ gap: 10 }}>
              <div className="field">
                <div className="row-between">
                  <label htmlFor="onboarding-gemini-key" className="field-label">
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
                    id="onboarding-gemini-key"
                    className="textarea"
                    value={geminiKeys}
                    onChange={(e) => {
                      setGeminiKeys(e.target.value);
                      setHasTested(false);
                    }}
                    placeholder={t('placeholder_gemini_keys')}
                    rows={3}
                    autoComplete="off"
                    spellCheck={false}
                  />
                ) : (
                  <input
                    id="onboarding-gemini-key"
                    type="password"
                    className="input"
                    value={geminiKeys}
                    onChange={(e) => {
                      setGeminiKeys(e.target.value);
                      setHasTested(false);
                    }}
                    placeholder={t('placeholder_gemini_keys')}
                    autoComplete="off"
                  />
                )}
              </div>

              <p className="text-xs text-muted" style={{ margin: 0 }}>
                {t('onboarding_step4_privacy_note')}
              </p>

              <button
                type="button"
                className="btn btn--tonal btn--full"
                disabled={isTesting}
                onClick={() => void handleTestConnection()}
              >
                {isTesting ? (
                  <>
                    <span className="spinner" />
                    <span>{t('btn_testing_connection')}</span>
                  </>
                ) : (
                  <span>{t('btn_test_connection')}</span>
                )}
              </button>
            </div>

            {hasTested && geminiCheck && (
              <div className="card col" style={{ gap: 8 }}>
                <strong style={{ fontSize: 14 }}>{t('onboarding_check_result_title')}</strong>
                {geminiCheck.overall === 'SKIPPED' && !gmailConnected ? (
                  <p className="text-xs text-muted" style={{ margin: 0 }}>
                    {t('onboarding_check_none_entered')}
                  </p>
                ) : (
                  <>
                    <div
                      className={`status-banner ${
                        geminiCheck.overall === 'CONNECTED'
                          ? 'status-banner--success'
                          : geminiCheck.overall === 'PARTIAL'
                            ? 'status-banner--amber'
                            : geminiCheck.overall === 'FAILED'
                              ? 'status-banner--error'
                              : ''
                      }`}
                    >
                      {formatGeminiCheckMessage(geminiCheck)}
                    </div>
                    <div
                      className={`status-banner ${
                        gmailConnected ? 'status-banner--success' : ''
                      }`}
                    >
                      {t(
                        gmailConnected
                          ? 'onboarding_check_gmail_connected'
                          : 'onboarding_check_gmail_not_connected'
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer navigation */}
      <div className="onboarding-footer">
        {step > 0 ? (
          <button
            type="button"
            className="btn btn--outlined"
            style={{ flex: 1 }}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            {t('btn_back_step')}
          </button>
        ) : (
          <button type="button" className="btn btn--text" style={{ flex: 1 }} onClick={finishSkip}>
            {t('btn_skip')}
          </button>
        )}

        {step < TOTAL_STEPS - 1 ? (
          <button
            type="button"
            className="btn btn--primary"
            style={{ flex: 1.4 }}
            onClick={() => setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1))}
          >
            {t('btn_next_step')}
          </button>
        ) : (
          <button
            type="button"
            className="btn btn--primary"
            style={{ flex: 1.4 }}
            onClick={finishSave}
          >
            {t(hasChangesOrKey ? 'btn_save_and_start' : 'btn_finish_onboarding')}
          </button>
        )}
      </div>
    </div>
  );
}

function FeatureCard({
  icon,
  title,
  desc,
}: {
  icon: IconName;
  title: string;
  desc: string;
}) {
  return (
    <div className="card row" style={{ gap: 12, padding: 12, alignItems: 'flex-start' }}>
      <div className="onboarding-feature-icon">
        <Icon name={icon} size={20} />
      </div>
      <div className="col flex-1" style={{ gap: 2 }}>
        <strong style={{ fontSize: 14 }}>{title}</strong>
        <span className="text-xs text-muted">{desc}</span>
      </div>
    </div>
  );
}
