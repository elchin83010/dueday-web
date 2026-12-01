import type { AppLanguage, AppTheme, ThemeMode } from '../types/models';

const KEY_LANGUAGE = 'dueday_language';
const KEY_THEME = 'dueday_theme';
const KEY_APP_THEME = 'dueday_app_theme';
const KEY_GEMINI_API_KEYS = 'dueday_gemini_api_keys';
const KEY_IOS_HINT_DISMISSED = 'dueday_ios_hint_dismissed';
const KEY_GEMINI_WARNING_SEEN = 'dueday_gemini_warning_seen';
const KEY_ONBOARDING_COMPLETED = 'dueday_onboarding_completed';
const KEY_MAIL_CHECK_STATUS = 'dueday_mail_check_status';

export interface MailCheckStatusState {
  lastSuccessAt: number;
  lastErrorMessage: string;
  lastErrorAt: number;
}

const SUPPORTED_LANGUAGES: AppLanguage[] = ['en', 'ru', 'tr'];
const SUPPORTED_THEMES: ThemeMode[] = ['system', 'light', 'dark'];
const SUPPORTED_APP_THEMES: AppTheme[] = ['GRAPHITE', 'FOREST', 'PAPER', 'AMOLED', 'CLASSIC'];

export function getSavedLanguage(): AppLanguage {
  try {
    const saved = localStorage.getItem(KEY_LANGUAGE) as AppLanguage | null;
    if (saved && SUPPORTED_LANGUAGES.includes(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }

  const navLang = (navigator.language || 'en').slice(0, 2).toLowerCase() as AppLanguage;
  return SUPPORTED_LANGUAGES.includes(navLang) ? navLang : 'en';
}

export function saveLanguage(lang: AppLanguage): void {
  try {
    localStorage.setItem(KEY_LANGUAGE, lang);
  } catch {
    // Ignore storage errors
  }
}

export function getSavedThemeMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(KEY_THEME) as ThemeMode | null;
    if (saved && SUPPORTED_THEMES.includes(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'system';
}

export function saveThemeMode(mode: ThemeMode): void {
  try {
    localStorage.setItem(KEY_THEME, mode);
  } catch {
    // Ignore storage errors
  }
}

export function getSavedAppTheme(): AppTheme {
  try {
    const raw = (localStorage.getItem(KEY_APP_THEME) ?? '').trim().toUpperCase() as AppTheme;
    if (SUPPORTED_APP_THEMES.includes(raw)) {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return 'GRAPHITE';
}

export function saveAppTheme(theme: AppTheme): void {
  try {
    localStorage.setItem(KEY_APP_THEME, theme);
  } catch {
    // Ignore storage errors
  }
}

// Stored ONLY in local browser storage; never hardcoded and never included in JSON export.
export function getGeminiApiKeys(): string {
  try {
    return localStorage.getItem(KEY_GEMINI_API_KEYS) ?? '';
  } catch {
    return '';
  }
}

export function saveGeminiApiKeys(rawKeys: string): void {
  try {
    const trimmed = rawKeys.trim();
    if (trimmed) {
      localStorage.setItem(KEY_GEMINI_API_KEYS, trimmed);
    } else {
      localStorage.removeItem(KEY_GEMINI_API_KEYS);
    }
  } catch {
    // Ignore storage errors
  }
}

export function isIosHintDismissed(): boolean {
  try {
    return localStorage.getItem(KEY_IOS_HINT_DISMISSED) === '1';
  } catch {
    return false;
  }
}

export function dismissIosHint(): void {
  try {
    localStorage.setItem(KEY_IOS_HINT_DISMISSED, '1');
  } catch {
    // Ignore storage errors
  }
}

export function hasSeenFirstGeminiWarning(): boolean {
  try {
    return localStorage.getItem(KEY_GEMINI_WARNING_SEEN) === '1';
  } catch {
    return false;
  }
}

export function markFirstGeminiWarningSeen(): void {
  try {
    localStorage.setItem(KEY_GEMINI_WARNING_SEEN, '1');
  } catch {
    // Ignore storage errors
  }
}

export function isOnboardingCompleted(): boolean {
  try {
    return localStorage.getItem(KEY_ONBOARDING_COMPLETED) === '1';
  } catch {
    return false;
  }
}

export function setOnboardingCompleted(completed = true): void {
  try {
    if (completed) {
      localStorage.setItem(KEY_ONBOARDING_COMPLETED, '1');
    } else {
      localStorage.removeItem(KEY_ONBOARDING_COMPLETED);
    }
  } catch {
    // Ignore storage errors
  }
}

export function shouldShowOnboardingOnLaunch(): boolean {
  if (isOnboardingCompleted()) return false;
  if (getGeminiApiKeys().trim().length > 0) return false;
  return true;
}

export function getMailCheckStatus(): MailCheckStatusState {
  try {
    const raw = localStorage.getItem(KEY_MAIL_CHECK_STATUS);
    if (!raw) return { lastSuccessAt: 0, lastErrorMessage: '', lastErrorAt: 0 };
    const parsed = JSON.parse(raw) as Partial<MailCheckStatusState>;
    return {
      lastSuccessAt: typeof parsed.lastSuccessAt === 'number' ? parsed.lastSuccessAt : 0,
      lastErrorMessage: typeof parsed.lastErrorMessage === 'string' ? parsed.lastErrorMessage : '',
      lastErrorAt: typeof parsed.lastErrorAt === 'number' ? parsed.lastErrorAt : 0,
    };
  } catch {
    return { lastSuccessAt: 0, lastErrorMessage: '', lastErrorAt: 0 };
  }
}

export function recordMailCheckSuccess(now = Date.now()): MailCheckStatusState {
  const next: MailCheckStatusState = {
    lastSuccessAt: now,
    lastErrorMessage: '',
    lastErrorAt: 0,
  };
  try {
    localStorage.setItem(KEY_MAIL_CHECK_STATUS, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function recordMailCheckError(message: string, now = Date.now()): MailCheckStatusState {
  const prev = getMailCheckStatus();
  const next: MailCheckStatusState = {
    lastSuccessAt: prev.lastSuccessAt,
    lastErrorMessage: message.trim().slice(0, 220),
    lastErrorAt: now,
  };
  try {
    localStorage.setItem(KEY_MAIL_CHECK_STATUS, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}
