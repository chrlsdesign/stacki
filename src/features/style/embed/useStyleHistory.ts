// The style card's side of undoing from inside a field (styleFieldHistory.ts): it sees every write the
// fields make, so it can drop the ones an unedited field would make, tell whether a commit changed the
// picked rule, and hold the app's undo until the step it is to take back has been recorded.

import { useMemo, useRef } from 'react';
import type { MutableRefObject } from 'react';
import type { HistoryStep } from '../../../../shared/properties/keyPress';
import { getHost } from '../model/host';
import type { ResolvedStyle } from '../model/resolved';
import type { StyleHistory } from '../styleFieldHistory';
import type { LiveSetProp, SetProp, WriteSettle } from './EditorBasics';
import type { SettlingClear } from './useOptimisticEdits';

interface CardWrites {
  readonly setProp: SetProp;
  readonly clearProp: SettlingClear;
  readonly liveSetProp: LiveSetProp;
}

interface WriteLog {
  /** `dropped` while a field that was only looked at finishes. */
  mode: 'passed' | 'dropped';
  /** Whether a write that changes the picked rule was asked for since the last commit began. */
  wrote: boolean;
  /** The app's steps asked for from a field, taken in turn. */
  steps: Promise<void>;
  /** Saves under way. Each leaves when it settles, so this holds no more than the edits in flight. */
  readonly saves: Set<Promise<unknown>>;
}

export function useStyleHistory(card: CardWrites, resolved: ResolvedStyle): { readonly history: StyleHistory | undefined; readonly writes: CardWrites } {
  const logRef = useRef<WriteLog>({ mode: 'passed', wrote: false, steps: Promise.resolve(), saves: new Set() });

  const noted = (settled: WriteSettle): WriteSettle => {
    if (settled instanceof Promise) {
      const { saves } = logRef.current;
      saves.add(settled);
      const forget = (): void => void saves.delete(settled);
      settled.then(forget, forget); // A failed save reports itself where it is awaited.
    }
    return settled;
  };

  const writes: CardWrites = {
    setProp: (prop, value, important) => {
      if (logRef.current.mode === 'dropped') {
        return undefined;
      }
      logRef.current.wrote = true;
      return noted(card.setProp(prop, value, important));
    },
    clearProp: (prop) => {
      if (logRef.current.mode === 'dropped') {
        return undefined;
      }
      const names = typeof prop === 'string' ? [prop] : prop;
      if (names.some((name) => resolved.props.get(name)?.source === 'selected')) {
        logRef.current.wrote = true;
      }
      return noted(card.clearProp(prop));
    },
    liveSetProp: (prop, value, important) => {
      if (logRef.current.mode === 'passed') {
        card.liveSetProp(prop, value, important);
      }
    },
  };

  const history = useMemo<StyleHistory>(() => historyOver(logRef), []);
  return { history: getHost().stepHistory === undefined ? undefined : history, writes };
}

function historyOver(logRef: MutableRefObject<WriteLog>): StyleHistory {
  return {
    commit: (run) => {
      logRef.current.wrote = false;
      run();
      return logRef.current.wrote ? 'wrote' : 'nothing';
    },
    withoutWrites: (run) => {
      const before = logRef.current.mode;
      logRef.current.mode = 'dropped';
      try {
        run();
      } finally {
        logRef.current.mode = before;
      }
    },
    step: (step: HistoryStep) => {
      const taken = logRef.current.steps.then(async () => {
        // A stylesheet's step is recorded once its file is written; undoing sooner takes the step before it.
        await Promise.allSettled([...logRef.current.saves]);
        await getHost().stepHistory?.(step);
      });
      // The next press still runs after one that failed, which stays loud as `taken`.
      logRef.current.steps = taken.catch(() => undefined);
    },
  };
}
