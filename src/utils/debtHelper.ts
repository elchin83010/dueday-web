import type { Debt, DebtDirection } from '../types/models';

export const SUPPORTED_CURRENCIES = ['RUB', 'TRY', 'USD', 'EUR'] as const;

export interface CurrencyTotal {
  currency: string;
  total: number;
}

export interface DebtTotalsSummary {
  owedToMe: CurrencyTotal[];
  iOwe: CurrencyTotal[];
  unparsedActiveCount: number;
}

const SELF_TOKENS = new Set([
  'я',
  'me',
  'i',
  'ben',
  'myself',
  'себя',
  'себе',
  'kendim',
]);

const NUMBER_REGEX = /([0-9][0-9\s.,]*)/;

export function isSelfName(name: string): boolean {
  return SELF_TOKENS.has(name.trim().toLowerCase());
}

export function normalizeDirection(raw: string | null | undefined): DebtDirection | null {
  const norm = (raw ?? '').trim().toUpperCase();
  if (norm === 'OWED_TO_ME') return 'OWED_TO_ME';
  if (norm === 'I_OWE') return 'I_OWE';
  return null;
}

export function inferLegacyDirection(borrower: string, lender: string): DebtDirection {
  if (isSelfName(borrower) && !isSelfName(lender)) return 'I_OWE';
  if (isSelfName(lender)) return 'OWED_TO_ME';
  if (isSelfName(borrower)) return 'I_OWE';
  return 'OWED_TO_ME';
}

export function normalizeCurrency(raw: string | null | undefined): string {
  const cleaned = (raw ?? '').trim();
  if (!cleaned) return '';
  switch (cleaned.toLowerCase()) {
    case '₽':
    case 'р':
    case 'р.':
    case 'руб':
    case 'руб.':
    case 'rub':
      return 'RUB';
    case '₺':
    case 'tl':
    case 'try':
      return 'TRY';
    case '$':
    case 'usd':
      return 'USD';
    case '€':
    case 'eur':
      return 'EUR';
    case '£':
    case 'gbp':
      return 'GBP';
    case '₼':
    case 'azn':
      return 'AZN';
    case '₸':
    case 'kzt':
      return 'KZT';
    case '₴':
    case 'uah':
      return 'UAH';
    default:
      return cleaned.toUpperCase();
  }
}

export function currencySymbol(currencyCode: string): string {
  switch (normalizeCurrency(currencyCode)) {
    case 'RUB':
      return '₽';
    case 'TRY':
      return '₺';
    case 'USD':
      return '$';
    case 'EUR':
      return '€';
    case 'GBP':
      return '£';
    case 'AZN':
      return '₼';
    case 'KZT':
      return '₸';
    case 'UAH':
      return '₴';
    default:
      return currencyCode.trim();
  }
}

