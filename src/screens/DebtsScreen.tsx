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
import type { Debt, DebtFilter } from '../types/models';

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
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<Debt | null>(null);
  const [debtToDelete, setDebtToDelete] = useState<Debt | null>(null);
  const expandable = useExpandableCardRegistry();

  const activeCount = useMemo(() => debts.filter((d) => !d.isRepaid).length, [debts]);
  const repaidCount = debts.length - activeCount;

  const filteredDebts = useMemo(() => {
    if (filter === 'ACTIVE') return debts.filter((d) => !d.isRepaid);
    if (filter === 'REPAID') return debts.filter((d) => d.isRepaid);
    return debts;
  }, [debts, filter]);

  const emptyKey =
    filter === 'ALL'
      ? 'debts_empty_all'
      : filter === 'ACTIVE'
        ? 'debts_empty_active'
        : 'debts_empty_repaid';

  return (
    <div className="page-container">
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

      <div className="chip-scroll">
        <button
          type="button"
          className={`chip ${filter === 'ALL' ? 'selected' : ''}`}
          onClick={() => setFilter('ALL')}
        >
          {t('debt_filter_all', debts.length)}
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
          message={t('dialog_delete_debt_message', debtToDelete.amount)}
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
      <div className="row-between">
        <span className={`badge ${debt.isRepaid ? 'badge--secondary' : 'badge--danger'}`}>
          {!debt.isRepaid && <Icon name="schedule" size={12} />}
          {t(debt.isRepaid ? 'debt_status_repaid' : 'debt_status_unpaid')}
        </span>

        <span
          style={{
            fontSize: 19,
            fontWeight: 700,
            color: debt.isRepaid ? 'var(--on-surface-variant)' : 'var(--accent)',
            textDecoration: debt.isRepaid ? 'line-through' : 'none',
          }}
        >
          {debt.amount}
        </span>
      </div>

      <div className="row" style={{ alignItems: 'flex-start', gap: 6, marginTop: 2 }}>
        <Icon
          name="person"
          size={16}
          style={{ color: 'var(--accent)', marginTop: 2 }}
        />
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
            aria-label={t('cd_delete')}
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
          >
            <Icon name="block" size={18} />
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
  const { t } = useI18n();
  const [borrower, setBorrower] = useState(initialDebt?.borrower ?? '');
  const [lender, setLender] = useState(initialDebt?.lender ?? '');
  const [amount, setAmount] = useState(initialDebt?.amount ?? '');
  const [dueDate, setDueDate] = useState(initialDebt?.dueDate ?? '');
  const [note, setNote] = useState(initialDebt?.note ?? '');
  const [isRepaid, setIsRepaid] = useState(initialDebt?.isRepaid ?? false);
  const [saving, setSaving] = useState(false);

  const canSave =
    borrower.trim().length > 0 && lender.trim().length > 0 && amount.trim().length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave || saving) return;
    setSaving(true);
    try {
      await onSave(
        {
          borrower: borrower.trim(),
          lender: lender.trim(),
          amount: amount.trim(),
          dueDate: dueDate.trim(),
          note: note.trim(),
          isRepaid,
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

          <label className="field">
            <span className="field-label">{t('label_amount_required')}</span>
            <input
              type="text"
              className="input"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={t('placeholder_amount')}
            />
          </label>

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
