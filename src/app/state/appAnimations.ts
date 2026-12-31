// Adding an animation to an element and taking one out (src/features/animations). The page gets the element's name and
// the script tag as one undo step; the script is written by main.
import { useCallback } from 'react';
import { ok } from '../../../shared/core/result';
import {
  ANIMATE_ATTRIBUTE,
  animationImport,
  containerSelector,
  isPlainId,
  newTarget,
  parseAnimationId,
  type AnimationAddition,
  type AnimationChoice,
  type AnimationEntry,
  type AnimationProblem,
  type AnimationResult,
  type ElementAnimation,
} from '../../../shared/properties/animations/animationsContract';
import type { MessageKey } from '../../../shared/properties/i18n/messages/en';
import { insertGesture, propsGesture, sequence, type InsertPlace } from '../../editor/editGestures';
import type { EditGesture } from '../../editor/pageEdits';
import type { EditorModel } from '../../editor/pageView';
import { findEditorNodeById } from '../../editor/pageState';
import { animatedElement, animationNoun, animationPlace, animationTargets } from '../../features/animations/animationPage';
import {
  addAnimation,
  listAnimations,
  mergeAnimation,
  nameAnimation,
  removeAnimation,
  renameAnimation,
  restoreAnimation,
  rewriteAnimation,
} from '../../features/animations/animationsBridge';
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
  'id-taken': 'animations.problem.idTaken',
  'id-element': 'animations.problem.idElement',
  'id-trigger': 'animations.problem.idTrigger',
  'id-same': 'animations.problem.idSame',
  'id-code': 'animations.problem.idCode',
  'script-code': 'animations.problem.scriptCode',
  changed: 'animations.problem.changed',
  filesystem: 'animations.problem.filesystem',
  missing: 'animations.problem.missing',
};

/** `refused`: nothing was written, and a message has said why where there is a reason to give. */
export type AnimationOutcome = 'done' | 'refused';

