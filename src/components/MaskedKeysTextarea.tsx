import { useMemo } from 'react';

interface MaskedKeysTextareaProps {
  id: string;
  value: string;
  visible: boolean;
  placeholder: string;
  rows?: number;
  onChange: (value: string) => void;
  onRequestReveal?: () => void;
}

/**
 * Multiline textarea for Gemini API keys that preserves newlines when masked.
 * Uses CSS `-webkit-text-security: disc` on Chromium/Safari/iOS, and falls back
 * safely on Firefox without stripping newlines from multi-line key lists.
 */
export function MaskedKeysTextarea({
  id,
  value,
  visible,
  placeholder,
  rows = 3,
  onChange,
  onRequestReveal,
}: MaskedKeysTextareaProps) {
  const supportsTextSecurity = useMemo(() => {
    try {
      return (
        typeof CSS !== 'undefined' &&
        typeof CSS.supports === 'function' &&
        CSS.supports('-webkit-text-security', 'disc')
      );
    } catch {
      return false;
    }
  }, []);

  if (visible || supportsTextSecurity) {
    return (
      <textarea
        id={id}
        className={`textarea${visible ? '' : ' textarea--masked'}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={rows}
        autoComplete="off"
        spellCheck={false}
      />
    );
  }

  // Fallback for browsers without `-webkit-text-security` (e.g. Firefox)
  if (!value.includes('\n')) {
    return (
      <input
        id={id}
        type="password"
        className="input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
      />
    );
  }

  return (
    <textarea
      id={id}
      className="textarea"
      value={value.replace(/[^\r\n]/g, '•')}
      readOnly
      onClick={() => onRequestReveal?.()}
      placeholder={placeholder}
      rows={rows}
      autoComplete="off"
      spellCheck={false}
    />
  );
}
