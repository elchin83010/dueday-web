import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/I18nContext';
import { dismissIosHint, isIosHintDismissed } from '../utils/settingsStorage';
import { Icon } from './Icons';

function detectIosSafariNotStandalone(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isIos) return false;

  const isStandalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches === true;

  return !isStandalone;
}

export function IosInstallBanner() {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!isIosHintDismissed() && detectIosSafariNotStandalone()) {
      setVisible(true);
    }
  }, []);

  if (!visible) return null;

  return (
    <div className="ios-banner" role="region" aria-label={t('ios_install_title')}>
      <div className="ios-banner-icon">
        <Icon name="ios_share" size={20} />
      </div>
      <div className="flex-1 col" style={{ gap: 2 }}>
        <strong style={{ fontSize: 13.5 }}>{t('ios_install_title')}</strong>
        <span className="text-xs text-muted">{t('ios_install_hint')}</span>
      </div>
      <button
        type="button"
        className="icon-btn icon-btn--sm"
        aria-label={t('btn_close')}
        onClick={() => {
          dismissIosHint();
          setVisible(false);
        }}
      >
        <Icon name="close" size={18} />
      </button>
    </div>
  );
}
