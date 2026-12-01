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

  // Android parity: status filter counts are scoped to the selected direction filter!
  const directionFilteredDebts = useMemo(() => {
    if (directionFilter === 'ALL') return debts;
    return debts.filter((d) => effectiveDirection(d) === directionFilter);
  }, [debts, directionFilter]);

  const activeCount = useMemo(
    () => directionFilteredDebts.filter((d) => !d.isRepaid).length,
    [directionFilteredDebts]
  );
  const repaidCount = directionFilteredDebts.length - activeCount;

  const filteredDebts = useMemo(() => {
    if (filter === 'ACTIVE') return directionFilteredDebts.filter((d) => !d.isRepaid);
    if (filter === 'REPAID') return directionFilteredDebts.filter((d) => d.isRepaid);
    return directionFilteredDebts;
  }, [directionFilteredDebts, filter]);

  const emptyKey =
    filter === 'ALL'
      ? 'debts_empty_all'
      : filter === 'ACTIVE'
        ? 'debts_empty_active'
        : 'debts_empty_repaid';

  const formatTotalsLine = (items: CurrencyTotal[]) => {
    if (items.length === 0) return t('debt_totals_zero');
    return items.map((entry) => formatDebtAmount(entry.total, entry.currency)).join(' • ');
  };

  return (
    <div className="page-container">
      {/* Active Totals Card (always visible, matching Android DebtTotalsCard) */}
      <section className="card col debt-totals-card" style={{ gap: 10 }}>
        <div className="row-between" style={{ gap: 8 }}>
          <strong style={{ fontSize: 14, color: 'var(--on-surface)' }}>
            {t('debt_totals_title')}
          </strong>
          {totals.unparsedActiveCount > 0 && (
            <span className="text-xs text-muted">
              {t('debt_totals_unparsed_note', totals.unparsedActiveCount)}
            </span>
          )}
        </div>
        <div className="debt-totals-grid">
          <div className="col" style={{ gap: 2, minWidth: 0 }}>
            <span className="text-xs" style={{ fontWeight: 600, color: 'var(--accent)' }}>
              {t('debt_owed_to_me')}
            </span>
            <span
              className="text-sm"
              style={{ fontWeight: 700, color: 'var(--on-surface)', wordBreak: 'break-word' }}
            >
              {formatTotalsLine(totals.owedToMe)}
            </span>
          </div>
          <div className="col" style={{ gap: 2, minWidth: 0 }}>
            <span className="text-xs" style={{ fontWeight: 600, color: 'var(--error)' }}>
              {t('debt_i_owe')}
            </span>
            <span
              className="text-sm"
              style={{ fontWeight: 700, color: 'var(--on-surface)', wordBreak: 'break-word' }}
            >
              {formatTotalsLine(totals.iOwe)}
            </span>
          </div>
        </div>
      </section>

      <button
        type="button"
        className="btn btn--primary btn--full"
        style={{ minHeight: 44 }}
        onClick={() => {
          setEditingDebt(null);
          setDialogOpen(true);
        }}
      >
        <Icon name="add_task" size={18} />
        <span>{t('btn_add_debt')}</span>
      </button>

      {/* Direction filter: 3-segment M3 SingleChoiceSegmentedButtonRow */}
      <div className="segmented-control segmented-control--3" role="tablist">
        {(
          [
            { value: 'ALL', label: t('debt_direction_all') },
            { value: 'OWED_TO_ME', label: t('debt_owed_to_me') },
            { value: 'I_OWE', label: t('debt_i_owe') },
          ] as const
        ).map((opt) => {
          const selected = directionFilter === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={selected}
              className={`segmented-btn ${selected ? 'active' : ''}`}
              style={{ fontSize: 12.5, paddingInline: 6 }}
              onClick={() => setDirectionFilter(opt.value)}
            >
              {selected && <Icon name="check" size={15} />}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{opt.label}</span>
            </button>
          );
        })}
      </div>

      {/* Status filter: wrapping FlowRow chips scoped to directionFilteredDebts */}
      <div className="chip-row">
        <button
          type="button"
          className={`chip ${filter === 'ALL' ? 'selected' : ''}`}
          onClick={() => setFilter('ALL')}
        >
          {t('debt_filter_all', directionFilteredDebts.length)}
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
        <div className="cards-grid">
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
      style={{ padding: 14, gap: 6 }}
      onClick={onEdit}
    >
      <div className="row-between" style={{ gap: 8, alignItems: 'flex-start' }}>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {/* Badge 1: Direction (Android parity: tertiaryContainer for I_OWE, primaryContainer for OWED_TO_ME) */}
          <span className={`badge ${dir === 'I_OWE' ? 'badge--tertiary' : 'badge--primary'}`}>
            {t(dir === 'I_OWE' ? 'debt_i_owe' : 'debt_owed_to_me')}
          </span>
          {/* Badge 2: Status (Repaid or Unpaid with clock icon) */}
          {debt.isRepaid ? (
            <span className="badge badge--secondary">{t('debt_status_repaid')}</span>
          ) : (
            <span className="badge badge--danger">
              <Icon name="schedule" size={12} />
              <span>{t('debt_status_unpaid')}</span>
            </span>
          )}
        </div>

        <span
          style={{
            fontSize: 19,
            fontWeight: 700,
            color: debt.isRepaid ? 'var(--outline)' : 'var(--accent)',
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
    initialDebt &&
      initialDebt.borrower.trim().length > 0 &&
      initialDebt.lender.trim().length > 0 &&
      !isSelfName(initialDebt.borrower) &&
      !isSelfName(initialDebt.lender)
  );
  const initialCounterparty = (() => {
    if (!initialDebt) return '';
    if (isSelfName(initialDebt.borrower) && !isSelfName(initialDebt.lender)) {
      return initialDebt.lender;
    }
    if (isSelfName(initialDebt.lender) && !isSelfName(initialDebt.borrower)) {
      return initialDebt.borrower;
    }
    return initialDirection === 'I_OWE' ? initialDebt.lender : initialDebt.borrower;
  })();

  const initialValue = initialDebt ? effectiveAmountValue(initialDebt) : null;
  const localeDefaultCurrency = language === 'tr' ? 'TRY' : language === 'ru' ? 'RUB' : 'USD';
  const resolvedInitialCurrency =
    (initialDebt ? effectiveCurrency(initialDebt) : '') || localeDefaultCurrency;
  const isPredefinedCurrency = (SUPPORTED_CURRENCIES as readonly string[]).includes(
    resolvedInitialCurrency
  );

  const [direction, setDirection] = useState<DebtDirection>(initialDirection);
  const [counterparty, setCounterparty] = useState(initialCounterparty);
  const [borrower, setBorrower] = useState(initialDebt?.borrower ?? '');
  const [lender, setLender] = useState(initialDebt?.lender ?? '');
  const [amountInput, setAmountInput] = useState(
    initialValue !== null ? formatEditableNumber(initialValue) : ''
  );
  const [selectedCurrencyChip, setSelectedCurrencyChip] = useState<string>(
    isPredefinedCurrency ? resolvedInitialCurrency : ''
  );
  const [customCurrency, setCustomCurrency] = useState<string>(
    isPredefinedCurrency ? '' : resolvedInitialCurrency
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
      const finalCurrency = finalAmountValue !== null ? resolvedCurrency : '';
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
              {direction === 'OWED_TO_ME' && <Icon name="check" size={16} />}
              <span>{t('debt_owed_to_me')}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={direction === 'I_OWE'}
              className={`segmented-btn ${direction === 'I_OWE' ? 'active' : ''}`}
              onClick={() => setDirection('I_OWE')}
            >
              {direction === 'I_OWE' && <Icon name="check" size={16} />}
              <span>{t('debt_i_owe')}</span>
            </button>
          </div>

          {isLegacyThirdParty ? (
            <>
              <label className="field">
                <span className="field-label">{t('label_borrower_required')}</span>
                <div className="input-with-icon">
                  <span className="input-with-icon__icon">
                    <Icon name="person" size={18} />
                  </span>
                  <input
                    type="text"
                    className="input"
                    value={borrower}
                    onChange={(e) => setBorrower(e.target.value)}
                    placeholder={t('placeholder_borrower')}
                    autoFocus
                  />
                </div>
              </label>

              <label className="field">
                <span className="field-label">{t('label_lender_required')}</span>
                <div className="input-with-icon">
                  <span className="input-with-icon__icon">
                    <Icon name="person" size={18} />
                  </span>
                  <input
                    type="text"
                    className="input"
                    value={lender}
                    onChange={(e) => setLender(e.target.value)}
                    placeholder={t('placeholder_lender')}
                  />
                </div>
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
              <div className="input-with-icon">
                <span className="input-with-icon__icon">
                  <Icon name="person" size={18} />
                </span>
                <input
                  type="text"
                  className="input"
                  value={counterparty}
                  onChange={(e) => setCounterparty(e.target.value)}
                  placeholder={t('debt_placeholder_counterparty')}
                  autoFocus
                />
              </div>
            </label>
          )}

          {/* Numeric amount */}
          <label className="field">
            <span className="field-label">{t('label_amount_required')}</span>
            <div className="input-with-icon">
              <span className="input-with-icon__icon">
                <Icon name="debts" size={18} />
              </span>
              <input
                type="text"
                inputMode="decimal"
                className={`input ${showAmountError ? 'error' : ''}`}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder={
                  hasLegacyUnparsedFallback && initialDebt
                    ? initialDebt.amount
                    : t('debt_placeholder_numeric_amount')
                }
              />
            </div>
            {showAmountError && (
              <span className="field-error">{t('debt_error_invalid_amount')}</span>
            )}
          </label>

          {/* Currency selector (Android format: "₽ RUB") */}
          <div className="field">
            <span className="field-label">{t('debt_label_currency')}</span>
            <div className="chip-row">
              {SUPPORTED_CURRENCIES.map((code) => (
                <button
                  key={code}
                  type="button"
                  className={`chip ${selectedCurrencyChip === code ? 'selected' : ''}`}
                  onClick={() => setSelectedCurrencyChip(code)}
                >
                  {currencySymbol(code)} {code}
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
              <label className="field" style={{ marginTop: 6 }}>
                <span className="field-label">{t('label_debt_custom_currency')}</span>
                <input
                  type="text"
                  className="input"
                  value={customCurrency}
                  onChange={(e) => setCustomCurrency(e.target.value)}
                  placeholder={t('debt_placeholder_custom_currency')}
                />
              </label>
            )}
          </div>

          <label className="field">
            <span className="field-label">{t('label_debt_due_date')}</span>
            <div className="input-with-icon">
              <span className="input-with-icon__icon">
                <Icon name="schedule" size={18} />
              </span>
              <input
                type="text"
                className="input"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                placeholder={t('placeholder_debt_due_date')}
              />
            </div>
          </label>

          <label className="field">
            <span className="field-label">{t('label_debt_note')}</span>
            <textarea
              className="textarea"
              rows={2}
              style={{ minHeight: 60 }}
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
