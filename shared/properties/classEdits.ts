// Renaming and duplicating a class across a project (style:renameClass, style:duplicateClass): the
// wire shapes of the two answers. Main plans and writes the files (electron/properties/classEdits.ts);
// the before and after of each come back, so undo and redo are the selector clean-up's own
// (style:restoreSelectors), which refuses a file that changed since.

import { list, record, text } from '../core/boundary';
import { LIMITS } from '../core/limits';
import { err, ok, type Result } from '../core/result';
import { parseRefusal, type PropertyError } from './propertyErrors';
import { parseSelectorFileChange, type SelectorFileChange } from './selectorUsage';

export interface ClassEditResult {
  readonly changes: readonly SelectorFileChange[];
  /** Files that still hold the old name where nothing says whether it means the class. */
  readonly mentions: readonly string[];
}

export function parseClassEditResult(input: unknown): Result<ClassEditResult, PropertyError> {
  const wire = record(input);
  if (wire['ok'] === false) {
    return err(parseRefusal(wire['error']));
  }
  if (wire['ok'] !== true) {
    throw new Error('Expected a result');
  }
  const value = record(wire['value']);
  return ok({ changes: list(parseSelectorFileChange)(value['changes']), mentions: list(text)(value['mentions']) });
}

/** The classes of the chip being duplicated, `card` or `card` and `is-dark`. */
export function parseClassChain(input: unknown): readonly string[] {
  const names = list(text)(input);
  if (names.length === 0 || names.some((name) => name === '' || name.length > LIMITS.ipcPathCharsMax)) {
    throw new Error('Name the class to duplicate');
  }
  return names;
}
