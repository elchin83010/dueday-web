import { useI18n } from '../i18n/I18nContext';
import type { TranslationKey } from '../i18n/translations';
import { useTheme } from '../theme/ThemeContext';
import { APP_THEMES, getThemeTokens } from '../theme/themeSpecs';
import type { AppTheme, ThemeMode } from '../types/models';
import { Icon } from './Icons';

function appThemeLabelKey(theme: AppTheme): TranslationKey {
  switch (theme) {
    case 'GRAPHITE':
      return 'theme_name_graphite';
    case 'FOREST':
      return 'theme_name_forest';
    case 'PAPER':
      return 'theme_name_paper';
    case 'AMOLED':
      return 'theme_name_amoled';
    case 'CLASSIC':
      return 'theme_name_classic';
  }
}

export function ThemePicker() {
  const { t } = useI18n();
  const { appTheme, mode, resolvedTheme, setAppTheme, setMode } = useTheme();
  const previewDark = resolvedTheme === 'dark';

  const modeOptions: Array<{ value: ThemeMode; label: string }> = [
    { value: 'system', label: t('theme_mode_system') },
    { value: 'light', label: t('theme_mode_light') },
    { value: 'dark', label: t('theme_mode_dark') },
  ];

  return (
    <section className="card col" style={{ gap: 12, padding: 16 }}>
      <div className="col" style={{ gap: 4 }}>
        <h2 className="settings-card-title">{t('settings_theme_title')}</h2>
        <p className="text-xs text-muted" style={{ margin: 0 }}>
          {t('settings_theme_desc')}
        </p>
      </div>

      <div className="col" style={{ gap: 6 }}>
        <span className="field-label">{t('settings_theme_mode_label')}</span>
        <div className="chip-scroll">
          {modeOptions.map((opt) => {
            const selected = mode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                className={`chip chip--m3 ${selected ? 'selected' : ''}`}
                onClick={() => setMode(opt.value)}
              >
                {selected && <Icon name="check" size={16} />}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="col" style={{ gap: 8 }}>
        <span className="field-label">{t('settings_theme_palette_label')}</span>
        <div className="theme-preview-row" role="radiogroup" aria-label={t('settings_theme_palette_label')}>
          {APP_THEMES.map((themeOption) => {
            const tokens = getThemeTokens(themeOption, previewDark);
            const isSelected = appTheme === themeOption;
            return (
              <button
                key={themeOption}
                type="button"
                role="radio"
                aria-checked={isSelected}
                className={`theme-preview-card ${isSelected ? 'selected' : ''}`}
                style={{
                  background: tokens.background,
                  borderColor: isSelected ? 'var(--accent)' : tokens.outline,
                  borderWidth: isSelected ? 2 : 1,
                }}
                onClick={() => setAppTheme(themeOption)}
              >
                {/* Mini top bar */}
                <div
                  className="theme-preview-topbar"
                  style={{ background: tokens.surfaceContainer }}
                >
                  <span
                    style={{
                      width: 34,
                      height: 5,
                      borderRadius: 3,
                      background: tokens.onSurface,
                      opacity: 0.75,
                    }}
                  />
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: 999,
                      background: tokens.primary,
                    }}
                  />
                </div>

                {/* Mini task card */}
                <div
                  className="theme-preview-task"
                  style={{
                    background: tokens.surface,
                    border: `1px solid ${tokens.outlineVariant}`,
                  }}
                >
                  <span
                    style={{
                      width: 3,
                      height: 22,
                      borderRadius: 2,
                      background: tokens.primary,
                      flexShrink: 0,
                    }}
                  />
                  <div className="col" style={{ gap: 4, flex: 1 }}>
                    <span
                      style={{
                        width: '85%',
                        height: 5,
                        borderRadius: 3,
                        background: tokens.onSurface,
                      }}
                    />
                    <span
                      style={{
                        width: '55%',
                        height: 4,
                        borderRadius: 3,
                        background: tokens.onSurfaceVariant,
                        opacity: 0.65,
                      }}
                    />
                    <span
                      style={{
                        width: 22,
                        height: 6,
                        borderRadius: 3,
                        background: tokens.primary,
                      }}
                    />
                  </div>
                </div>

                {/* Theme name + check badge */}
                <div className="row-between" style={{ gap: 4, width: '100%' }}>
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: isSelected ? 700 : 550,
                      color: tokens.onBackground,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {t(appThemeLabelKey(themeOption))}
                  </span>
                  {isSelected && (
                    <span
                      className="theme-preview-check"
                      style={{
                        background: tokens.primary,
                        color: tokens.onPrimary,
                      }}
                    >
                      <Icon name="check" size={11} />
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