export function useAnimations(coreState: ReturnType<typeof useCoreState>, lifecycle: ReturnType<typeof useLifecycle>, history: ReturnType<typeof useHistory>) {
  const translate = useTranslate();
  const { classesForRef, pageStateRef, projectRef, selectedClasses, setRefreshKey } = coreState;
  const { flushSave, showToast } = lifecycle;
  const { commitEdit, pushCommand } = history;

  const refuse = useCallback((problem: AnimationProblem) => showToast(translate(PROBLEM_KEYS[problem]), 'error'), [showToast, translate]);

  // `unused` when no animation has the id, which is then a new animation's.
  const addToAnimation = useCallback(
    async (projectPath: string, addition: AnimationAddition): Promise<AnimationOutcome | 'unused'> => {
      const { id } = addition;
      const merged = await mergeAnimation(projectPath, addition);
      if (!merged.ok) {
        refuse(merged.error);
        return 'refused';
      }
      if (merged.value.kind === 'unused') {
        return 'unused';
      }
      const { script, before, after } = merged.value;
      const rewrite = async (from: string, to: string): Promise<void> => {
        const answer = await rewriteAnimation(projectPath, script, { id, from, to });
        if (!answer.ok) {
          throw new Error(answer.error);
        }
      };
      pushCommand({ label: translate('animations.add'), undo: () => rewrite(after, before), redo: () => rewrite(before, after) });
      setRefreshKey((count) => count + 1);
      showToast(translate('animations.extended', { name: id, file: script }), 'success');
      return 'done';
    },
    [pushCommand, refuse, setRefreshKey, showToast, translate],
  );

  const animateElement = useCallback(
    async (nodeId: string, choice: AnimationChoice, filePath: string): Promise<AnimationOutcome> => {
      const projectPath = projectRef.current?.path;
      const opened = pageStateRef.current.pageState;
      if (projectPath === undefined || opened?.editable !== true || editingOffFor('insert') !== undefined) {
        return 'refused';
      }
      const file = projectRelativePath(projectPath, filePath, window.avb.platform);
      const { script } = animationPlace(opened.model.nodes, file);
      const held = await listAnimations(projectPath, script);
      if (!held.ok) {
        refuse(held.error);
        return 'refused';
      }
      const selected = findEditorNodeById(opened.model.nodes, nodeId);
      const left = selected?.props?.[ANIMATE_ATTRIBUTE] === undefined ? leftBehind(held.value, choice.id, opened.model) : undefined;
      if (choice.id !== undefined && selected !== undefined && left === undefined) {
        const element = animatedElement(selected, classesForRef.current === nodeId ? selectedClasses : []);
        const outcome = await addToAnimation(projectPath, { ...choice, id: choice.id, element });
        if (outcome !== 'unused') {
          return outcome;
        }
      }
      // Read again: the page may have been edited while main answered.
      const state = pageStateRef.current.pageState;
      const node = state?.editable === true ? findEditorNodeById(state.model.nodes, nodeId) : undefined;
      if (state?.editable !== true || node === undefined) {
        return 'refused';
      }
      const named = node.props?.[ANIMATE_ATTRIBUTE];
      // A name an undone animation left in the script is taken too, or that animation would play again with this one.
      const taken = new Set([...animationTargets(state.model.nodes), ...held.value.map((entry) => entry.target)]);
      const target = named?.type === 'string' ? named.value : (left?.target ?? newTarget(file, animationNoun(String(node.name)), taken));
      const scroller = choice.containerId === undefined ? undefined : scrollerOf(state.model, choice.containerId, file, new Set([...taken, target]));
      const draft = { target, trigger: choice.trigger, effect: choice.effect, parts: choice.parts, id: choice.id, container: scroller?.selector };
      const added = await (left === undefined ? addAnimation(projectPath, script, draft) : takeUp(projectPath, left, choice));
      if (!added.ok) {
        refuse(added.error);
        return 'refused';
      }
      const { id } = added.value;
      const takeBack = async (): Promise<void> => {
        if (left === undefined) {
          await removeAnimation(projectPath, script, id); // One left behind before stays as it is: it finds no element.
        }
      };
      const current = pageStateRef.current.pageState;
      if (current?.editable !== true || findEditorNodeById(current.model.nodes, nodeId) === undefined) {
        await takeBack();
        return 'refused';
      }
      const naming = named === undefined ? namingGesture(nodeId, target) : undefined;
      const loading = animationPlace(current.model.nodes, file).tag === 'present' ? undefined : loadingGesture(current.model, animationImport(file, script));
      const gesture = together([naming, scroller?.naming, loading]);
      if (gesture === undefined) {
        pushCommand(scriptCommand({ projectPath, script, id, label: translate('animations.add') }, 'added'));
      } else {
        if (!commitEdit(gesture)) {
          await takeBack();
          return 'refused';
        }
        await flushSave();
      }
      // The page is loaded again with the name and the script both saved, so the animation plays as it will on the site.
      setRefreshKey((count) => count + 1);
      showToast(translate('animations.added', { name: id, interact: translate('preview.interact.label') }), 'success');
      return 'done';
    },
    [addToAnimation, classesForRef, commitEdit, flushSave, pageStateRef, projectRef, pushCommand, refuse, selectedClasses, setRefreshKey, showToast, translate],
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
  const renameElementAnimation = useCallback(
    async (script: string, id: string, typed: string): Promise<AnimationOutcome> => {
      const projectPath = projectRef.current?.path;
      if (projectPath === undefined || editingOffFor('insert') !== undefined) {
        return 'refused';
      }
      const next = parseAnimationId(typed);
      const renamed = await renameAnimation(projectPath, script, { id, next });
      if (!renamed.ok) {
        refuse(renamed.error);
        return 'refused';
      }
      const rename = async (change: { readonly id: string; readonly next: string }): Promise<void> => {
        const answer = await renameAnimation(projectPath, script, change);
        if (!answer.ok) {
          throw new Error(answer.error);
        }
      };
      pushCommand({ label: translate('animations.id'), undo: () => rename({ id: next, next: id }), redo: () => rename({ id, next }) });
      setRefreshKey((count) => count + 1);
      return 'done';
    },
    [projectRef, pushCommand, refuse, setRefreshKey, translate],
  );
  const nameElementAnimation = useCallback(
    async (animation: ElementAnimation, typed: string): Promise<AnimationOutcome> => {
      const projectPath = projectRef.current?.path;
      if (projectPath === undefined || editingOffFor('insert') !== undefined) {
        return 'refused';
      }
      const { script, index, code } = animation;
      const id = parseAnimationId(typed);
      const given = await nameAnimation(projectPath, script, { index, code, id });
      if (!given.ok) {
        refuse(given.error);
        return 'refused';
      }
      const { before, after } = given.value;
      const settle = (answer: AnimationResult<unknown>): void => {
        if (!answer.ok) {
          throw new Error(answer.error);
        }
      };
      pushCommand({
        label: translate('animations.id'),
        undo: async () => settle(await rewriteAnimation(projectPath, script, { id, from: after, to: before })),
        redo: async () => settle(await nameAnimation(projectPath, script, { index, code, id })),
      });
      setRefreshKey((count) => count + 1);
      return 'done';
    },
    [projectRef, pushCommand, refuse, setRefreshKey, translate],
  );
  return { animateElement, nameElementAnimation, removeElementAnimation, renameElementAnimation };
}

// The animation of an addition that was undone: its code stays in the script, for an element that lost its name. Typing its
// id again means that animation, so the element takes the name and the effect is added to the code.
function leftBehind(entries: readonly AnimationEntry[], id: string | undefined, model: EditorModel): AnimationEntry | undefined {
  const targets = animationTargets(model.nodes);
  return entries.find((entry) => entry.id === id && !targets.has(entry.target));
}

async function takeUp(projectPath: string, left: AnimationEntry, choice: AnimationChoice): Promise<AnimationResult<{ readonly id: string }>> {
  const element = { tag: undefined, classes: [], attributes: { [ANIMATE_ATTRIBUTE]: left.target } };
  const merged = await mergeAnimation(projectPath, { ...choice, id: left.id, element });
  return merged.ok || merged.error === 'id-same' ? ok({ id: left.id }) : merged;
}

const STEP = { coalesceKey: undefined, urgency: true } as const;

function namingGesture(nodeId: string, target: string): EditGesture {
  return propsGesture(nodeId, { [ANIMATE_ATTRIBUTE]: { type: 'string', value: target } }, STEP);
}

function together(gestures: readonly (EditGesture | undefined)[]): EditGesture | undefined {
  return gestures.reduce((all, next) => (all !== undefined && next !== undefined ? sequence(all, next) : (all ?? next)), undefined);
}

// How the script finds the element that scrolls: by its own id, or by a name it gets as the animated element does.
function scrollerOf(model: EditorModel, nodeId: string, file: string, taken: ReadonlySet<string>) {
  const node = findEditorNodeById(model.nodes, nodeId);
  if (node === undefined) {
    return undefined;
  }
  const id = node.props?.['id'];
  const named = node.props?.[ANIMATE_ATTRIBUTE];
  const own = id?.type === 'string' && isPlainId(id.value) ? id.value : undefined;
  const target = named?.type === 'string' ? named.value : newTarget(file, animationNoun(String(node.name)), taken);
  const naming = own === undefined && named === undefined ? namingGesture(nodeId, target) : undefined;
  return { selector: containerSelector({ id: own, target }), naming };
}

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
