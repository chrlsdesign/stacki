// Adding an animation to an element and taking one out (src/features/animations). The page gets the element's name and
// the script tag as one undo step; the script is written by main.
import { useCallback } from 'react';
import {
  ANIMATE_ATTRIBUTE,
  animationImport,
  newTarget,
  type AnimationEffect,
  type AnimationProblem,
  type AnimationTrigger,
} from '../../../shared/properties/animations/animationsContract';
import type { MessageKey } from '../../../shared/properties/i18n/messages/en';
import { insertGesture, propsGesture, sequence, type InsertPlace } from '../../editor/editGestures';
import type { EditorModel } from '../../editor/pageView';
import { findEditorNodeById } from '../../editor/pageState';
import { animationNoun, animationPlace, animationTargets } from '../../features/animations/animationPage';
import { addAnimation, listAnimations, removeAnimation, restoreAnimation } from '../../features/animations/animationsBridge';
import { editingOffFor } from '../../lib/editorGate';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { projectRelativePath } from '../../lib/projectPath';
import { scriptNode } from '../model/pageGestures';
import { newId } from '../model/nodeFactory';
import type { useCoreState } from './appLifecycle';
import type { useHistory } from './appNodeEdits';
import type { useLifecycle } from './appNavigation';

const PROBLEM_KEYS: Readonly<Record<AnimationProblem, MessageKey>> = {
  'no-package': 'animations.problem.noPackage',
  'script-code': 'animations.problem.scriptCode',
  changed: 'animations.problem.changed',
  filesystem: 'animations.problem.filesystem',
  missing: 'animations.problem.missing',
};

export function useAnimations(coreState: ReturnType<typeof useCoreState>, lifecycle: ReturnType<typeof useLifecycle>, history: ReturnType<typeof useHistory>) {
  const translate = useTranslate();
  const { pageStateRef, projectRef, setRefreshKey } = coreState;
  const { flushSave, showToast } = lifecycle;
  const { commitEdit, pushCommand } = history;

  const refuse = useCallback((problem: AnimationProblem) => showToast(translate(PROBLEM_KEYS[problem]), 'error'), [showToast, translate]);

  const animateElement = useCallback(
    async (nodeId: string, choice: { readonly trigger: AnimationTrigger; readonly effect: AnimationEffect }, filePath: string): Promise<void> => {
      const projectPath = projectRef.current?.path;
      const opened = pageStateRef.current.pageState;
      if (projectPath === undefined || opened?.editable !== true || editingOffFor('insert') !== undefined) {
        return;
      }
      const file = projectRelativePath(projectPath, filePath, window.avb.platform);
      const { script } = animationPlace(opened.model.nodes, file);
      const held = await listAnimations(projectPath, script);
      if (!held.ok) {
        refuse(held.error);
        return;
      }
      // Read again: the page may have been edited while main answered.
      const state = pageStateRef.current.pageState;
      const node = state?.editable === true ? findEditorNodeById(state.model.nodes, nodeId) : undefined;
      if (state?.editable !== true || node === undefined) {
        return;
      }
      const named = node.props?.[ANIMATE_ATTRIBUTE];
      // A name an undone animation left in the script is taken too, or that animation would play again with this one.
      const taken = new Set([...animationTargets(state.model.nodes), ...held.value.map((entry) => entry.target)]);
      const target = named?.type === 'string' ? named.value : newTarget(file, animationNoun(String(node.name)), taken);
      const added = await addAnimation(projectPath, script, { target, ...choice });
      if (!added.ok) {
        refuse(added.error);
        return;
      }
      const { id } = added.value;
      const takeBack = async (): Promise<void> => void (await removeAnimation(projectPath, script, id));
      const current = pageStateRef.current.pageState;
      if (current?.editable !== true || findEditorNodeById(current.model.nodes, nodeId) === undefined) {
        await takeBack();
        return;
      }
      const naming = named === undefined ? propsGesture(nodeId, { [ANIMATE_ATTRIBUTE]: { type: 'string', value: target } }, STEP) : undefined;
      const loading = animationPlace(current.model.nodes, file).tag === 'present' ? undefined : loadingGesture(current.model, animationImport(file, script));
      const gesture = naming !== undefined && loading !== undefined ? sequence(naming, loading) : (naming ?? loading);
      if (gesture === undefined) {
        pushCommand(scriptCommand({ projectPath, script, id, label: translate('animations.add') }, 'added'));
      } else {
        if (!commitEdit(gesture)) {
          await takeBack();
          return;
        }
        await flushSave();
      }
      // The page is loaded again with the name and the script both saved, so the animation plays as it will on the site.
      setRefreshKey((count) => count + 1);
      showToast(translate('animations.added', { name: id, interact: translate('preview.interact.label') }), 'success');
    },
    [commitEdit, flushSave, pageStateRef, projectRef, pushCommand, refuse, setRefreshKey, showToast, translate],
  );

  // The element keeps its name, which on its own does nothing: the undo is then one step, in the script alone.
  const removeElementAnimation = useCallback(
    async (script: string, id: string): Promise<void> => {
      const projectPath = projectRef.current?.path;
      if (projectPath === undefined || editingOffFor('delete') !== undefined) {
        return;
      }
      const removed = await removeAnimation(projectPath, script, id);
      if (!removed.ok) {
        refuse(removed.error);
        return;
      }
      pushCommand(scriptCommand({ projectPath, script, id, label: translate('animations.remove'), code: removed.value.code }, 'removed'));
      setRefreshKey((count) => count + 1);
    },
    [projectRef, pushCommand, refuse, setRefreshKey, translate],
  );
  return { animateElement, removeElementAnimation };
}

const STEP = { coalesceKey: undefined, urgency: true } as const;

// The script goes last inside the layout, or last in the file when there is none.
function loadingGesture(model: EditorModel, inner: string) {
  const layout = findEditorNodeById(model.nodes, 'layout');
  const place: InsertPlace | undefined = layout?.children === undefined ? undefined : { parentId: layout.id, index: layout.children.length };
  return insertGesture(model, { ...scriptNode(newId()), inner }, place, { urgency: true });
}

interface ScriptChange {
  readonly projectPath: string;
  readonly script: string;
  readonly id: string;
  readonly label: string;
  readonly code?: string;
}

// One undo step over the script alone: the code taken out is kept, so putting it back is the code as it was.
function scriptCommand(change: ScriptChange, done: 'added' | 'removed') {
  let code = change.code;
  const take = async (): Promise<void> => {
    const removed = await removeAnimation(change.projectPath, change.script, change.id);
    if (!removed.ok) {
      throw new Error(removed.error);
    }
    code = removed.value.code;
  };
  const putBack = async (): Promise<void> => {
    if (code === undefined) {
      return;
    }
    const restored = await restoreAnimation(change.projectPath, change.script, code);
    if (!restored.ok) {
      throw new Error(restored.error);
    }
  };
  return done === 'added' ? { label: change.label, undo: take, redo: putBack } : { label: change.label, undo: putBack, redo: take };
}
