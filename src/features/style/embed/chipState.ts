// How a selector reads as a chip or a row of the Inheriting list: its color classes, and what
// its tooltip says beyond the selector itself.
import { ENGLISH_TRANSLATE } from '../../../../shared/properties/i18n/englishTranslator';
import type { Translator } from '../../../../shared/properties/i18n/messageRef';
import type { ClassifiedSelector } from './LayoutRows';

export interface ChipState {
  readonly active: boolean;
  readonly dimmed: boolean;
  /** False where a click on the active chip keeps the pick. */
  readonly deselectable?: boolean;
  /** Whether a click opens a class menu instead. */
  readonly menu?: boolean;
}

export function chipClassName(entry: ClassifiedSelector, state: ChipState): string {
  return `embed-editor_selector-chip ${chipStateClasses(entry, state)}`;
}

/** What colors a selector wherever it is drawn: its kind, whose it is, and whether it is the one styled. */
export function chipStateClasses(entry: ClassifiedSelector, state: ChipState): string {
  return [
    `is-${entry.kind}`,
    state.active && 'is-active',
    entry.selector.pending && 'is-pending',
    entry.selector.inComponentMarkup === true && 'is-component',
    entry.selector.fromInstance === true && 'is-instance',
    entry.global && 'is-global',
    entry.inherited && 'is-inherited',
    state.dimmed && 'is-dimmed',
  ]
    .filter(Boolean)
    .join(' ');
}

/** What a chip says beyond its selector: what a click does, or why it reads as it does. */
export function chipHint(entry: ClassifiedSelector, state: ChipState, translate: Translator = ENGLISH_TRANSLATE): string | undefined {
  if (state.active && state.menu !== true) {
    return state.deselectable === false ? undefined : translate('styleModel.embed.picker.chipDeselect');
  }
  if (state.dimmed) {
    return translate('styleModel.embed.picker.chipOtherQuery');
  }
  // A class the instance passed in says so: it is the page's class, and its rule
  // is written there rather than into the component (model/instanceClasses.ts).
  if (entry.selector.fromInstance === true) {
    return entry.selector.pending ? translate('styleModel.embed.picker.chipInstancePending') : translate('styleModel.embed.picker.chipInstance');
  }
  if (entry.selector.pending) {
    return translate('styleModel.embed.picker.chipPending');
  }
  return state.menu === true ? translate('styleModel.embed.picker.chipMenu') : undefined;
}
