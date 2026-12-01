import type { AppTheme } from '../types/models';

export interface ThemeColorTokens {
  primary: string;
  primaryHover: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  background: string;
  onBackground: string;
  surface: string;
  onSurface: string;
  surfaceVariant: string;
  surfaceContainer: string;
  surfaceContainerLow: string;
  surfaceContainerHigh: string;
  onSurfaceVariant: string;
  inverseSurface: string;
  inverseOnSurface: string;
  inversePrimary: string;
  outline: string;
  outlineVariant: string;
  error: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;
  priorityHigh: string;
  priorityMedium: string;
  urgentBorder: string;
  urgentContainer: string;
  warning: string;
  warningContainer: string;
  success: string;
  successContainer: string;
  brandBadge: string;
  previewAccent: string;
}

export interface AppThemeSpec {
  theme: AppTheme;
  light: ThemeColorTokens;
  dark: ThemeColorTokens;
  previewAccent: string;
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function toHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function lerpHex(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = parseHex(hexA);
  const [r2, g2, b2] = parseHex(hexB);
  return toHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

function hexAlpha(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

interface SchemeInput {
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  background: string;
  onBackground: string;
  surface: string;
  onSurface: string;
  surfaceVariant: string;
  surfaceContainer: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  error: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;
  brandBadge: string;
  previewAccent: string;
  priorityMediumOverride?: string;
}

function buildTokens(input: SchemeInput, darkTheme: boolean): ThemeColorTokens {
  const warning = darkTheme ? '#FCD34D' : '#92400E';
  const warmAccent = lerpHex(darkTheme ? '#FBBF24' : '#D97706', input.primary, 0.25);
  const urgentTint = lerpHex(darkTheme ? '#F59E0B' : '#D97706', input.primary, 0.35);
  const high = warmAccent;
  const success = darkTheme ? '#4ADE80' : '#166534';
  const medium = input.priorityMediumOverride ?? input.primary;
  const primaryHover = darkTheme
    ? lerpHex(input.primary, '#FFFFFF', 0.1)
    : lerpHex(input.primary, '#000000', 0.12);
  const tertiaryContainer = darkTheme
    ? lerpHex(input.surface, '#A855F7', 0.24)
    : lerpHex(input.surface, '#7C3AED', 0.13);
  const onTertiaryContainer = darkTheme ? '#F3E8FF' : '#3B0764';
  const inverseSurface = darkTheme ? '#EAEAF0' : '#1E2028';
  const inverseOnSurface = darkTheme ? '#18181B' : '#F4F4F5';
  const inversePrimary = darkTheme
    ? lerpHex(input.primary, '#000000', 0.22)
    : lerpHex(input.primary, '#FFFFFF', 0.45);

  return {
    primary: input.primary,
    primaryHover,
    onPrimary: input.onPrimary,
    primaryContainer: input.primaryContainer,
    onPrimaryContainer: input.onPrimaryContainer,
    secondaryContainer: input.secondaryContainer,
    onSecondaryContainer: input.onSecondaryContainer,
    tertiaryContainer,
    onTertiaryContainer,
    background: input.background,
    onBackground: input.onBackground,
    surface: input.surface,
    onSurface: input.onSurface,
    surfaceVariant: input.surfaceVariant,
    surfaceContainer: input.surfaceContainer,
    surfaceContainerLow: input.background,
    surfaceContainerHigh: input.surfaceVariant,
    onSurfaceVariant: input.onSurfaceVariant,
    inverseSurface,
    inverseOnSurface,
    inversePrimary,
    outline: input.outline,
    outlineVariant: input.outlineVariant,
    error: input.error,
    onError: input.onError,
    errorContainer: input.errorContainer,
    onErrorContainer: input.onErrorContainer,
    priorityHigh: high,
    priorityMedium: medium,
    urgentBorder: hexAlpha(urgentTint, darkTheme ? 0.52 : 0.45),
    urgentContainer: lerpHex(input.surface, urgentTint, darkTheme ? 0.13 : 0.08),
    warning,
    warningContainer: lerpHex(input.surface, warning, darkTheme ? 0.18 : 0.1),
    success,
    successContainer: lerpHex(input.surface, success, darkTheme ? 0.18 : 0.1),
    brandBadge: input.brandBadge,
    previewAccent: input.previewAccent,
  };
}

export const APP_THEMES: readonly AppTheme[] = [
  'GRAPHITE',
  'FOREST',
  'PAPER',
  'AMOLED',
  'CLASSIC',
] as const;

export const THEME_SPECS: Record<AppTheme, AppThemeSpec> = {
  GRAPHITE: {
    theme: 'GRAPHITE',
    previewAccent: '#E8A23A',
    light: buildTokens(
      {
        primary: '#9E5F06',
        onPrimary: '#FFFFFF',
        primaryContainer: '#FDE8C4',
        onPrimaryContainer: '#362000',
        secondaryContainer: '#E4E4E7',
        onSecondaryContainer: '#27272A',
        background: '#F4F4F5',
        onBackground: '#18181B',
        surface: '#FFFFFF',
        onSurface: '#18181B',
        surfaceVariant: '#E4E4E7',
        surfaceContainer: '#FAFAFA',
        onSurfaceVariant: '#52525B',
        outline: '#D4D4D8',
        outlineVariant: '#E4E4E7',
        error: '#DC2626',
        onError: '#FFFFFF',
        errorContainer: '#FEE2E2',
        onErrorContainer: '#7F1D1D',
        brandBadge: '#27272A',
        previewAccent: '#E8A23A',
      },
      false
    ),
    dark: buildTokens(
      {
        primary: '#E8A23A',
        onPrimary: '#18140C',
        primaryContainer: '#3B2A10',
        onPrimaryContainer: '#FCE1B2',
        secondaryContainer: '#27272D',
        onSecondaryContainer: '#E4E4E7',
        background: '#121214',
        onBackground: '#F4F4F5',
        surface: '#1B1B1F',
        onSurface: '#F4F4F5',
        surfaceVariant: '#25252B',
        surfaceContainer: '#19191D',
        onSurfaceVariant: '#A1A1AA',
        outline: '#34343B',
        outlineVariant: '#2A2A30',
        error: '#F87171',
        onError: '#450A0A',
        errorContainer: '#450A0A',
        onErrorContainer: '#FECACA',
        brandBadge: '#27272A',
        previewAccent: '#E8A23A',
      },
      true
    ),
  },
  FOREST: {
    theme: 'FOREST',
    previewAccent: '#5E8C61',
    light: buildTokens(
      {
        primary: '#3F6A43',
        onPrimary: '#FFFFFF',
        primaryContainer: '#D4E7D5',
        onPrimaryContainer: '#122D16',
        secondaryContainer: '#E4EAD9',
        onSecondaryContainer: '#1F3323',
        background: '#F6F2E6',
        onBackground: '#16281D',
        surface: '#FCF9F0',
        onSurface: '#16281D',
        surfaceVariant: '#E8E3D3',
        surfaceContainer: '#EFEAD9',
        onSurfaceVariant: '#435749',
        outline: '#C8C2AE',
        outlineVariant: '#DED8C5',
        error: '#DC2626',
        onError: '#FFFFFF',
        errorContainer: '#FEE2E2',
        onErrorContainer: '#7F1D1D',
        brandBadge: '#1E3A2A',
        previewAccent: '#5E8C61',
      },
      false
    ),
    dark: buildTokens(
      {
        primary: '#79AD7C',
        onPrimary: '#0C2010',
        primaryContainer: '#28492D',
        onPrimaryContainer: '#D5ECD7',
        secondaryContainer: '#1E3024',
        onSecondaryContainer: '#DCE4D9',
        background: '#0E1A13',
        onBackground: '#F3EFE2',
        surface: '#15241B',
        onSurface: '#F3EFE2',
        surfaceVariant: '#1F3327',
        surfaceContainer: '#142119',
        onSurfaceVariant: '#B4C2B2',
        outline: '#2E4637',
        outlineVariant: '#24382B',
        error: '#F87171',
        onError: '#450A0A',
        errorContainer: '#450A0A',
        onErrorContainer: '#FECACA',
        brandBadge: '#264D3B',
        previewAccent: '#5E8C61',
      },
      true
    ),
  },
  PAPER: {
    theme: 'PAPER',
    previewAccent: '#B85C38',
    light: buildTokens(
      {
        primary: '#A64E2C',
        onPrimary: '#FFFFFF',
        primaryContainer: '#F5D8CA',
        onPrimaryContainer: '#3E1708',
        secondaryContainer: '#EAE0D0',
        onSecondaryContainer: '#3B2E24',
        background: '#F4ECE0',
        onBackground: '#231D18',
        surface: '#FBF7EE',
        onSurface: '#231D18',
        surfaceVariant: '#EAE0CE',
        surfaceContainer: '#EFE7D8',
        onSurfaceVariant: '#5D5045',
        outline: '#D0C2AE',
        outlineVariant: '#E2D6C3',
        error: '#DC2626',
        onError: '#FFFFFF',
        errorContainer: '#FEE2E2',
        onErrorContainer: '#7F1D1D',
        brandBadge: '#8F4224',
        previewAccent: '#B85C38',
      },
      false
    ),
    dark: buildTokens(
      {
        primary: '#E0825C',
        onPrimary: '#241007',
        primaryContainer: '#562816',
        onPrimaryContainer: '#FADCD0',
        secondaryContainer: '#2B241E',
        onSecondaryContainer: '#E5D9CA',
        background: '#191512',
        onBackground: '#F2E9DC',
        surface: '#221D18',
        onSurface: '#F2E9DC',
        surfaceVariant: '#2E2721',
        surfaceContainer: '#1E1915',
        onSurfaceVariant: '#BFB2A2',
        outline: '#433930',
        outlineVariant: '#352D25',
        error: '#F87171',
        onError: '#450A0A',
        errorContainer: '#450A0A',
        onErrorContainer: '#FECACA',
        brandBadge: '#7C381E',
        previewAccent: '#B85C38',
      },
      true
    ),
  },
  AMOLED: {
    theme: 'AMOLED',
    previewAccent: '#4FD1A5',
    light: buildTokens(
      {
        primary: '#0F7E5C',
        onPrimary: '#FFFFFF',
        primaryContainer: '#C9F5E5',
        onPrimaryContainer: '#042B1E',
        secondaryContainer: '#E7F3EE',
        onSecondaryContainer: '#163026',
        background: '#FFFFFF',
        onBackground: '#0A0F0D',
        surface: '#FFFFFF',
        onSurface: '#0A0F0D',
        surfaceVariant: '#EEF2F1',
        surfaceContainer: '#F4F7F6',
        onSurfaceVariant: '#45544E',
        outline: '#D0DBD6',
        outlineVariant: '#E3EBE7',
        error: '#DC2626',
        onError: '#FFFFFF',
        errorContainer: '#FEE2E2',
        onErrorContainer: '#7F1D1D',
        brandBadge: '#0B3B2D',
        previewAccent: '#4FD1A5',
      },
      false
    ),
    dark: buildTokens(
      {
        primary: '#4FD1A5',
        onPrimary: '#002117',
        primaryContainer: '#0D3B2C',
        onPrimaryContainer: '#B8F5DF',
        secondaryContainer: '#111715',
        onSecondaryContainer: '#D7E3DE',
        background: '#000000',
        onBackground: '#F5FAF7',
        surface: '#080A09',
        onSurface: '#F5FAF7',
        surfaceVariant: '#141917',
        surfaceContainer: '#000000',
        onSurfaceVariant: '#9BB0A7',
        outline: '#2C3531',
        outlineVariant: '#1E2522',
        error: '#F87171',
        onError: '#450A0A',
        errorContainer: '#450A0A',
        onErrorContainer: '#FECACA',
        brandBadge: '#0D3B2C',
        previewAccent: '#4FD1A5',
      },
      true
    ),
  },
  CLASSIC: {
    theme: 'CLASSIC',
    previewAccent: '#2563EB',
    light: buildTokens(
      {
        primary: '#2563EB',
        onPrimary: '#FFFFFF',
        primaryContainer: '#E0E7FF',
        onPrimaryContainer: '#1E1B4B',
        secondaryContainer: '#F1F5F9',
        onSecondaryContainer: '#334155',
        background: '#F8FAFC',
        onBackground: '#0F172A',
        surface: '#FFFFFF',
        onSurface: '#0F172A',
        surfaceVariant: '#F1F5F9',
        surfaceContainer: '#FFFFFF',
        onSurfaceVariant: '#475569',
        outline: '#E2E8F0',
        outlineVariant: '#E2E8F0',
        error: '#DC2626',
        onError: '#FFFFFF',
        errorContainer: '#FEE2E2',
        onErrorContainer: '#7F1D1D',
        brandBadge: '#2854C5',
        previewAccent: '#2563EB',
        priorityMediumOverride: '#2563EB',
      },
      false
    ),
    dark: buildTokens(
      {
        primary: '#818CF8',
        onPrimary: '#1E1B4B',
        primaryContainer: '#312E81',
        onPrimaryContainer: '#E0E7FF',
        secondaryContainer: '#1E293B',
        onSecondaryContainer: '#CBD5E1',
        background: '#0F172A',
        onBackground: '#F8FAFC',
        surface: '#1E293B',
        onSurface: '#F8FAFC',
        surfaceVariant: '#27354A',
        surfaceContainer: '#1E293B',
        onSurfaceVariant: '#94A3B8',
        outline: '#334155',
        outlineVariant: '#334155',
        error: '#F87171',
        onError: '#450A0A',
        errorContainer: '#450A0A',
        onErrorContainer: '#FECACA',
        brandBadge: '#2854C5',
        previewAccent: '#818CF8',
        priorityMediumOverride: '#60A5FA',
      },
      true
    ),
  },
};

export function getThemeTokens(appTheme: AppTheme, isDark: boolean): ThemeColorTokens {
  const spec = THEME_SPECS[appTheme] ?? THEME_SPECS.GRAPHITE;
  return isDark ? spec.dark : spec.light;
}

export function applyThemeTokensToRoot(appTheme: AppTheme, isDark: boolean): void {
  if (typeof document === 'undefined') return;
  const tokens = getThemeTokens(appTheme, isDark);
  const root = document.documentElement;
  root.setAttribute('data-theme', isDark ? 'dark' : 'light');
  root.setAttribute('data-palette', appTheme.toLowerCase());

  const style = root.style;
  style.setProperty('--accent', tokens.primary);
  style.setProperty('--accent-hover', tokens.primaryHover);
  style.setProperty('--accent-on', tokens.onPrimary);
  style.setProperty('--accent-container', tokens.primaryContainer);
  style.setProperty('--on-accent-container', tokens.onPrimaryContainer);
  style.setProperty('--bg', tokens.background);
  style.setProperty('--on-background', tokens.onBackground);
  style.setProperty('--surface', tokens.surface);
  style.setProperty('--surface-container', tokens.surfaceContainer);
  style.setProperty('--surface-container-low', tokens.surfaceContainerLow);
  style.setProperty('--surface-container-high', tokens.surfaceContainerHigh);
  style.setProperty('--surface-variant', tokens.surfaceVariant);
  style.setProperty('--surface-muted', hexAlpha(tokens.surfaceVariant, isDark ? 0.55 : 0.6));
  style.setProperty('--on-surface', tokens.onSurface);
  style.setProperty('--on-surface-variant', tokens.onSurfaceVariant);
  style.setProperty('--inverse-surface', tokens.inverseSurface);
  style.setProperty('--inverse-on-surface', tokens.inverseOnSurface);
  style.setProperty('--inverse-primary', tokens.inversePrimary);
  style.setProperty('--outline', tokens.outline);
  style.setProperty('--outline-variant', tokens.outlineVariant);
  style.setProperty('--secondary-container', tokens.secondaryContainer);
  style.setProperty('--on-secondary-container', tokens.onSecondaryContainer);
  style.setProperty('--tertiary-container', tokens.tertiaryContainer);
  style.setProperty('--on-tertiary-container', tokens.onTertiaryContainer);
  style.setProperty('--priority-high', tokens.priorityHigh);
  style.setProperty('--priority-medium', tokens.priorityMedium);
  style.setProperty('--urgent-bg', tokens.urgentContainer);
  style.setProperty('--urgent-border', tokens.urgentBorder);
  style.setProperty('--error', tokens.error);
  style.setProperty('--on-error', tokens.onError);
  style.setProperty('--error-container', tokens.errorContainer);
  style.setProperty('--on-error-container', tokens.onErrorContainer);
  style.setProperty('--amber', tokens.warning);
  style.setProperty('--amber-bg', tokens.warningContainer);
  style.setProperty('--success', tokens.success);
  style.setProperty('--success-bg', tokens.successContainer);
  style.setProperty('--brand-badge', tokens.brandBadge);
  style.setProperty('--preview-accent', tokens.previewAccent);
  style.setProperty(
    '--shadow-fab',
    isDark ? '0 6px 18px rgba(0, 0, 0, 0.48)' : `0 6px 16px ${hexAlpha(tokens.primary, 0.32)}`
  );

  updateThemeColorMeta(tokens.surfaceContainer);
}

export function updateThemeColorMeta(color: string): void {
  if (typeof document === 'undefined') return;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', color);
  }
}
