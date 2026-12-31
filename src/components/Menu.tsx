import { useEffect, useRef, type ReactNode } from 'react';

interface MenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
  children: ReactNode;
  align?: 'left' | 'right';
  width?: number;
  className?: string;
}

/**
 * Small anchored popover. The trigger lives inside the wrapper so clicking it toggles
 * cleanly while outside pointer events and Escape close the menu.
 */
export function Menu({ open, onOpenChange, trigger, children, align = 'right', width, className = '' }: MenuProps) {
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) onOpenChange(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onOpenChange(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onOpenChange]);

  return (
    <div className={`menu-wrap ${className}`} ref={wrapRef}>
      {trigger}
      {open && (
        <div
          className={`popover popover-${align}`}
          role="menu"
          style={width ? { width: `${width}px` } : undefined}
        >
          {children}
        </div>
      )}
    </div>
  );
}
