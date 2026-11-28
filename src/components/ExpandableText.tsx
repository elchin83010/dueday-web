import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nContext';
import { Icon } from './Icons';

export function buildCardContentSignature(...parts: string[]): string {
  return parts.map((p) => `${p.length}:${p}`).join('|');
}

export function useExpandableCardRegistry() {
  const [expandedSignatures, setExpandedSignatures] = useState<Record<string, string>>({});

  const isExpanded = useCallback(
    (key: string, signature: string) => expandedSignatures[key] === signature,
    [expandedSignatures]
  );

  const toggle = useCallback((key: string, signature: string) => {
    setExpandedSignatures((prev) => {
      const next = { ...prev };
      if (next[key] === signature) {
        delete next[key];
      } else {
        next[key] = signature;
      }
      return next;
    });
  }, []);

  return { isExpanded, toggle };
}

export function useCardOverflow(depsKey: string, isExpanded: boolean) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [hasOverflow, setHasOverflow] = useState(false);

  useEffect(() => {
    setHasOverflow(false);
  }, [depsKey]);

  useEffect(() => {
    const el = ref.current;
    if (!el || isExpanded) return;

    const measure = () => {
      const clampedNodes = el.querySelectorAll<HTMLElement>('[data-clamp="true"]');
      let overflowed = false;
      clampedNodes.forEach((node) => {
        if (node.scrollHeight > node.clientHeight + 2) {
          overflowed = true;
        }
      });
      setHasOverflow(overflowed);
    };

    const raf = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(el);
    }

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, [depsKey, isExpanded]);

  return { containerRef: ref, hasOverflow };
}

export function ExpandCollapseButton({
  isExpanded,
  onToggle,
}: {
  isExpanded: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      className="icon-btn icon-btn--sm"
      aria-label={t(isExpanded ? 'cd_collapse' : 'cd_expand')}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
    >
      <Icon name={isExpanded ? 'arrow_up' : 'arrow_down'} size={20} />
    </button>
  );
}
