import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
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
  const prevExpandedRef = useRef(isExpanded);
  const lastMeasuredHeightRef = useRef<number | null>(null);

  useEffect(() => {
    setHasOverflow(false);
  }, [depsKey]);

  // Smooth 220ms height transition (parity with Android animateContentSize(tween(220)))
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const prevExpanded = prevExpandedRef.current;
    prevExpandedRef.current = isExpanded;

    if (prevExpanded === isExpanded) {
      lastMeasuredHeightRef.current = el.getBoundingClientRect().height;
      return;
    }

    const startHeight = lastMeasuredHeightRef.current;
    if (startHeight === null || startHeight <= 0) {
      lastMeasuredHeightRef.current = el.getBoundingClientRect().height;
      return;
    }

    el.style.height = 'auto';
    const endHeight = el.getBoundingClientRect().height;
    lastMeasuredHeightRef.current = endHeight;

    if (Math.abs(endHeight - startHeight) < 2) return;

    const prevOverflow = el.style.overflow;
    el.style.overflow = 'hidden';
    el.style.height = `${startHeight}px`;
    el.style.transition = 'none';
    // Force reflow
    void el.offsetHeight;

    el.style.transition = 'height 220ms cubic-bezier(0.2, 0, 0, 1)';
    el.style.height = `${endHeight}px`;

    const cleanup = () => {
      el.style.height = '';
      el.style.transition = '';
      el.style.overflow = prevOverflow;
      el.removeEventListener('transitionend', onEnd);
    };
    const onEnd = (ev: TransitionEvent) => {
      if (ev.target === el && ev.propertyName === 'height') {
        cleanup();
      }
    };
    el.addEventListener('transitionend', onEnd);
    const fallbackTimer = window.setTimeout(cleanup, 260);

    return () => {
      window.clearTimeout(fallbackTimer);
      cleanup();
    };
  }, [isExpanded]);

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
      lastMeasuredHeightRef.current = el.getBoundingClientRect().height;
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
