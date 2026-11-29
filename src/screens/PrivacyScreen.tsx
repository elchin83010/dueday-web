import { Icon } from '../components/Icons';
import { useI18n } from '../i18n/I18nContext';

interface PrivacyScreenProps {
  onOpenSettings: () => void;
}

export function PrivacyScreen({ onOpenSettings }: PrivacyScreenProps) {
  const { t } = useI18n();

  return (
    <div className="page-container" style={{ gap: 14 }}>
      <section className="card col" style={{ gap: 8 }}>
        <div className="row" style={{ gap: 8 }}>
          <Icon name="shield" size={22} style={{ color: 'var(--accent)' }} />
          <h2 className="settings-card-title">{t('screen_privacy')}</h2>
        </div>
        <p className="text-sm text-muted" style={{ margin: 0 }}>
          {t('privacy_intro')}
        </p>
      </section>

      <section className="card col" style={{ gap: 8 }}>
        <h3 className="settings-card-title">{t('privacy_storage_title')}</h3>
        <p className="text-sm text-muted" style={{ margin: 0, whiteSpace: 'pre-line' }}>
          {t('privacy_storage_body')}
        </p>
        <button
          type="button"
          className="btn btn--tonal btn--full"
          style={{ marginTop: 4 }}
          onClick={onOpenSettings}
        >
          {t('btn_go_to_backup')}
        </button>
      </section>

      <section className="card col" style={{ gap: 8 }}>
        <h3 className="settings-card-title">{t('privacy_gemini_title')}</h3>
        <p className="text-sm text-muted" style={{ margin: 0, whiteSpace: 'pre-line' }}>
          {t('privacy_gemini_body')}
        </p>
      </section>

      <section className="card col" style={{ gap: 8 }}>
        <h3 className="settings-card-title">{t('privacy_gmail_title')}</h3>
        <p className="text-sm text-muted" style={{ margin: 0, whiteSpace: 'pre-line' }}>
          {t('privacy_gmail_body')}
        </p>
        <div className="status-banner status-banner--amber" style={{ fontWeight: 550 }}>
          {t('gmail_test_access_hint')}
        </div>
      </section>

      <section className="card col" style={{ gap: 8 }}>
        <h3 className="settings-card-title">{t('privacy_browser_limits_title')}</h3>
        <p className="text-sm text-muted" style={{ margin: 0, whiteSpace: 'pre-line' }}>
          {t('privacy_browser_limits_body')}
        </p>
      </section>

      <section className="card col" style={{ gap: 8 }}>
        <h3 className="settings-card-title">{t('privacy_github_title')}</h3>
        <p className="text-sm text-muted" style={{ margin: 0 }}>
          {t('privacy_github_body')}
        </p>
      </section>

      <section className="card col" style={{ gap: 8 }}>
        <h3 className="settings-card-title">{t('privacy_network_title')}</h3>
        <p className="text-sm text-muted" style={{ margin: 0 }}>
          {t('privacy_network_body')}
        </p>
      </section>
    </div>
  );
}
