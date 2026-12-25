// The CSS code section for a style attribute written as code (useInlineTarget.ts):
// which branch the panel's controls edit, where the edit is written, and that branch's
// declarations, read-only as the rule's code is (QueryForms.tsx CssRuleCode).
// `${maxWidth}` shows as an atomic `{maxWidth}` token.

import { useTranslate, useTranslateRef } from '../../../lib/i18n/useTranslate';
import { useMemo, type ReactNode } from 'react';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { RangeSetBuilder, type Extension } from '@codemirror/state';
import Dropdown from '../../../ui/Dropdown';
import { assert } from '../../../../shared/core/assert';
import { CodeEditor } from '../components/CssCodeEditor';
import { STYLE_BLOCK_PREFIX, STYLE_BLOCK_SUFFIX, displayStyleDeclarations, interpolationRanges, type StyleBranch } from '../model/inlineBranches';

export interface InlineBranchView {
  readonly branches: readonly StyleBranch[];
  readonly selected: StyleBranch;
  readonly onSelect: (key: string) => void;
  /** `Edits Heading.astro · all instances`, when the style lives in a component. */
  readonly writesTo: string | undefined;
}

/** The branch picker, for the CSS code section's header. */
export function InlineBranchPicker({ view, busy }: { readonly view: InlineBranchView; readonly busy: boolean }): ReactNode {
  const translate = useTranslate();
  const translateRef = useTranslateRef();
  if (view.branches.length < 2) {
    return undefined;
  }
  return (
    <Dropdown
      className="embed-editor_inline-branch"
      ariaLabel={translate('styleModel.embed.branch.pickerLabel')}
      disabled={busy}
      value={view.selected.key}
      options={view.branches.map((branch) => ({
        value: branch.key,
        label: translate('styleModel.embed.branch.editing', { branch: translateRef(branch.labelRef) }),
      }))}
      onChange={view.onSelect}
    />
  );
}

/** The picked branch's declarations, to read and copy. The panel's controls edit the same branch. */
export function InlineBranchCode({ view }: { readonly view: InlineBranchView }): ReactNode {
  const translate = useTranslate();
  const translateRef = useTranslateRef();
  // The branch's text inside `element.style { … }`, as dev tools show an element's inline style.
  const source = `${STYLE_BLOCK_PREFIX}${displayStyleDeclarations(view.selected.body)}${STYLE_BLOCK_SUFFIX}`;
  const extensions = useMemo(() => [interpolationTokens()], []);
  return (
    <>
      {view.writesTo === undefined ? undefined : <p className="embed-editor_inline-writes-to">{view.writesTo}</p>}
      <CodeEditor
        key={view.selected.key}
        value={source}
        language="css"
        readOnly
        ariaLabel={translate('styleModel.embed.branch.declarations', { branch: translateRef(view.selected.labelRef) })}
        variables={{ kind: 'declarations' }}
        minHeight="64px"
        lineOverflow="wrap"
        extensions={extensions}
        lockedEdges={{ prefixLength: STYLE_BLOCK_PREFIX.length, suffixLength: STYLE_BLOCK_SUFFIX.length }}
        className="embed-editor_css-code-editor"
      />
    </>
  );
}

// `{maxWidth}`, drawn over `${maxWidth}` in the text.
class InterpolationWidget extends WidgetType {
  constructor(private readonly code: string) {
    super();
  }
  override eq(other: InterpolationWidget): boolean {
    return other.code === this.code;
  }
  override toDOM(): HTMLElement {
    const token = document.createElement('span');
    token.className = 'embed-editor_inline-token';
    token.textContent = `{${this.code}}`;
    token.dataset['tooltip'] = `${this.code}, from the component’s props`;
    return token;
  }
  override ignoreEvent(): boolean {
    return false;
  }
}

function tokenDecorations(text: string): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  for (const range of interpolationRanges(text)) {
    assert(range.to > range.from, 'tokenDecorations: a token has text');
    const code = text.slice(range.from + 2, range.to - 1).trim();
    builder.add(range.from, range.to, Decoration.replace({ widget: new InterpolationWidget(code) }));
  }
  return builder.finish();
}

/** Each `${…}` as one atomic token: drawn as `{name}` and selected whole. */
export function interpolationTokens(): Extension {
  const decorations = EditorView.decorations.of((view) => tokenDecorations(view.state.doc.toString()));
  const atomic = EditorView.atomicRanges.of((view) => tokenDecorations(view.state.doc.toString()));
  return [decorations, atomic];
}
