// The class box's chips: one per class on the element, by name, as Webflow draws them. A
// chip opens its class's menu (rename, duplicate, remove); which selector is styled is chosen
// in the Inheriting list over the box (InheritanceMenu.tsx).
import { useState, type ReactNode, type RefObject } from 'react';
import { CodeInline } from '../../../ui/CodeBlock';
import { ChevronDownIcon } from '../../../ui/Icons';
import Menu, { useMenuTrigger } from '../../../ui/Menu';
import { useTranslate } from '../../../lib/i18n/useTranslate';
import { useHoverTip } from '../components/CssPropertyTip';
import type { ClassBoxChip } from '../model/classBox';
import { getHost } from '../model/host';
import { classMenuEntries, ClassRenameField, withClassRenamed } from './ClassChipMenu';
import { chipClassName, chipHint, type ChipState } from './chipState';
import { InlineStyleChip } from './InlineStyleChip';
import { type ClassifiedSelector, selectorAccessibleLabel } from './LayoutRows';
import { SelectorPieces } from './SelectorPieces';
import type { InlineChip } from './useInlineTarget';

/** A class in the box, with the selector that says whose it is and what styles it. */
export interface BoxChip {
  readonly chip: ClassBoxChip;
  readonly entry: ClassifiedSelector;
}

export interface ClassBoxChipsProps {
  /** The row's element, where a removal finds the neighbouring chip to focus. */
  readonly chipsRef: RefObject<HTMLDivElement>;
  readonly chips: readonly BoxChip[];
  /** What is styled when it is no class of the element (classBox.ts). */
  readonly other: { readonly selector: string; readonly code: string | undefined } | undefined;
  /** The style attribute's chip, last: it outranks every selector. */
  readonly inline: InlineChip | undefined;
  readonly activeSelector: string;
  readonly busy: boolean;
  readonly onSelect: (selector: string) => void;
  /** Shows every style that applies, with none picked; undefined where the pick stays. */
  readonly onShowAll: (() => void) | undefined;
  /** Delete or Backspace on a chip, or Remove in its menu: take the class off the element. */
  readonly onRemove: (entry: ClassifiedSelector) => void;
  readonly children: ReactNode;
}

export function ClassBoxChips(props: ClassBoxChipsProps): ReactNode {
  const { chipsRef, chips, other, inline, busy, children } = props;
  return (
    <div ref={chipsRef} className="embed-editor_selector-chips">
      {chips.map((chip) => (
        <ClassChip key={chip.entry.selector.key} chip={chip.chip} entry={chip.entry} box={props} />
      ))}
      {other === undefined ? undefined : <SelectorPieces selector={other.selector} code={other.code} className="is-active" />}
      {inline === undefined ? undefined : <InlineStyleChip chip={inline} busy={busy} />}
      <div className="embed-editor_selector-caret-slot">{children}</div>
    </div>
  );
}

// One class. A chip whose name the box cuts off shows it whole in the app's tooltip after the
// panel's usual rest (useHoverTip, which also drops it on a press, a key, a scroll or the
// pointer moving off).
function ClassChip({ chip, entry, box }: { readonly chip: ClassBoxChip; readonly entry: ClassifiedSelector; readonly box: ClassBoxChipsProps }): ReactNode {
  const translate = useTranslate();
  const { activeSelector, busy, onSelect, onShowAll, onRemove } = box;
  const { name, lit, chain } = chip;
  const state: ChipState = { active: lit, dimmed: false, menu: true };
  const hint = chipHint(entry, state, translate);
  const [truncated, setTruncated] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const menu = useMenuTrigger();
  const { ref, hoverProps, hide, tip } = useHoverTip<HTMLButtonElement>(<ClassChipTip name={name} hint={hint} />);
  // The selector styled follows a class to its new name; a refusal is the host's to say.
  const follow = (to: string): void => onSelect(withClassRenamed(activeSelector, name, to));
  if (renaming) {
    return (
      <ClassRenameField
        name={name}
        onClose={() => setRenaming(false)}
        onRename={(to) => {
          void getHost()
            .renameClass?.(name, to)
            .then((outcome) => {
              if (outcome.tag === 'applied' && lit) {
                follow(to);
              }
            });
        }}
      />
    );
  }
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={chipClassName(entry, state)}
        data-selector-key={entry.selector.key}
        disabled={busy}
        aria-current={lit ? 'true' : undefined}
        aria-haspopup="menu"
        aria-expanded={menu.open}
        aria-label={selectorAccessibleLabel(entry, name)}
        onMouseEnter={(event) => {
          // Measured here: the box's width and the name both change under it. The text's own
          // box is what cuts it (embedEditor.css).
          const text = event.currentTarget.firstElementChild;
          const cut = text !== null && chipTruncated(text);
          setTruncated(cut);
          if (cut) {
            hoverProps.onMouseEnter?.();
          }
        }}
        onMouseLeave={hoverProps.onMouseLeave}
        onClick={() => {
          // Also stops a rest still running: its tip would open over the menu.
          hide();
          menu.toggle();
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Delete' && event.key !== 'Backspace') {
            return;
          }
          // Kept from the app's Delete shortcut, which would delete the element.
          event.preventDefault();
          event.stopPropagation();
          // A held key repeats: the first press removes this chip and moves the focus
          // to its neighbour, which a repeat must not take as well.
          if (event.repeat) {
            return;
          }
          onRemove(entry);
        }}
        data-tooltip={truncated ? undefined : hint}
      >
        <span className="embed-editor_selector-chip-text">
          <bdi dir="ltr">{name}</bdi>
        </span>
        <span className="embed-editor_selector-chip-menu" aria-hidden="true">
          <ChevronDownIcon size={10} />
        </span>
      </button>
      {menu.open ? (
        <Menu
          open={menu.open}
          anchor={ref.current ?? undefined}
          label={translate('styleModel.embed.picker.menu.label', { name })}
          widthPxMin={180}
          onClose={menu.close}
          entries={classMenuEntries(
            {
              onRename: () => {
                // The field takes the chip's place and the menu with it, before the menu could say it closed.
                menu.close();
                setRenaming(true);
              },
              onDuplicate: () => {
                void getHost()
                  .duplicateClass?.(chain)
                  .then((outcome) => {
                    if (outcome.tag === 'applied' && lit) {
                      follow(outcome.name);
                    }
                  });
              },
              onRemove: () => onRemove(entry),
              onShowAll,
            },
            translate,
          )}
        />
      ) : undefined}
      {tip}
    </>
  );
}

/** Whether a chip's text runs past its box, where the ellipsis cuts it. */
export function chipTruncated(text: Pick<Element, 'scrollWidth' | 'clientWidth'>): boolean {
  return text.scrollWidth > text.clientWidth;
}

// The whole name, and what a click does on a line of its own.
function ClassChipTip({ name, hint }: { readonly name: string; readonly hint: string | undefined }): ReactNode {
  return (
    <>
      <CodeInline text={name} className="embed-editor_selector-tip-code" />
      {hint === undefined ? undefined : <div className="u-prop-tip-note">{hint}</div>}
    </>
  );
}
