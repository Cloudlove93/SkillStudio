import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { LucideIcon } from 'lucide-react';

export type SkillContextMenuItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  destructive?: boolean;
  separatorBefore?: boolean;
  disabled?: boolean;
  title?: string;
};

type Props = {
  x?: number;
  y?: number;
  anchor?: HTMLElement | null;
  className?: string;
  ariaLabel?: string;
  items: SkillContextMenuItem[];
  onSelect: (id: string) => void;
  onClose: () => void;
};

type MenuPositionInput = {
  x: number;
  y: number;
  menuWidth: number;
  menuHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  anchorRect?: Pick<DOMRect, 'top' | 'right' | 'bottom'>;
};

type MenuPosition = {
  left: number;
  top: number;
  maxHeight: number;
};

export function calculateSkillMenuPosition({
  x,
  y,
  menuWidth,
  menuHeight,
  viewportWidth,
  viewportHeight,
  anchorRect,
}: MenuPositionInput) {
  const margin = 8;
  const gap = 4;
  const boundedMenuWidth = Math.min(menuWidth, viewportWidth - margin * 2);
  const preferredLeft = anchorRect ? anchorRect.right - boundedMenuWidth : x;
  const viewportMaxHeight = Math.max(0, viewportHeight - margin * 2);
  const naturalHeight = Math.min(menuHeight, viewportMaxHeight);
  const spaceBelow = anchorRect
    ? Math.max(0, viewportHeight - margin - anchorRect.bottom - gap)
    : Math.max(0, viewportHeight - margin - y);
  const spaceAbove = anchorRect
    ? Math.max(0, anchorRect.top - margin - gap)
    : Math.max(0, y - margin);
  const openAbove = Boolean(
    anchorRect && spaceBelow < naturalHeight && spaceAbove > spaceBelow,
  );
  const maxHeight = anchorRect
    ? Math.min(naturalHeight, openAbove ? spaceAbove : spaceBelow)
    : viewportMaxHeight;
  const renderedHeight = Math.min(naturalHeight, maxHeight);
  const preferredTop = anchorRect
    ? openAbove
      ? anchorRect.top - gap - renderedHeight
      : anchorRect.bottom + gap
    : y;
  return {
    left: Math.max(
      margin,
      Math.min(preferredLeft, viewportWidth - boundedMenuWidth - margin),
    ),
    top: Math.max(
      margin,
      Math.min(preferredTop, viewportHeight - renderedHeight - margin),
    ),
    maxHeight,
  };
}

export function SkillContextMenu({
  x = 0,
  y = 0,
  anchor,
  className,
  ariaLabel = '操作菜单',
  items,
  onSelect,
  onClose,
}: Props) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<MenuPosition | null>(null);

  useLayoutEffect(() => {
    const updatePosition = () => {
      const menu = menuRef.current;
      if (!menu) return;
      if (anchor && !anchor.isConnected) {
        onClose();
        return;
      }
      setPosition(
        calculateSkillMenuPosition({
          x,
          y,
          menuWidth: menu.offsetWidth,
          menuHeight: menu.scrollHeight || menu.offsetHeight,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          anchorRect: anchor?.getBoundingClientRect(),
        }),
      );
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [anchor, onClose, x, y]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || anchor?.contains(target)) return;
      onClose();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
      anchor?.focus();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div
      ref={menuRef}
      className={`skill-context-menu${className ? ` ${className}` : ''}`}
      role="menu"
      aria-label={ariaLabel}
      style={{
        left: position?.left ?? 0,
        top: position?.top ?? 0,
        maxHeight: position?.maxHeight,
        visibility: position ? 'visible' : 'hidden',
        overflowY: 'auto',
      }}
    >
      {items.map(
        ({
          id,
          label,
          icon: Icon,
          destructive,
          separatorBefore,
          disabled,
          title,
        }) => (
          <div
            key={id}
            className={
              separatorBefore ? 'skill-context-menu-separator' : undefined
            }
          >
            <button
              type="button"
              role="menuitem"
              className={destructive ? 'is-destructive' : undefined}
              disabled={disabled}
              title={title}
              onClick={() => onSelect(id)}
            >
              <Icon size={14} aria-hidden="true" />
              <span>{label}</span>
            </button>
          </div>
        ),
      )}
    </div>,
    document.body,
  );
}
