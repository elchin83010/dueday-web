import type { AppLanguage, ThemeMode } from '../types/models';

const KEY_LANGUAGE = 'dueday_language';
const KEY_THEME = 'dueday_theme';
const KEY_GEMINI_API_KEYS = 'dueday_gemini_api_keys';
const KEY_IOS_HINT_DISMISSED = 'dueday_ios_hint_dismissed';
const KEY_GEMINI_WARNING_SEEN = 'dueday_gemini_warning_seen';

const SUPPORTED_LANGUAGES: AppLanguage[] = ['en', 'ru', 'tr'];
const SUPPORTED_THEMES: ThemeMode[] = ['system', 'light', 'dark'];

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
