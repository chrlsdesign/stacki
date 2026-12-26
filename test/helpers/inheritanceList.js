// The Style panel's "Inheriting N selectors" list, for tests in JSDOM: what it holds, what is
// being styled, and picking a row, which is how a selector is chosen (InheritanceMenu.tsx).
// `act` is the test's own, so each press settles the way its other presses do.

const ROWS = '.embed-editor_inheritance .embed-editor_pieces';

/** The selector being styled, '' for none. */
const activeSelector = (container) => container.querySelector('.embed-editor_selectors')?.dataset.activeSelector ?? '';

/** Whether the panel is still waiting for the element's own selectors. */
const inheritancePending = (container) => container.querySelector('.embed-editor_selector-chips.is-placeholder') !== null;

/** The button that opens the list. */
const inheritingButton = (container) => {
  const button = container.querySelector('button.embed-editor_inheriting');
  if (button === null) {
    throw new Error('inheritanceList: the panel draws no Inheriting button');
  }
  return button;
};

const isOpen = (container) => inheritingButton(container).getAttribute('aria-expanded') === 'true';

/** The open list's row for a selector: the button a press picks it with. */
function inheritanceRow(container, selector) {
  const rows = [...container.ownerDocument.querySelectorAll(ROWS)];
  const row = rows.find((candidate) => candidate.dataset.selector === selector);
  if (row === undefined) {
    throw new Error(`inheritanceRow: no row for ${selector}; the list has ${rows.map((each) => each.dataset.selector).join(', ')}`);
  }
  return row.closest('button');
}

/** Reads the open list with `read`, then leaves the panel as it was. */
async function withInheritance(container, act, read) {
  const wasOpen = isOpen(container);
  if (!wasOpen) {
    await act(async () => inheritingButton(container).click());
  }
  const answer = await read([...container.ownerDocument.querySelectorAll(ROWS)]);
  if (!wasOpen && isOpen(container)) {
    await act(async () => inheritingButton(container).click());
  }
  return answer;
}

/** Every selector the list offers, in order; `styled` leaves out those with no styles yet. */
const listedSelectors = (container, act) => withInheritance(container, act, (rows) => rows.map((row) => row.dataset.selector));
const styledSelectors = (container, act) =>
  withInheritance(container, act, (rows) => rows.filter((row) => !row.classList.contains('is-pending')).map((row) => row.dataset.selector));

/** Picks what to style, as a person does. */
async function pickSelector(container, act, selector) {
  await withInheritance(container, act, () => act(async () => inheritanceRow(container, selector).click()));
}

module.exports = { activeSelector, inheritancePending, inheritingButton, inheritanceRow, withInheritance, listedSelectors, styledSelectors, pickSelector };
