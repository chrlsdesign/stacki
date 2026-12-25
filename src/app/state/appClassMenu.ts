// What the selector field's class menu does beyond one element: renaming a class in every
// file that uses it, and duplicating a class, styles and all, onto the selected element
// (App.tsx). Main edits the files (electron/properties/classEdits.ts); this saves the page
// first, records the undo and brings the open page up to date.

import { useCallback } from 'react';
import { assert } from '../../../shared/core/assert';
import { classExpressionRenames, type ClassRename } from '../../../shared/engine/classExpressionRename';
import { isAttributeHost } from '../../../shared/engine/intent';
import type { Attr } from '../../../shared/page/pageNode';
import { messageRef } from '../../../shared/properties/i18n/messageRef';
import type { ClassEditResult } from '../../../shared/properties/classEdits';
import type { SelectorFileChange } from '../../../shared/properties/selectorUsage';
import { propsGesture } from '../../editor/editGestures';
import { findEditorNodeById as findNodeById } from '../../editor/pageState';
import { previewAddedClass, previewRemovedClass } from '../../editor/previewClassPatch';
import { duplicateProjectClass, renameProjectClass } from '../../features/selectors/classEditsBridge';
import { restoreSelectors } from '../../features/selectors/selectorsBridge';
import type { ClassCopyOutcome, ClassOutcome } from '../../features/style/model/host';
import { cleanError } from '../../lib/cleanError';
import { useTranslate } from '../../lib/i18n/useTranslate';
import type { useNavigation } from './appHistory';
import type { useCoreState } from './appLifecycle';
import type { useLifecycle } from './appNavigation';
import type { useHistory } from './appNodeEdits';

type HistoryName = 'shell.history.classDuplicate' | 'shell.history.classRename';

