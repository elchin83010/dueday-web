import { DueDayLogo, Icon } from '../components/Icons';
import { useI18n } from '../i18n/I18nContext';

const CONTACT_EMAIL = 'elchinbrave83010@gmail.com';
const APP_VERSION = '1.0.0';

interface AboutScreenProps {
  onShowMessage: (text: string) => void;
  onOpenPrivacy: () => void;
}

export function AboutScreen({ onShowMessage, onOpenPrivacy }: AboutScreenProps) {
  const { t } = useI18n();

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      onShowMessage(t('about_email_copied'));
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = CONTACT_EMAIL;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      onShowMessage(t('about_email_copied'));
    }
  };

  return (
    <div className="page-container" style={{ gap: 14 }}>
      {/* Logo & App Info */}
      <section
        className="card col"
        style={{ alignItems: 'center', textAlign: 'center', padding: 24, gap: 8 }}
      >
        <DueDayLogo size={72} />
        <h2 style={{ margin: '4px 0 0', fontSize: 24, fontWeight: 700 }}>{t('app_name')}</h2>
        <span className="text-xs text-muted">{t('about_version', APP_VERSION)}</span>
        <p className="text-sm text-muted" style={{ margin: '4px 0 0', maxWidth: 380 }}>
          {t('about_description')}
        </p>
      </section>

      {/* Developer & Contact */}
      <section className="card col" style={{ gap: 10 }}>
        <div className="row" style={{ gap: 8 }}>
          <Icon name="developer" size={20} style={{ color: 'var(--accent)' }} />
          <h3 className="settings-card-title">{t('about_made_by')}</h3>
        </div>

        <div className="col" style={{ gap: 2 }}>
          <span className="text-xs text-muted">{t('about_contact_email_label')}</span>
          <a
            href={`mailto:${CONTACT_EMAIL}?subject=DueDay`}
            className="text-sm"
            style={{ fontWeight: 600, textDecoration: 'none' }}
          >
            {CONTACT_EMAIL}
          </a>
        </div>

        <button
          type="button"
          className="btn btn--tonal btn--full"
          onClick={() => void handleCopyEmail()}
        >
          {t('about_btn_copy_email')}
        </button>
      </section>

      {/* Privacy & Offline */}
      <section className="card col" style={{ gap: 10 }}>
        <div className="row" style={{ gap: 8 }}>
          <Icon name="shield" size={20} style={{ color: 'var(--accent)' }} />
          <h3 className="settings-card-title">{t('about_privacy_title')}</h3>
        </div>
        <p className="text-sm text-muted" style={{ margin: 0 }}>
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

      {/* iPhone Safari Install Hint */}
      <section className="card row" style={{ gap: 12 }}>
        <div className="ios-banner-icon">
          <Icon name="ios_share" size={20} />
        </div>
        <div className="flex-1 col" style={{ gap: 2 }}>
          <strong style={{ fontSize: 14 }}>{t('settings_ios_hint_title')}</strong>
          <span className="text-xs text-muted">{t('settings_ios_hint_desc')}</span>
        </div>
      </section>
    </div>
  );
}
