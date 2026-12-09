import React, { useRef, useState } from 'react';
import type { MainNavTab } from '../../context/AppContext';
import { cx } from './index';

export interface FloatingNavItem {
  id: MainNavTab;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

export function FloatingNav({
  items,
  activeId,
  onSelect,
  ariaLabel,
}: {
  items: FloatingNavItem[];
  activeId: MainNavTab;
  onSelect: (id: MainNavTab) => void;
  ariaLabel: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const committedRef = useRef(false);

  const activeIndex = Math.max(
    0,
    items.findIndex((i) => i.id === activeId)
  );
  const displayIndex = dragIndex ?? activeIndex;

  const resolveIndexFromClientX = (clientX: number): number => {
    const el = containerRef.current;
    if (!el || items.length === 0) return activeIndex;
    const rect = el.getBoundingClientRect();
    const relX = Math.max(0, Math.min(rect.width - 1, clientX - rect.left));
    const slotW = rect.width / items.length;
    return Math.max(0, Math.min(items.length - 1, Math.floor(relX / slotW)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    committedRef.current = false;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDragIndex(resolveIndexFromClientX(e.clientX));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragIndex === null) return;
    setDragIndex(resolveIndexFromClientX(e.clientX));
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    if (dragIndex === null) return;
    const targetIdx = resolveIndexFromClientX(e.clientX);
    setDragIndex(null);
    if (!cancelled && !committedRef.current && items[targetIdx]) {
      committedRef.current = true;
      if (items[targetIdx].id !== activeId) {
        onSelect(items[targetIdx].id);
      }
    }
  };

  return (
    <nav
      aria-label={ariaLabel}
      className="pointer-events-none fixed inset-x-0 z-30 flex justify-center px-3 lg:hidden"
      style={{ bottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
    >
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => handlePointerEnd(e, false)}
        onPointerCancel={(e) => handlePointerEnd(e, true)}
        className="pointer-events-auto flex touch-none items-center gap-1 rounded-full border border-line bg-surface/95 p-1.5 shadow-xl backdrop-blur-md"
      >
        {items.map((item, idx) => {
          const Icon = item.icon;
          const isSelected = idx === displayIndex;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={item.id === activeId ? 'page' : undefined}
              aria-label={item.label}
              onClick={() => {
                if (!committedRef.current && item.id !== activeId) {
                  onSelect(item.id);
                }
              }}
              className={cx(
                'press flex h-11 items-center justify-center rounded-full transition-all duration-200',
                isSelected
                  ? 'gap-1.5 bg-primary px-4 text-primary-on shadow-sm'
                  : 'w-11 text-ink-2 hover:text-ink'
              )}
            >
              <Icon
                className="h-5 w-5 shrink-0"
                strokeWidth={isSelected ? 2.25 : 1.75}
                aria-hidden
              />
              {isSelected && (
                <span className="whitespace-nowrap text-xs font-semibold">
                  {item.label}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
