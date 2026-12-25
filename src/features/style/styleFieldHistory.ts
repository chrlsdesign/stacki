// ⌘Z and ⇧⌘Z while the caret is in a Style panel value field.
//
// Undoing the letters typed into the field is the wrong undo there. A width typed over the 300px
// another rule gives came back as the text `300px`, and leaving the field then wrote that text into
// the picked class: a width nobody set. So in the style card the shortcut takes the style's own step.
// The field's edit is finished as leaving it would (one step in the app's history), and the app's undo
// or redo runs once that step exists. The caret stays in the field, which then follows the model.
//
// The card provides the two things a field cannot do alone (StyleHistoryContext, made by
// embed/useStyleHistory.ts). A field outside it (the variables sheet, the large value editor) keeps
// the history of its own typing.

import { createContext, useContext, useRef } from 'react';
import type { HistoryStep } from '../../../shared/properties/keyPress';

export interface StyleHistory {
  /** Runs a field's commit; answers whether it asked for a write that changes the picked rule. */
  readonly commit: (run: () => void) => 'wrote' | 'nothing';
  /** Runs a field's commit with every write of the card dropped: the field was only looked at. */
  readonly withoutWrites: (run: () => void) => void;
  /** Takes one step of the app's history, after the writes already under way have recorded theirs. */
  readonly step: (step: HistoryStep) => void;
}

/** Undefined outside a style card, and where the host offers no history. */
export const StyleHistoryContext = createContext<StyleHistory | undefined>(undefined);

/** What a session does to the input it follows. */
export interface FieldInput {
  /** Start holding the draft (its focus handler). */
  readonly hold: () => void;
  /** Stop holding the draft, which most fields write as they do (its blur handler). */
  readonly release: () => void;
  /** Put `text` in the draft. */
  readonly show: (text: string) => void;
}

export interface FieldSession {
  /** The person changed the text, which was `before`. */
  readonly edited: (before: string) => void;
  /** The focus left the field, whose own commit is `finish`. */
  readonly left: (finish: () => void) => void;
  /** Undo or redo from inside the field; undefined where the field undoes its own typing. */
  readonly step: ((step: HistoryStep, finish: () => void) => void) | undefined;
}

// `clean`: focused, or not in use, with nothing typed since. `edited`: typed into, not committed;
// `before` is the text the edit started from. `resting`: focused after an undo, while the field's own
// input believes it was left, so its draft follows what the undo brings back.
type Session = { readonly kind: 'clean' } | { readonly kind: 'edited'; readonly before: string } | { readonly kind: 'resting' };

const CLEAN: Session = { kind: 'clean' };

/** One field's session. `typing: 'own'` is a field that keeps its own history wherever it is drawn. */
export function useFieldSession(field: FieldInput, options: { readonly typing: 'own' | 'style' }): FieldSession {
  const card = useContext(StyleHistoryContext);
  const history = options.typing === 'own' ? undefined : card;
  const session = useRef<Session>(CLEAN);

  const left = (finish: () => void): void => {
    const { kind } = session.current;
    session.current = CLEAN;
    if (kind === 'resting') {
      return; // The input was told already, when the undo finished the edit.
    }
    if (kind === 'clean' && history !== undefined) {
      // Many fields write what they show on every blur. Unedited, that is the value another rule gives.
      history.withoutWrites(finish);
      return;
    }
    finish();
  };

  const step = (direction: HistoryStep, styles: StyleHistory, finish: () => void): void => {
    const held = session.current;
    session.current = { kind: 'resting' };
    switch (held.kind) {
      case 'resting':
        break;
      case 'clean':
        styles.withoutWrites(finish);
        break;
      case 'edited':
        if (styles.commit(finish) === 'nothing') {
          // An emptied field whose value belongs to another rule: no style changed, so there is no step
          // of this edit to take, and the app's last one is somebody else's. Only the text goes back.
          styles.withoutWrites(() => {
            field.hold();
            field.show(held.before);
            field.release();
          });
          return;
        }
        break;
      default: {
        const exhaustive: never = held;
        return exhaustive;
      }
    }
    styles.step(direction);
  };

  return {
    edited: (before) => {
      const held = session.current;
      if (held.kind === 'edited') {
        return;
      }
      if (held.kind === 'resting') {
        field.hold();
      }
      session.current = { kind: 'edited', before };
    },
    left,
    step: history === undefined ? undefined : (direction, finish) => step(direction, history, finish),
  };
}
