// A selection may name one variable of its group, as a press on a sample in the style guide does. The sheet then scrolls
// to that variable and marks it for a moment.
import { useEffect, useRef } from 'react';
import type { VariableSelection } from '../../ipc/variablesBridge';

// The guide's window floats over the sheet, so the middle of the sheet may be behind it: then the foot or the top is used.
const PLACES = ['center', 'end', 'start', 'center'] as const;
const MARK_MS = 1600;

/** `selected` is undefined until the sheet has the group; `clearQuery` takes away a search that could hide the variable. */
export function useRevealedVariable(selected: VariableSelection | undefined, clearQuery: () => void): void {
  // Each selection is shown once: a later read of the file must not pull the sheet back to it.
  const waiting = useRef<VariableSelection | undefined>(undefined);
  useEffect(() => {
    waiting.current = selected?.name === undefined ? undefined : selected;
    if (waiting.current !== undefined) {
      clearQuery();
    }
  }, [selected, clearQuery]);
  // After every render, because the variable's row can arrive with a later read, or with the search cleared above.
  useEffect(() => {
    const name = waiting.current?.name;
    if (name === undefined) {
      return;
    }
    const row = [...document.querySelectorAll<HTMLElement>('.vars-view [data-variable]')]
      .find((element) => element.dataset['variable'] === name)
      ?.closest('.vars-cell-host');
    if (row !== null && row !== undefined) {
      waiting.current = undefined;
      scrollClear(row);
      row.animate([{ outline: '2px solid var(--accent)' }, { outline: '2px solid transparent' }], { duration: MARK_MS, easing: 'ease-in' });
    }
  });
}

function scrollClear(row: Element): void {
  for (const block of PLACES) {
    row.scrollIntoView({ block, inline: 'nearest' });
    const { left, top, width, height } = row.getBoundingClientRect();
    if (row.contains(document.elementFromPoint(left + width / 2, top + height / 2))) {
      return;
    }
  }
}
