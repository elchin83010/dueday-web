import { useMemo, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  buildCardContentSignature,
  ExpandCollapseButton,
  useCardOverflow,
  useExpandableCardRegistry,
} from '../components/ExpandableText';
import { Icon } from '../components/Icons';
import { useI18n } from '../i18n/I18nContext';
import type { Debt, DebtDirection, DebtDirectionFilter, DebtFilter } from '../types/models';
import {
  calculateDebtTotals,
  currencySymbol,
  effectiveAmountValue,
  effectiveCurrency,
  effectiveDirection,
  formatDebtAmount,
  formatEditableNumber,
  isSelfName,
  normalizeCurrency,
  parseNumericInput,
  SUPPORTED_CURRENCIES,
  type CurrencyTotal,
} from '../utils/debtHelper';

interface DebtsScreenProps {
  debts: Debt[];
  onAddDebt: (debt: Omit<Debt, 'id'>) => Promise<void>;
  onUpdateDebt: (debt: Debt) => Promise<void>;
  onDeleteDebt: (debt: Debt) => Promise<void>;
}

export function DebtsScreen({
  debts,
  onAddDebt,
  onUpdateDebt,
  onDeleteDebt,
}: DebtsScreenProps) {
  const { t } = useI18n();
  const [filter, setFilter] = useState<DebtFilter>('ALL');
  const [directionFilter, setDirectionFilter] = useState<DebtDirectionFilter>('ALL');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<Debt | null>(null);
  const [debtToDelete, setDebtToDelete] = useState<Debt | null>(null);
  const expandable = useExpandableCardRegistry();

  const totals = useMemo(() => calculateDebtTotals(debts), [debts]);
  const activeCount = useMemo(() => debts.filter((d) => !d.isRepaid).length, [debts]);
  const repaidCount = debts.length - activeCount;

  const owedToMeCount = useMemo(
    () => debts.filter((d) => effectiveDirection(d) === 'OWED_TO_ME').length,
    [debts]
  );
  const iOweCount = debts.length - owedToMeCount;

  const filteredDebts = useMemo(() => {
    return debts.filter((d) => {
      if (filter === 'ACTIVE' && d.isRepaid) return false;
      if (filter === 'REPAID' && !d.isRepaid) return false;
      if (directionFilter !== 'ALL' && effectiveDirection(d) !== directionFilter) return false;
      return true;
    });
  }, [debts, filter, directionFilter]);

  const emptyKey =
    filter === 'ALL'
      ? 'debts_empty_all'
      : filter === 'ACTIVE'
        ? 'debts_empty_active'
        : 'debts_empty_repaid';

  const hasTotalsContent =
    totals.owedToMe.length > 0 || totals.iOwe.length > 0 || totals.unparsedActiveCount > 0;

  return (
    <div className="page-container">
      {/* Active Totals Card */}
      {hasTotalsContent && (
        <section className="card col debt-totals-card" style={{ gap: 10 }}>
          <div className="row-between">
            <strong style={{ fontSize: 14 }}>{t('debt_totals_title')}</strong>
            <span className="text-xs text-muted">{t('debt_filter_active', activeCount)}</span>
          </div>
          <div className="debt-totals-grid">
            <TotalsColumn
              label={t('debt_owed_to_me')}
              items={totals.owedToMe}
              accentClass="debt-total-value--in"
              emptyText={t('debt_totals_zero')}
            />
            <TotalsColumn
              label={t('debt_i_owe')}
              items={totals.iOwe}
              accentClass="debt-total-value--out"
              emptyText={t('debt_totals_zero')}
            />
          </div>
          {totals.unparsedActiveCount > 0 && (
            <span className="text-xs text-muted">
              {t('debt_totals_unparsed_hint', totals.unparsedActiveCount)}
            </span>
          )}
        </section>
      )}

      <button
        type="button"
        className="btn btn--primary btn--full"
        onClick={() => {
          setEditingDebt(null);
          setDialogOpen(true);
        }}
      >
        <Icon name="add_task" size={18} />
        <span>{t('btn_add_debt')}</span>
      </button>

      {/* Direction filter */}
      <div className="chip-scroll">
        <button
          type="button"
          className={`chip ${directionFilter === 'ALL' ? 'selected' : ''}`}
          onClick={() => setDirectionFilter('ALL')}
        >
          {t('debt_filter_all', debts.length)}
        </button>
        <button
          type="button"
          className={`chip ${directionFilter === 'OWED_TO_ME' ? 'selected' : ''}`}
          onClick={() => setDirectionFilter('OWED_TO_ME')}
        >
          {t('debt_dir_filter_owed_to_me', owedToMeCount)}
        </button>
        <button
          type="button"
          className={`chip ${directionFilter === 'I_OWE' ? 'selected' : ''}`}
          onClick={() => setDirectionFilter('I_OWE')}
        >
          {t('debt_dir_filter_i_owe', iOweCount)}
        </button>
      </div>

      {/* Status filter */}
      <div className="chip-scroll">
        <button
          type="button"
          className={`chip ${filter === 'ALL' ? 'selected' : ''}`}
          onClick={() => setFilter('ALL')}
        >
          {t('debt_status_all')}
        </button>
        <button
          type="button"
          className={`chip ${filter === 'ACTIVE' ? 'selected' : ''}`}
          onClick={() => setFilter('ACTIVE')}
        >
          {t('debt_filter_active', activeCount)}
        </button>
        <button
          type="button"
          className={`chip ${filter === 'REPAID' ? 'selected' : ''}`}
          onClick={() => setFilter('REPAID')}
        >
          {t('debt_filter_repaid', repaidCount)}
        </button>
      </div>

      {filteredDebts.length === 0 ? (
        <div className="empty-state">
          <Icon name="debts" size={48} style={{ color: 'var(--outline)' }} />
          <span>{t(emptyKey)}</span>
        </div>
      ) : (
        <div className="col" style={{ gap: 8 }}>
          {filteredDebts.map((debt) => {
            const cardKey = `debt_${debt.id}`;
            const sig = buildCardContentSignature(debt.borrower, debt.lender, debt.note);
            return (
              <DebtCard
                key={cardKey}
                debt={debt}
                isExpanded={expandable.isExpanded(cardKey, sig)}
                onToggleExpand={() => expandable.toggle(cardKey, sig)}
                onToggleRepaid={(checked) =>
                  void onUpdateDebt({ ...debt, isRepaid: checked })
                }
                onEdit={() => {
                  setEditingDebt(debt);
                  setDialogOpen(true);
                }}
                onDelete={() => setDebtToDelete(debt)}
              />
            );
          })}
        </div>
      )}

      {dialogOpen && (
        <AddEditDebtDialog
          initialDebt={editingDebt}
          onDismiss={() => {
            setDialogOpen(false);
            setEditingDebt(null);
          }}
          onSave={async (data, existingId) => {
            if (existingId !== undefined) {
              await onUpdateDebt({ ...data, id: existingId });
            } else {
              await onAddDebt(data);
            }
            setDialogOpen(false);
            setEditingDebt(null);
          }}
        />
      )}

      {debtToDelete && (
        <ConfirmDialog
          title={t('dialog_delete_debt_title')}
          message={t(
            'dialog_delete_debt_message',
            formatDebtAmount(
              effectiveAmountValue(debtToDelete),
              effectiveCurrency(debtToDelete),
              debtToDelete.amount
            )
          )}
          onCancel={() => setDebtToDelete(null)}
          onConfirm={async () => {
            const target = debtToDelete;
            setDebtToDelete(null);
            await onDeleteDebt(target);
          }}
        />
      )}
    </div>
  );
}

