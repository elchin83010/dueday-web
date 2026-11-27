import { useEffect } from 'react';

export interface SnackbarMessage {
  id: number;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

interface SnackbarProps {
  message: SnackbarMessage | null;
  onClose: () => void;
}

export function Snackbar({ message, onClose }: SnackbarProps) {
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(onClose, message.durationMs ?? 4500);
    return () => window.clearTimeout(timer);
  }, [message, onClose]);

  if (!message) return null;

  return (
    <div className="snackbar" role="status" aria-live="polite">
      <span className="flex-1">{message.text}</span>
      {message.actionLabel && message.onAction && (
        <button
          type="button"
          className="snackbar-action"
          onClick={() => {
            message.onAction?.();
            onClose();
          }}
        >
          {message.actionLabel}
        </button>
      )}
    </div>
  );
}
