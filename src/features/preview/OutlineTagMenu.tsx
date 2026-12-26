// The name tag of the selected element on the canvas, as a button: clicking it stacks the elements around the selection
// above it, outermost at the top, each drawn as a name tag of its own, and picking one selects it.
//
// The stack is the shared Menu, so its keyboard, its dismissal and its scrolling (a page may nest any number of
// elements) are the app's own. The tag itself is the stack's bottom, so the path reads down to the selection; where the
// canvas has no room above the tag, the stack opens below it in the same order.
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { assert } from '../../../shared/core/assert';
import { tellCanvas } from '../../editor/canvasQuery';
import { useTranslate } from '../../lib/i18n/useTranslate';
import Menu, { useMenuTrigger, type MenuItem } from '../../ui/Menu';
import './outlineTagMenu.css';

export interface OutlineTagRow {
  readonly id: string;
  readonly label: string;
  readonly icon: ReactNode;
  /** The color of the outline the row stands for. */
  readonly tone: 'component' | 'map' | 'element';
}

interface OutlineTagMenuProps {
  /** The selection's own name, as its tag shows it. */
  readonly name: string;
  readonly icon: ReactNode;
  /** The elements around the selection, outermost first. */
  readonly rows: readonly OutlineTagRow[];
  /** The outline's top left corner in the overlay, in screen pixels: the stack closes once the page moves away from it. */
  readonly corner: { readonly x: number; readonly y: number };
  readonly scale: number;
  readonly onPick: (id: string) => void;
}

// A tag's height: moved further than this, the stack no longer sits on the tag it grew from.
const CORNER_DRIFT_PX_MAX = 18;
// Each row is as wide as its name; the menu only needs some width to be placed before it is measured.
const STACK_WIDTH_PX_MIN = 24;

export function OutlineTagMenu({ name, icon, rows, corner, scale, onPick }: OutlineTagMenuProps) {
  const translate = useTranslate();
  const { open, anchor, ref, toggle, close } = useMenuTrigger();
  useCloseOnDrift({ corner, open, close });
  useWheelToCanvas(anchor, scale);
  assert(rows.length > 0, 'OutlineTagMenu: there is a parent to pick');
  const entries = rows.map((row): MenuItem => ({
    kind: 'item',
    id: row.id,
    label: row.label,
    icon: <span className={`outline-tag-icon ${row.tone}`}>{row.icon}</span>,
    onSelect: () => onPick(row.id),
  }));
  return (
    <>
      <button
        ref={ref}
        type="button"
        className="node-outline-pick"
        aria-haspopup="menu"
        aria-expanded={open}
        data-tooltip={translate('preview.overlay.pickParent')}
        onPointerDown={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          toggle();
        }}
      >
        {icon}
        {name}
      </button>
      <Menu
        open={open}
        anchor={anchor}
        entries={entries}
        label={translate('preview.overlay.pickParent')}
        onClose={close}
        placement="stacked-start"
        boundary={anchor?.closest<HTMLElement>('.preview-overlay-layer') ?? undefined}
        widthPxMin={STACK_WIDTH_PX_MIN}
        className="outline-tag-menu"
      />
    </>
  );
}

// The canvas scrolls inside its own frame, which no scroll listener of the editor hears: the outline moving says it did.
function useCloseOnDrift({ corner, open, close }: Pick<OutlineTagMenuProps, 'corner'> & { readonly open: boolean; readonly close: () => void }): void {
  const opened = useRef<OutlineTagMenuProps['corner'] | undefined>(undefined);
  const { x, y } = corner;
  useEffect(() => {
    if (!open) {
      opened.current = undefined;
      return;
    }
    opened.current ??= { x, y };
    if (Math.max(Math.abs(opened.current.x - x), Math.abs(opened.current.y - y)) >= CORNER_DRIFT_PX_MAX) {
      close();
    }
  }, [open, close, x, y]);
}

// The tag takes the pointer, so a wheel over it is handed to the page under it (frameAppScroll.ts), as if it were not there.
function useWheelToCanvas(tag: HTMLElement | undefined, scale: number): void {
  useEffect(() => {
    if (tag === undefined) {
      return undefined;
    }
    assert(scale > 0, 'useWheelToCanvas: the canvas scale is positive');
    const onWheel = (event: WheelEvent): void => {
      const layer = tag.closest('.preview-overlay-layer');
      if (layer === null) {
        return;
      }
      event.preventDefault();
      const origin = layer.getBoundingClientRect();
      const { deltaX, deltaY, deltaMode, ctrlKey, shiftKey, altKey, metaKey } = event;
      const point = { x: (event.clientX - origin.left) / scale, y: (event.clientY - origin.top) / scale };
      tellCanvas({ type: 'avb:app-wheel', ...point, deltaX, deltaY, deltaMode, ctrlKey, shiftKey, altKey, metaKey });
    };
    // Native and not passive: React's own wheel listener may not prevent the editor's zoom.
    tag.addEventListener('wheel', onWheel, { passive: false });
    return () => tag.removeEventListener('wheel', onWheel);
  }, [tag, scale]);
}
