// The line over the class box, as in Webflow: "Style selector" (or Back, when a parent of the
// combo is being styled) and "Inheriting 3 selectors", which opens the list of everything that
// styles the element, broadest first. Picking a row there is how what to style is chosen.
import type { ReactNode } from 'react';
import { assert } from '../../../../shared/core/assert';
import { useTranslate } from '../../../lib/i18n/useTranslate';
import { ChevronLeftIcon } from '../../../ui/Icons';
import Menu, { useMenuTrigger, type MenuEntry } from '../../../ui/Menu';
import { type ClassBoxInput, stepsWithoutStyles } from '../model/classBox';
import { selectorKey, selectorsMatch, type MatchedSelector } from '../model/resolved';
import { selectorSpecificity } from '../model/selectorParse';
import { type ClassifiedSelector, classifySelector } from './LayoutRows';
import { chipHint, chipStateClasses, type ChipState } from './chipState';
import { SelectorPieces } from './SelectorPieces';

function stepWithoutStyles(text: string): MatchedSelector {
  return {
    text,
    specificity: selectorSpecificity(text),
    state: '',
    simple: true,
    key: selectorKey(text),
    pending: true,
    inContext: true,
    fromComponent: false,
  };
}

/** The list's rows: what styles the element, and the tag and combo steps with no styles yet, by weight among the classes. */
export function inheritanceRows(shown: readonly ClassifiedSelector[], input: ClassBoxInput): readonly ClassifiedSelector[] {
  const rows = [...shown];
  const steps = stepsWithoutStyles(
    input,
    shown.map((entry) => entry.selector.text),
  );
  for (const step of steps) {
    const classCount = selectorSpecificity(step)[1];
    // Before the first row that is made of more classes, so the list still builds up to the whole combo.
    const at = rows.findIndex((entry) => entry.kind !== 'plain' && entry.selector.specificity[1] > classCount);
    rows.splice(at < 0 ? rows.length : at, 0, classifySelector(stepWithoutStyles(step)));
  }
  assert(rows.length === shown.length + steps.length, 'inheritanceRows: every row is kept');
  return rows;
}

export function ClassBoxHeader({
  back,
  rows,
  activeSelector,
  busy,
  onSelect,
}: {
  /** Where Back goes; undefined shows the title instead. */
  readonly back: string | undefined;
  readonly rows: readonly ClassifiedSelector[];
  readonly activeSelector: string;
  readonly busy: boolean;
  readonly onSelect: (selector: string) => void;
}): ReactNode {
  const translate = useTranslate();
  const trigger = useMenuTrigger();
  const heading = translate('styleModel.embed.picker.inheritance');
  // What comes before it in the list is what it inherits; a step with no styles gives it nothing.
  const at = rows.findIndex((entry) => selectorsMatch(entry.selector.text, activeSelector));
  const count = rows.slice(0, at < 0 ? rows.length : at).filter((entry) => entry.selector.pending !== true).length;
  const entries: readonly MenuEntry[] = [
    { kind: 'heading', id: 'inheritance', label: heading },
    ...rows.map((entry): MenuEntry => {
      const { text, display } = entry.selector;
      const state: ChipState = { active: selectorsMatch(text, activeSelector), dimmed: entry.selector.inContext === false, deselectable: false };
      const hint = chipHint(entry, state, translate);
      return {
        kind: 'item',
        id: entry.selector.key,
        label: display ?? text,
        content: <SelectorPieces selector={text} code={display} className={chipStateClasses(entry, state)} />,
        checked: state.active,
        ...(hint === undefined ? {} : { tooltip: hint }),
        onSelect: () => onSelect(text),
      };
    }),
  ];
  return (
    <div className="embed-editor_class-head">
      {back === undefined ? (
        <span className="embed-editor_class-head-title">{translate('styleModel.embed.picker.title')}</span>
      ) : (
        <button type="button" className="embed-editor_class-back" disabled={busy} onClick={() => onSelect(back)}>
          <ChevronLeftIcon size={12} />
          {translate('styleModel.embed.picker.back')}
        </button>
      )}
      {rows.length === 0 ? undefined : (
        <>
          <button
            ref={trigger.ref}
            type="button"
            className="embed-editor_inheriting"
            disabled={busy}
            aria-haspopup="menu"
            aria-expanded={trigger.open}
            onClick={trigger.toggle}
          >
            {count === 0 ? heading : translate('styleModel.embed.picker.inheriting', { count })}
          </button>
          <Menu
            open={trigger.open}
            anchor={trigger.anchor}
            entries={entries}
            label={heading}
            onClose={trigger.close}
            placement="below-end"
            widthPxMin={240}
            className="embed-editor_inheritance"
          />
        </>
      )}
    </div>
  );
}