function TotalsColumn({
  label,
  items,
  accentClass,
  emptyText,
}: {
  label: string;
  items: CurrencyTotal[];
  accentClass: string;
  emptyText: string;
}) {
  return (
    <div className="debt-totals-box col" style={{ gap: 4 }}>
      <span className="text-xs text-muted" style={{ fontWeight: 600 }}>
        {label}
      </span>
      {items.length === 0 ? (
        <span className="text-sm text-muted" style={{ fontWeight: 600 }}>
          {emptyText}
        </span>
      ) : (
        <div className="col" style={{ gap: 2 }}>
          {items.map((entry) => (
            <span
              key={entry.currency || 'none'}
              className={`debt-total-value ${accentClass}`}
            >
              {formatDebtAmount(entry.total, entry.currency)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function DebtCard({
  debt,
  isExpanded,
  onToggleExpand,
  onToggleRepaid,
  onEdit,
  onDelete,
}: {
  debt: Debt;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onToggleRepaid: (checked: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { t } = useI18n();
  const dir = effectiveDirection(debt);
  const displayAmount = formatDebtAmount(
    effectiveAmountValue(debt),
    effectiveCurrency(debt),
    debt.amount
  );
  const whoText = t('debt_who_to_whom', debt.borrower, debt.lender);
  const noteText = debt.note.trim() ? t('debt_note_prefix', debt.note) : '';
  const { containerRef, hasOverflow } = useCardOverflow(`${whoText}|${noteText}`, isExpanded);

  return (
    <article
      ref={containerRef}
      className={`card card--interactive col ${debt.isRepaid ? 'card--muted' : ''}`}
      style={{ padding: 12, gap: 6 }}
      onClick={onEdit}
    >
      <div className="row-between" style={{ gap: 8, alignItems: 'flex-start' }}>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <span
            className={`badge ${
              debt.isRepaid
                ? 'badge--secondary'
                : dir === 'I_OWE'
                  ? 'badge--danger'
                  : 'badge--success'
            }`}
          >
            {t(dir === 'I_OWE' ? 'debt_i_owe' : 'debt_owed_to_me')}
          </span>
          {debt.isRepaid && (
            <span className="badge badge--secondary">{t('debt_status_repaid')}</span>
          )}
        </div>

        <span
          style={{
            fontSize: 19,
            fontWeight: 700,
            color: debt.isRepaid
              ? 'var(--on-surface-variant)'
              : dir === 'I_OWE'
                ? 'var(--error)'
                : 'var(--success)',
            textDecoration: debt.isRepaid ? 'line-through' : 'none',
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          {displayAmount}
        </span>
      </div>

      <div className="row" style={{ alignItems: 'flex-start', gap: 6, marginTop: 2 }}>
        <Icon name="person" size={16} style={{ color: 'var(--accent)', marginTop: 2 }} />
        <span
          className={`text-sm ${isExpanded ? '' : 'line-clamp-2'}`}
          data-clamp="true"
          style={{ wordBreak: 'break-word' }}
        >
          {whoText}
        </span>
      </div>

      {noteText && (
        <div className="row" style={{ alignItems: 'flex-start', gap: 6 }}>
          <Icon
            name="edit_note"
            size={14}
            style={{ color: 'var(--on-surface-variant)', marginTop: 2 }}
          />
          <span
            className={`text-xs text-muted ${isExpanded ? '' : 'line-clamp-2'}`}
            data-clamp="true"
            style={{ wordBreak: 'break-word' }}
          >
            {noteText}
          </span>
        </div>
      )}

      {debt.dueDate.trim() && (
        <div className="row" style={{ gap: 6 }}>
          <Icon name="schedule" size={14} style={{ color: 'var(--accent)' }} />
          <span className="text-xs text-muted">{t('debt_due_prefix', debt.dueDate)}</span>
        </div>
      )}

      <div className="row-between" style={{ marginTop: 4 }}>
        <label
          className="row text-xs"
          style={{ cursor: 'pointer', gap: 6 }}
          onClick={(e) => e.stopPropagation()}
        >
          <input
            type="checkbox"
            className="checkbox"
            checked={debt.isRepaid}
            onChange={(e) => onToggleRepaid(e.target.checked)}
          />
          <span>{t('debt_checkbox_repaid')}</span>
        </label>

        <div className="row" style={{ gap: 2 }}>
          {hasOverflow && (
            <ExpandCollapseButton isExpanded={isExpanded} onToggle={onToggleExpand} />
          )}
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            aria-label={t('cd_edit')}
            onClick={(e) => {
              e.stopPropagation();
              onEdit();
            }}
          >
            <Icon name="edit_note" size={18} />
          </button>
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            style={{ color: 'var(--error)' }}
            aria-label={t('cd_delete')}
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
          >
            <Icon name="delete" size={18} />
          </button>
        </div>
      </div>
    </article>
  );
}

function AddEditDebtDialog({
  initialDebt,
  onDismiss,
  onSave,
}: {
  initialDebt: Debt | null;
  onDismiss: () => void;
  onSave: (debt: Omit<Debt, 'id'>, existingId?: number) => Promise<void>;
}) {
  const { language, t } = useI18n();

  const initialDirection: DebtDirection = initialDebt
    ? effectiveDirection(initialDebt)
    : 'OWED_TO_ME';
  const isLegacyThirdParty = Boolean(
    initialDebt && !isSelfName(initialDebt.borrower) && !isSelfName(initialDebt.lender)
  );
  const initialCounterparty = initialDebt
    ? initialDirection === 'I_OWE'
      ? initialDebt.lender
      : initialDebt.borrower
    : '';
  const initialValue = initialDebt ? effectiveAmountValue(initialDebt) : null;
  const initialCurrency = initialDebt
    ? effectiveCurrency(initialDebt)
    : language === 'tr'
      ? 'TRY'
      : language === 'ru'
        ? 'RUB'
        : 'USD';
  const isPredefinedCurrency = (SUPPORTED_CURRENCIES as readonly string[]).includes(
    initialCurrency
  );

  const [direction, setDirection] = useState<DebtDirection>(initialDirection);
  const [counterparty, setCounterparty] = useState(initialCounterparty);
  const [borrower, setBorrower] = useState(initialDebt?.borrower ?? '');
  const [lender, setLender] = useState(initialDebt?.lender ?? '');
  const [amountInput, setAmountInput] = useState(
    initialValue !== null ? formatEditableNumber(initialValue) : ''
  );
  const [selectedCurrencyChip, setSelectedCurrencyChip] = useState<string>(
    isPredefinedCurrency ? initialCurrency : ''
  );
  const [customCurrency, setCustomCurrency] = useState<string>(
    isPredefinedCurrency ? '' : initialCurrency
  );
  const [dueDate, setDueDate] = useState(initialDebt?.dueDate ?? '');
  const [note, setNote] = useState(initialDebt?.note ?? '');
  const [isRepaid, setIsRepaid] = useState(initialDebt?.isRepaid ?? false);
  const [saving, setSaving] = useState(false);

  const parsedAmount = useMemo(() => {
    const num = parseNumericInput(amountInput);
    return num !== null && num > 0 ? num : null;
  }, [amountInput]);
  const showAmountError = amountInput.trim().length > 0 && parsedAmount === null;
  const hasLegacyUnparsedFallback = Boolean(
    initialDebt && initialValue === null && initialDebt.amount.trim().length > 0
  );

  const resolvedCurrency = selectedCurrencyChip
    ? selectedCurrencyChip
    : normalizeCurrency(customCurrency);

  const partiesValid = isLegacyThirdParty
    ? borrower.trim().length > 0 && lender.trim().length > 0
    : counterparty.trim().length > 0;
  const amountValid =
    parsedAmount !== null || (amountInput.trim() === '' && hasLegacyUnparsedFallback);
  const canSave = partiesValid && amountValid;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave || saving) return;
    setSaving(true);
    try {
      const selfLabel = t('debt_self_label');
      const finalBorrower = isLegacyThirdParty
        ? borrower.trim()
        : direction === 'OWED_TO_ME'
          ? counterparty.trim()
          : selfLabel;
      const finalLender = isLegacyThirdParty
        ? lender.trim()
        : direction === 'OWED_TO_ME'
          ? selfLabel
          : counterparty.trim();

      const finalAmountValue = parsedAmount;
      const finalCurrency = resolvedCurrency;
      const finalAmountText =
        finalAmountValue !== null
          ? formatDebtAmount(finalAmountValue, finalCurrency)
          : initialDebt?.amount.trim() ?? '';

      await onSave(
        {
          borrower: finalBorrower,
          lender: finalLender,
          amount: finalAmountText,
          dueDate: dueDate.trim(),
          note: note.trim(),
          isRepaid,
          direction,
          amountValue: finalAmountValue,
          currency: finalCurrency,
        },
        initialDebt?.id
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onDismiss}>
      <form
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-header">
          <h2 className="modal-title">
            <Icon
              name={initialDebt ? 'edit_note' : 'add_task'}
              size={20}
              style={{ color: 'var(--accent)' }}
            />
            {t(initialDebt ? 'dialog_edit_debt' : 'dialog_new_debt')}
          </h2>
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            aria-label={t('btn_close')}
            onClick={onDismiss}
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="modal-body">
          {/* Direction toggle: Owed to me / I owe */}
          <div className="segmented-control" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={direction === 'OWED_TO_ME'}
              className={`segmented-btn ${direction === 'OWED_TO_ME' ? 'active' : ''}`}
              onClick={() => setDirection('OWED_TO_ME')}
            >
              {t('debt_owed_to_me')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={direction === 'I_OWE'}
              className={`segmented-btn ${direction === 'I_OWE' ? 'active' : ''}`}
              onClick={() => setDirection('I_OWE')}
            >
              {t('debt_i_owe')}
            </button>
          </div>

          {isLegacyThirdParty ? (
            <>
              <label className="field">
                <span className="field-label">{t('label_borrower_required')}</span>
                <input
                  type="text"
                  className="input"
                  value={borrower}
                  onChange={(e) => setBorrower(e.target.value)}
                  placeholder={t('placeholder_borrower')}
                  autoFocus
                />
              </label>

              <label className="field">
                <span className="field-label">{t('label_lender_required')}</span>
                <input
                  type="text"
                  className="input"
                  value={lender}
                  onChange={(e) => setLender(e.target.value)}
                  placeholder={t('placeholder_lender')}
                />
              </label>
            </>
          ) : (
            <label className="field">
              <span className="field-label">
                {t(
                  direction === 'OWED_TO_ME'
                    ? 'debt_label_who_owes_me'
                    : 'debt_label_who_i_owe'
                )}
              </span>
              <input
                type="text"
                className="input"
                value={counterparty}
                onChange={(e) => setCounterparty(e.target.value)}
                placeholder={t('placeholder_borrower')}
                autoFocus
              />
            </label>
          )}

          {/* Numeric amount */}
          <label className="field">
            <span className="field-label">{t('label_amount_required')}</span>
            <input
              type="text"
              inputMode="decimal"
              className={`input ${showAmountError ? 'input--error' : ''}`}
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder={t('debt_placeholder_numeric_amount')}
            />
            {showAmountError && (
              <span className="field-error">{t('debt_error_invalid_amount')}</span>
            )}
          </label>

          {/* Currency selector */}
          <div className="field">
            <span className="field-label">{t('debt_label_currency')}</span>
            <div className="chip-row">
              {SUPPORTED_CURRENCIES.map((code) => (
                <button
                  key={code}
                  type="button"
                  className={`chip ${selectedCurrencyChip === code ? 'selected' : ''}`}
                  onClick={() => {
                    setSelectedCurrencyChip(code);
                    setCustomCurrency('');
                  }}
                >
                  {code} {currencySymbol(code)}
                </button>
              ))}
              <button
                type="button"
                className={`chip ${selectedCurrencyChip === '' ? 'selected' : ''}`}
                onClick={() => setSelectedCurrencyChip('')}
              >
                {t('debt_currency_other')}
              </button>
            </div>
            {selectedCurrencyChip === '' && (
              <input
                type="text"
                className="input"
                style={{ marginTop: 4 }}
                value={customCurrency}
                onChange={(e) => setCustomCurrency(e.target.value)}
                placeholder={t('debt_placeholder_custom_currency')}
                maxLength={10}
              />
            )}
          </div>

          <label className="field">
            <span className="field-label">{t('label_debt_due_date')}</span>
            <input
              type="text"
              className="input"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              placeholder={t('placeholder_debt_due_date')}
            />
          </label>

          <label className="field">
            <span className="field-label">{t('label_debt_note')}</span>
            <input
              type="text"
              className="input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('placeholder_debt_note')}
            />
          </label>

          <label className="row text-sm" style={{ cursor: 'pointer', paddingTop: 2 }}>
            <input
              type="checkbox"
              className="checkbox"
              checked={isRepaid}
              onChange={(e) => setIsRepaid(e.target.checked)}
            />
            <span>{t('debt_mark_repaid')}</span>
          </label>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn--text" onClick={onDismiss}>
            {t('btn_cancel')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={!canSave || saving}>
            {t('btn_save')}
          </button>
        </div>
      </form>
    </div>
  );
}
