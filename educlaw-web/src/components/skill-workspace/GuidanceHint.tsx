import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import {
  isGuidanceHintSuppressed,
  setGuidanceHintSuppressed,
} from './guidance-hint-preferences';

type Props = {
  phase: string;
  title: string;
  description: string;
  targetRef: RefObject<HTMLElement | null>;
  cardRef: RefObject<HTMLDivElement | null>;
  focusTarget: boolean;
  onClose: (restoreFocus: boolean) => void;
};

type Position = {
  target: { left: number; top: number; width: number; height: number };
  card: { left: number; top: number; width: number };
};

export function GuidanceHint({
  phase,
  title,
  description,
  targetRef,
  cardRef,
  focusTarget,
  onClose,
}: Props) {
  const [position, setPosition] = useState<Position | null>(null);
  const [suppressed, setSuppressed] = useState(() =>
    isGuidanceHintSuppressed(phase),
  );

  useLayoutEffect(() => {
    const target = targetRef.current;
    const card = cardRef.current;
    if (!target || !card) return;
    let frame = 0;
    let previousPosition = '';
    const update = () => {
      const rect = target.getBoundingClientRect();
      const width = Math.min(328, window.innerWidth - 32);
      const height = card.getBoundingClientRect().height;
      const below = rect.bottom + 12;
      const top =
        below + height <= window.innerHeight - 16
          ? below
          : Math.max(16, rect.top - height - 12);
      const nextPosition = {
        target: {
          left: rect.left - 5,
          top: rect.top - 5,
          width: rect.width + 10,
          height: rect.height + 10,
        },
        card: {
          left: Math.max(
            16,
            Math.min(rect.left, window.innerWidth - width - 16),
          ),
          top,
          width,
        },
      };
      const serializedPosition = JSON.stringify(nextPosition);
      if (serializedPosition !== previousPosition) {
        previousPosition = serializedPosition;
        setPosition(nextPosition);
      }
      frame = window.requestAnimationFrame(update);
    };
    update();
    return () => window.cancelAnimationFrame(frame);
  }, [targetRef, cardRef]);

  useEffect(() => {
    const focusElement = focusTarget ? targetRef.current : cardRef.current;
    focusElement?.focus({ preventScroll: true });
    const outside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !cardRef.current?.contains(event.target)
      )
        onClose(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onClose(true);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [onClose, cardRef, targetRef, focusTarget]);

  return createPortal(
    <div className="skill-guidance-hint-layer">
      {position && (
        <div
          className="skill-guidance-highlight is-dimmed"
          style={position.target}
          aria-hidden="true"
        />
      )}
      <div
        ref={cardRef}
        className="skill-guidance-hint"
        role="dialog"
        aria-label={title}
        tabIndex={-1}
        style={position ? position.card : { visibility: 'hidden' }}
      >
        <h2>{title}</h2>
        <p>{description}</p>
        <label>
          <input
            type="checkbox"
            checked={suppressed}
            onChange={(event) => {
              setSuppressed(event.target.checked);
              setGuidanceHintSuppressed(phase, event.target.checked);
            }}
          />
          此方式以后不再提示
        </label>
        <button type="button" onClick={() => onClose(true)}>
          知道了
        </button>
      </div>
    </div>,
    document.body,
  );
}
