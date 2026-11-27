import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nContext';
import { Icon } from './Icons';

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
      if (overflowed) {
        setHasOverflow(true);
      }
    };

    const raf = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', measure);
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