export function useClassMenu(
  coreState: ReturnType<typeof useCoreState>,
  lifecycle: ReturnType<typeof useLifecycle>,
  navigation: ReturnType<typeof useNavigation>,
  history: ReturnType<typeof useHistory>,
) {
  const translate = useTranslate();
  const { pageStateRef, projectRef, projectClasses } = coreState;
  const { flushSave, rescan, showToast } = lifecycle;
  const { completePropertySave } = navigation;
  const { commitEdit, pushCommand } = history;

  // The open page is read again only when a file that could be it was written: reading it
  // again starts its undo history over, which a stylesheet's change has no need of.
  const caughtUp = useCallback(
    async (projectPath: string, changes: readonly SelectorFileChange[]): Promise<void> => {
      if (changes.every((change) => /\.css$/i.test(change.rel))) {
        await rescan(projectPath);
        return;
      }
      await completePropertySave();
    },
    [completePropertySave, rescan],
  );

  const record = useCallback(
    (projectPath: string, changes: readonly SelectorFileChange[], name: HistoryName): void => {
      if (changes.length === 0) {
        return;
      }
      const restore = async (to: 'before' | 'after'): Promise<void> => {
        await flushSave();
        await restoreSelectors(projectPath, changes, to, translate);
        await caughtUp(projectPath, changes);
      };
      pushCommand({ label: translate(name), labelRef: messageRef(name), undo: () => restore('before'), redo: () => restore('after') });
    },
    [caughtUp, flushSave, pushCommand, translate],
  );

  const renameClass = useCallback(
    async (from: string, to: string): Promise<ClassOutcome> => {
      const projectPath = projectRef.current?.path;
      const refused = (message: string): ClassOutcome => {
        showToast(message, 'error');
        return { tag: 'refused', message };
      };
      if (projectPath === undefined) {
        return refused(translate('shell.refusal.noElement'));
      }
      try {
        // What is typed but not saved yet may use the class: main edits what is on disk.
        await flushSave();
        const result = await renameProjectClass({ projectPath, from, to }, translate);
        if (!result.ok) {
          return refused(result.error);
        }
        await caughtUp(projectPath, result.value.changes);
        record(projectPath, result.value.changes, 'shell.history.classRename');
        sayRenamed({ from, to }, result.value);
        return { tag: 'applied' };
      } catch (error: unknown) {
        return refused(cleanError(error));
      }

      function sayRenamed(rename: ClassRename, done: ClassEditResult): void {
        const text = translate('shell.classMenu.renamed', { ...rename, count: done.changes.length });
        if (done.mentions.length === 0) {
          showToast(text, 'success');
          return;
        }
        // Not renamed there: nothing says whether the word means the class. The person can look.
        showToast(`${text} ${translate('shell.classMenu.mentions', { name: rename.from, files: done.mentions.join(', ') })}`, 'info');
      }
    },
    [caughtUp, flushSave, projectRef, record, showToast, translate],
  );

  const duplicateClass = useCallback(
    async (nodeId: string, classes: readonly string[], previewPath?: string): Promise<ClassCopyOutcome> => {
      const from = classes.at(-1);
      assert(from !== undefined, 'duplicateClass: a class is named');
      const refused = (message: string): ClassCopyOutcome => {
        showToast(message, 'error');
        return { tag: 'refused', message };
      };
      const projectPath = projectRef.current?.path;
      if (projectPath === undefined) {
        return refused(translate('shell.refusal.noElement'));
      }
      const rename: ClassRename = { from, to: copyName(from, projectClasses) };
      const patchNow = (): Readonly<Record<string, Attr>> | undefined => {
        const state = pageStateRef.current.pageState;
        const node = state?.editable ? findNodeById(state.model.nodes, nodeId) : undefined;
        return node === undefined || !isAttributeHost(node.kind) ? undefined : classSwap(node.props, rename);
      };
      const patch = patchNow();
      if (patch === undefined) {
        return refused(translate('shell.classMenu.computed', { name: from }));
      }
      // The element first, the styles after: copying them can reload the page, and an edit
      // made before the reload has rendered would be refused as made on the old page.
      if (!commitEdit(propsGesture(nodeId, patch, { coalesceKey: undefined, urgency: true }))) {
        return refused(translate('shell.refusal.notQueued'));
      }
      try {
        await flushSave();
        const result = await duplicateProjectClass({ projectPath, classes, to: rename.to, filePath: pageStateRef.current.currentPage?.path }, translate);
        if (!result.ok) {
          return refused(result.error);
        }
        previewAddedClass(previewPath, rename.to);
        previewRemovedClass(previewPath, rename.from);
        await caughtUp(projectPath, result.value.changes);
        record(projectPath, result.value.changes, 'shell.history.classDuplicate');
        return { tag: 'applied', name: rename.to };
      } catch (error: unknown) {
        return refused(cleanError(error));
      }
    },
    [caughtUp, commitEdit, flushSave, pageStateRef, projectClasses, projectRef, record, showToast, translate],
  );
  return { duplicateClass, renameClass };
}

/** `card-copy`, or the first of `card-copy-2`, `card-copy-3`, … not used yet. */
export function copyName(name: string, taken: readonly string[]): string {
  const used = new Set(taken);
  const base = `${name}-copy`;
  if (!used.has(base)) {
    return base;
  }
  // One of the first `taken.length + 1` numbers is free.
  for (let count = 2; count <= used.size + 2; count += 1) {
    if (!used.has(`${base}-${count}`)) {
      return `${base}-${count}`;
    }
  }
  assert(false, 'copyName: a free number is found within one more than the names taken');
}

/** The class props with the one class changed where it is written; undefined when no literal names it. */
export function classSwap(props: Readonly<Record<string, Attr>> | undefined, rename: ClassRename): Readonly<Record<string, Attr>> | undefined {
  for (const key of ['class', 'class:list'] as const) {
    const prop = props?.[key];
    if (prop?.type === 'string') {
      const words = prop.value.split(/(\s+)/);
      if (words.includes(rename.from)) {
        return { [key]: { ...prop, value: words.map((word) => (word === rename.from ? rename.to : word)).join('') } };
      }
    }
    if (prop?.type === 'expr') {
      const edits = classExpressionRenames(prop.value, rename, key === 'class:list' ? 'list' : 'string');
      if (edits.length > 0) {
        return { [key]: { ...prop, value: edits.reduceRight((code, edit) => code.slice(0, edit.from) + edit.text + code.slice(edit.to), prop.value) } };
      }
    }
  }
  return undefined;
}
