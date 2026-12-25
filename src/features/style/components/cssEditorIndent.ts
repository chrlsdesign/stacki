// How the CSS code editor indents as the author types: Enter inside a rule
// starts the line a tab past the rule's own, and a `}` typed on a line of its
// own moves back to the rule's column. The unit is the one every editor shares
// (codeEditorIndent.ts), and the text the panel shows (cssRuleText.ts) is written
// in it, so a typed line lines up with the lines around it.

import { css } from '@codemirror/lang-css';
import { indentOnInput } from '@codemirror/language';
import type { Extension } from '@codemirror/state';
import { codeIndentExtensions, codeIndentSettings } from '../../../ui/codeEditorIndent';

/** CSS language support plus the indentation rules above. */
export function cssEditorIndentExtensions(): readonly Extension[] {
  return [css(), ...codeIndentExtensions(), indentOnInput()];
}

/**
 * The same language and tab width for text that is only read. Tab is left alone, so it moves on to the next control:
 * the editor's own Tab writes a tab whether or not the text may change.
 */
export function cssReadOnlyExtensions(): readonly Extension[] {
  return [css(), ...codeIndentSettings()];
}