export function parseNumericInput(raw: string): number | null {
  const compact = raw.trim().replace(/[\s\u00A0]/g, '');
  if (!compact) return null;

  let normalized = compact;
  if (compact.includes(',') && compact.includes('.')) {
    const lastComma = compact.lastIndexOf(',');
    const lastDot = compact.lastIndexOf('.');
    if (lastComma > lastDot) {
      normalized = compact.replace(/\./g, '').replace(/,/g, '.');
    } else {
      normalized = compact.replace(/,/g, '');
    }
  } else if (compact.includes(',')) {
    normalized = compact.replace(/,/g, '.');
  }

  if (!/^\d+(?:\.\d+)?$/.test(normalized)) return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

export function parseLegacyAmount(rawAmount: string): { value: number | null; currency: string } {
  const trimmed = rawAmount.trim();
  if (!trimmed) return { value: null, currency: '' };
  const match = NUMBER_REGEX.exec(trimmed);
  if (!match || match.index === undefined) return { value: null, currency: '' };
  const parsedValue = parseNumericInput(match[1]);
  if (parsedValue === null) return { value: null, currency: '' };
  const currencyPart = (
    trimmed.slice(0, match.index) + trimmed.slice(match.index + match[1].length)
  ).trim();
  return {
    value: parsedValue,
    currency: normalizeCurrency(currencyPart),
  };
}

export function formatNumericValue(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  const isInt = Math.abs(rounded - Math.round(rounded)) < 0.005;
  const raw = isInt
    ? String(Math.round(rounded))
    : rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  const [intPart, decPart] = raw.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return decPart ? `${grouped}.${decPart}` : grouped;
}

export function formatEditableNumber(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  if (Math.abs(rounded - Math.round(rounded)) < 0.005) {
    return String(Math.round(rounded));
  }
  return rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

export function formatDebtAmount(
  amountValue: number | null | undefined,
  currency: string | null | undefined,
  fallbackAmount = ''
): string {
  if (typeof amountValue === 'number' && Number.isFinite(amountValue)) {
    const numText = formatNumericValue(amountValue);
    const symbol = currencySymbol(currency ?? '');
    return symbol ? `${numText} ${symbol}` : numText;
  }
  return fallbackAmount.trim();
}

export function effectiveAmountValue(
  debt: Pick<Debt, 'amount' | 'amountValue'>
): number | null {
  if (typeof debt.amountValue === 'number' && Number.isFinite(debt.amountValue)) {
    return debt.amountValue;
  }
  return parseLegacyAmount(debt.amount).value;
}

export function effectiveCurrency(debt: Pick<Debt, 'amount' | 'currency'>): string {
  const explicit = normalizeCurrency(debt.currency);
  if (explicit) return explicit;
  return parseLegacyAmount(debt.amount).currency;
}

export function effectiveDirection(
  debt: Pick<Debt, 'borrower' | 'lender' | 'direction'>
): DebtDirection {
  return normalizeDirection(debt.direction) ?? inferLegacyDirection(debt.borrower, debt.lender);
}

export function normalizeDebtFields(
  raw: Omit<Debt, 'id' | 'direction' | 'amountValue' | 'currency'> & {
    direction?: string | null;
    amountValue?: number | null;
    currency?: string | null;
  }
): Omit<Debt, 'id'> {
  const legacy = parseLegacyAmount(raw.amount);
  const direction =
    normalizeDirection(raw.direction) ?? inferLegacyDirection(raw.borrower, raw.lender);
  const amountValue =
    typeof raw.amountValue === 'number' && Number.isFinite(raw.amountValue) && raw.amountValue >= 0
      ? raw.amountValue
      : legacy.value;
  const currency = normalizeCurrency(raw.currency) || legacy.currency;
  const formattedAmount = raw.amount.trim() || formatDebtAmount(amountValue, currency, '');

  return {
    borrower: raw.borrower.trim(),
    lender: raw.lender.trim(),
    amount: formattedAmount,
    dueDate: raw.dueDate.trim(),
    note: raw.note.trim(),
    isRepaid: Boolean(raw.isRepaid),
    direction,
    amountValue,
    currency,
  };
}

export function normalizeDebtRecord(raw: Partial<Debt> & { id: number }): Debt {
  const fields = normalizeDebtFields({
    borrower: raw.borrower ?? '',
    lender: raw.lender ?? '',
    amount: raw.amount ?? '',
    dueDate: raw.dueDate ?? '',
    note: raw.note ?? '',
    isRepaid: Boolean(raw.isRepaid),
    direction: raw.direction,
    amountValue: raw.amountValue,
    currency: raw.currency,
  });
  return { id: raw.id, ...fields };
}

export function calculateDebtTotals(debts: readonly Debt[]): DebtTotalsSummary {
  const owedToMeMap = new Map<string, number>();
  const iOweMap = new Map<string, number>();
  let unparsedActiveCount = 0;

  for (const debt of debts) {
    if (debt.isRepaid) continue;
    const value = effectiveAmountValue(debt);
    if (value === null) {
      unparsedActiveCount += 1;
      continue;
    }
    const currency = effectiveCurrency(debt);
    const targetMap = effectiveDirection(debt) === 'I_OWE' ? iOweMap : owedToMeMap;
    targetMap.set(currency, (targetMap.get(currency) ?? 0) + value);
  }

  const sortTotals = (map: Map<string, number>): CurrencyTotal[] =>
    Array.from(map.entries())
      .sort(([curA], [curB]) => {
        const rank = (c: string) => {
          const idx = (SUPPORTED_CURRENCIES as readonly string[]).indexOf(c);
          if (idx >= 0) return idx;
          if (!c) return Number.MAX_SAFE_INTEGER;
          return SUPPORTED_CURRENCIES.length;
        };
        const rA = rank(curA);
        const rB = rank(curB);
        if (rA !== rB) return rA - rB;
        return curA.localeCompare(curB);
      })
      .map(([currency, total]) => ({ currency, total }));

  return {
    owedToMe: sortTotals(owedToMeMap),
    iOwe: sortTotals(iOweMap),
    unparsedActiveCount,
  };
}
