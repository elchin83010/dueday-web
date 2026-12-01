import { useState } from 'react';
import { useI18n } from '../i18n/I18nContext';
import type { QuickLink } from '../types/models';
import { isValidHttpsUrl, openHttpsUrl } from '../utils/dateAndPriority';
import { Icon } from './Icons';

interface QuickLinksBlockProps {
  links: QuickLink[];
  onAdd: (title: string, url: string) => Promise<void>;
  onUpdate: (link: QuickLink) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  onInvalidUrl: () => void;
}

export function QuickLinksBlock({
  links,
  onAdd,
  onUpdate,
  onDelete,
  onInvalidUrl,
}: QuickLinksBlockProps) {
  const { t } = useI18n();
  const [isExpanded, setIsExpanded] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingLink, setEditingLink] = useState<QuickLink | null>(null);

  const openNew = () => {
    setEditingLink(null);
    setDialogOpen(true);
  };

  const openEdit = (link: QuickLink) => {
    setEditingLink(link);
    setDialogOpen(true);
  };

  return (
    <>
      <section className="card quick-links-card">
        <div className="row-between">
          <div className="row" style={{ gap: 6 }}>
            <Icon name="link" size={16} style={{ color: 'var(--accent)' }} />
            <span style={{ fontSize: 13.5, fontWeight: 650, color: 'var(--accent)' }}>
              {t('quick_links_title')}
            </span>
          </div>

          <div className="row" style={{ gap: 2 }}>
            <button
              type="button"
              className="btn btn--text btn--sm"
              style={{ padding: '4px 8px', minHeight: 28 }}
              onClick={openNew}
            >
              {t('btn_add_link')}
            </button>
            <button
              type="button"
              className="icon-btn icon-btn--sm"
              style={{ width: 28, height: 28 }}
              aria-label={t(isExpanded ? 'cd_collapse' : 'cd_expand')}
              onClick={() => setIsExpanded((v) => !v)}
            >
              <Icon name={isExpanded ? 'arrow_up' : 'arrow_down'} size={18} />
            </button>
          </div>
        </div>

        {isExpanded && (
          <div style={{ marginTop: 6 }}>
            {links.length === 0 ? (
              <p className="text-xs text-muted" style={{ margin: 0 }}>
                {t('quick_links_empty')}
              </p>
            ) : (
              <div className="chip-scroll">
                {links.map((link) => {
                  const displayTitle =
                    link.title.toLowerCase() === 'portal'
                      ? t('quick_link_portal')
                      : link.title;

                  return (
                    <div key={link.id} className="quick-link-pill">
                      <button
                        type="button"
                        className="quick-link-pill-label"
                        onClick={() => {
                          if (!link.url.trim()) {
                            openEdit(link);
                          } else if (!openHttpsUrl(link.url)) {
                            onInvalidUrl();
                          }
                        }}
                      >
                        <Icon name="link" size={14} style={{ color: 'var(--accent)' }} />
                        <span>{displayTitle}</span>
                      </button>
                      <button
                        type="button"
                        className="quick-link-pill-edit"
                        aria-label={t('cd_edit')}
                        onClick={() => openEdit(link)}
                      >
                        <Icon name="edit" size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {dialogOpen && (
        <AddEditQuickLinkDialog
          initialLink={editingLink}
          onDismiss={() => setDialogOpen(false)}
          onSave={async (title, url) => {
            if (editingLink) {
              await onUpdate({ ...editingLink, title, url });
            } else {
              await onAdd(title, url);
            }
            setDialogOpen(false);
          }}
          onDelete={
            editingLink
              ? async () => {
                  await onDelete(editingLink.id);
                  setDialogOpen(false);
                }
              : undefined
          }
        />
      )}
    </>
  );
}

interface AddEditQuickLinkDialogProps {
  initialLink: QuickLink | null;
  onDismiss: () => void;
  onSave: (title: string, url: string) => Promise<void>;
  onDelete?: () => Promise<void>;
}

function AddEditQuickLinkDialog({
  initialLink,
  onDismiss,
  onSave,
  onDelete,
}: AddEditQuickLinkDialogProps) {
  const { t } = useI18n();
  const defaultPortalLabel = t('quick_link_portal');
  const isDefaultPortal = initialLink?.title.toLowerCase() === 'portal';

  const [title, setTitle] = useState(
    isDefaultPortal ? defaultPortalLabel : initialLink?.title ?? ''
  );
  const [url, setUrl] = useState(initialLink?.url?.trim() ? initialLink.url : 'https://');
  const [saving, setSaving] = useState(false);

  const trimmedUrl = url.trim();
  const isHttps = isValidHttpsUrl(trimmedUrl);
  const showUrlError = trimmedUrl.length > 0 && !trimmedUrl.toLowerCase().startsWith('https://');
  const isValid = title.trim().length > 0 && isHttps;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid || saving) return;
    setSaving(true);
    try {
      const trimmedTitle = title.trim();
      const savedTitle =
        isDefaultPortal && trimmedTitle === defaultPortalLabel ? 'Portal' : trimmedTitle;
      await onSave(savedTitle, trimmedUrl);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      onClick={onDismiss}
    >
      <form
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-header">
          <h2 className="modal-title">
            {t(initialLink ? 'dialog_edit_quick_link' : 'dialog_new_quick_link')}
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
            <span className="field-label">{t('label_link_title_required')}</span>
            <input
              type="text"
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('placeholder_link_title')}
              autoFocus
            />
          </label>

          <label className="field">
            <span className="field-label">{t('label_link_url_required')}</span>
            <input
              type="url"
              className={`input ${showUrlError || (!isHttps && trimmedUrl !== 'https://') ? 'error' : ''}`}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={t('placeholder_link_url')}
            />
            {!trimmedUrl.toLowerCase().startsWith('https://') && (
              <span className="field-error">{t('error_https_full')}</span>
            )}
          </label>
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
          <div>
            {onDelete && (
              <button
                type="button"
                className="btn btn--text"
                style={{ color: 'var(--error)' }}
                onClick={onDelete}
              >
                {t('btn_delete')}
              </button>
            )}
          </div>
          <div className="row">
            <button type="button" className="btn btn--text" onClick={onDismiss}>
              {t('btn_cancel')}
            </button>
            <button type="submit" className="btn btn--primary" disabled={!isValid || saving}>
              {t('btn_save')}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
