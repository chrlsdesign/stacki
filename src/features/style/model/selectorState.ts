// The state a selector is written for, and the same selector for another: `.card` and
// `.card:hover`. The States menu beside the selector chips switches between them, as
// Webflow's does. Pure text: which rule each has is the panel's to find.

/** The states offered, in Webflow's order; '' is the element at rest. */
export const SELECTOR_STATES = ['', ':hover', ':active', ':focus', ':focus-visible'] as const;
export type SelectorState = (typeof SELECTOR_STATES)[number];

// The last compound's trailing states, with any pseudo-element, which must stay last.
const TAIL = /((?::(?:hover|active|focus-visible|focus)(?![\w-]))*)((?:::[\w-]+)?)$/;

/** Whether the menu can switch this selector: one selector, not a list or a nested rule. */
export function hasSwitchableState(selector: string): boolean {
  return selector.trim() !== '' && !/[{},]/.test(selector);
}

/** The offered state `selector` is written for; '' when it is written for none, or for several at once. */
export function selectorStateOf(selector: string): SelectorState {
  const written = TAIL.exec(selector.trim())?.[1] ?? '';
  return SELECTOR_STATES.find((state) => state === written) ?? '';
}

/** `selector` written for `state` instead of the one it has. */
export function withSelectorState(selector: string, state: SelectorState): string {
  return selector.trim().replace(TAIL, (_match, _states, pseudoElement: string) => `${state}${pseudoElement}`);
}
