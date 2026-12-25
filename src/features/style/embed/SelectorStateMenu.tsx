// The States menu at the end of the selector box, as in Webflow: None, Hover, Active
// (pressed), Focused, Focused (keyboard). Picking one edits the picked selector for that
// state; the button names the state being edited, in green, so it is never a surprise
// that a change shows only on hover.

import type { ReactNode } from 'react';
import type { MessageKey } from '../../../../shared/properties/i18n/messageRef';
import { useTranslate } from '../../../lib/i18n/useTranslate';
import { ChevronDownIcon } from '../../../ui/Icons';
import Menu, { useMenuTrigger, type MenuEntry } from '../../../ui/Menu';
import { hasSwitchableState, selectorStateOf, SELECTOR_STATES, withSelectorState, type SelectorState } from '../model/selectorState';

const STATE_LABEL_KEY: Readonly<Record<SelectorState, MessageKey>> = {
  '': 'styleModel.embed.picker.state.none',
  ':hover': 'styleModel.embed.picker.state.hover',
  ':active': 'styleModel.embed.picker.state.active',
  ':focus': 'styleModel.embed.picker.state.focus',
  ':focus-visible': 'styleModel.embed.picker.state.focusVisible',
};

export function SelectorStateMenu({
  activeSelector,
  busy,
  onSelect,
}: {
  readonly activeSelector: string;
  readonly busy: boolean;
  readonly onSelect: (selector: string) => void;
}): ReactNode {
  const translate = useTranslate();
  const trigger = useMenuTrigger();
  const usable = hasSwitchableState(activeSelector);
  const current = usable ? selectorStateOf(activeSelector) : '';
  const entries: readonly MenuEntry[] = [
    { kind: 'heading', id: 'states', label: translate('styleModel.embed.picker.state.title') },
    ...SELECTOR_STATES.map((state): MenuEntry => ({
      kind: 'item',
      id: state === '' ? 'none' : state,
      label: translate(STATE_LABEL_KEY[state]),
      checked: state === current,
      onSelect: () => onSelect(withSelectorState(activeSelector, state)),
    })),
  ];
  const title = translate('styleModel.embed.picker.state.title');
  return (
    <>
      <button
        ref={trigger.ref}
        type="button"
        className={`embed-editor_selector-state ${current === '' ? '' : 'is-on'}`}
        // With no selector picked there is nothing to have a state.
        disabled={busy || !usable}
        aria-haspopup="menu"
        aria-expanded={trigger.open}
        aria-label={current === '' ? title : `${title}: ${translate(STATE_LABEL_KEY[current])}`}
        data-tooltip={title}
        onClick={trigger.toggle}
      >
        {current === '' ? undefined : <span className="embed-editor_selector-state-name">{translate(STATE_LABEL_KEY[current])}</span>}
        <ChevronDownIcon size={12} />
      </button>
      <Menu open={trigger.open} anchor={trigger.anchor} entries={entries} label={title} onClose={trigger.close} placement="below-end" widthPxMin={180} />
    </>
  );
}
