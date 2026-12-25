// What a class chip offers, as Webflow's does: rename the class everywhere it is used,
// duplicate it onto this element, or take it off. The chip itself draws the menu's
// button (SelectorPicker.tsx); renaming happens in the chip's own place.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Translator } from '../../../../shared/properties/i18n/messageRef';
import { isClassName } from '../../../lib/fuzzyRank';
import { useTranslate } from '../../../lib/i18n/useTranslate';
import { ErrorToast } from '../../../ui/ErrorToast';
import { CopyIcon, PencilIcon, PreviewIcon, TrashIcon } from '../../../ui/Icons';
import type { MenuEntry } from '../../../ui/Menu';
import { comboClassNames } from '../model/comboClasses';
import { getHost } from '../model/host';
import { loadComboClasses } from '../model/toolPreferences';
import { loneTypedClass } from './editorModel';

/**
 * The classes a chip's menu is about, the last being the one it changes: `.card`, or with
 * combo classes on a combo, `.card.is-dark`. Undefined for a tag, a state, an attribute or
 * a selector that reaches past this element: those are written in CSS, not on it.
 */
export function chipClassNames(selector: string): readonly string[] | undefined {
  const lone = loneTypedClass(selector);
  if (lone !== undefined) {
    return [lone];
  }
  return loadComboClasses() ? comboClassNames(selector) : undefined;
}

/** The chip's selector once its last class is called `to`. */
export function renamedSelector(classes: readonly string[], to: string): string {
  return [...classes.slice(0, -1), to].map((name) => `.${name}`).join('');
}

export interface ClassMenuActions {
  readonly onRename: () => void;
  readonly onDuplicate: () => void;
  readonly onRemove: () => void;
  /** Leaves the chip, so the panel shows every style that applies; absent where the pick stays. */
  readonly onShowAll: (() => void) | undefined;
}

export function classMenuEntries(actions: ClassMenuActions, translate: Translator): readonly MenuEntry[] {
  const host = getHost();
  const entries: MenuEntry[] = [];
  if (host.renameClass !== undefined) {
    entries.push({ kind: 'item', id: 'rename', label: translate('styleModel.embed.picker.menu.rename'), icon: <PencilIcon />, onSelect: actions.onRename });
  }
  if (host.duplicateClass !== undefined) {
    entries.push({
      kind: 'item',
      id: 'duplicate',
      label: translate('styleModel.embed.picker.menu.duplicate'),
      icon: <CopyIcon />,
      onSelect: actions.onDuplicate,
    });
  }
  entries.push({ kind: 'item', id: 'remove', label: translate('styleModel.embed.picker.menu.remove'), icon: <TrashIcon />, onSelect: actions.onRemove });
  if (actions.onShowAll !== undefined) {
    entries.push({ kind: 'divider', id: 'views' });
    entries.push({ kind: 'item', id: 'all', label: translate('styleModel.embed.picker.menu.showAll'), icon: <PreviewIcon />, onSelect: actions.onShowAll });
  }
  return entries;
}

/** The chip as a field: Enter renames the class across the project, Escape or leaving it keeps the name. */
export function ClassRenameField({
  name,
  onRename,
  onClose,
}: {
  readonly name: string;
  readonly onRename: (to: string) => void;
  readonly onClose: () => void;
}): ReactNode {
  const translate = useTranslate();
  const [draft, setDraft] = useState(name);
  const [refused, setRefused] = useState<string | undefined>(undefined);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);
  // A dot is how the class is written in CSS, so typing one names the same class.
  const typed = draft.trim().replace(/^\./, '');
  const refusal = refused === draft;
  return (
    // A chip by class, so the well leaves a press on it alone (wellMouseDown).
    <span className="embed-editor_selector-chip is-renaming is-active">
      <input
        ref={inputRef}
        className="embed-editor_selector-rename"
        value={draft}
        // As wide as its text, so the chip keeps its shape while it is typed in.
        size={Math.max(draft.length, 4)}
        spellCheck={false}
        aria-label={translate('styleModel.embed.picker.menu.newName', { name })}
        aria-invalid={refusal || undefined}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={onClose}
        onKeyDown={(event) => {
          // The app's own shortcuts (Delete, arrows) must not reach the element meanwhile.
          event.stopPropagation();
          if (event.key === 'Escape') {
            event.preventDefault();
            onClose();
          } else if (event.key === 'Enter') {
            event.preventDefault();
            if (!isClassName(typed)) {
              setRefused(draft);
            } else {
              onClose();
              if (typed !== name) {
                onRename(typed);
              }
            }
          }
        }}
      />
      <ErrorToast message={refusal ? translate('styleModel.embed.picker.classRefusal') : undefined} />
    </span>
  );
}
