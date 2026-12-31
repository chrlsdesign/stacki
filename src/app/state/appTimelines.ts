// Adding an element to a timeline and taking it out (src/features/animations).
//
// The page's part and the script's are two undo steps, the script's last. A step left in the script would keep its place
// in the timeline with nothing to move, so the first undo has to take it out.
import { useCallback } from 'react';
import {
  ANIMATE_ATTRIBUTE,
  animationImport,
  newTarget,
  type AnimationChoice,
  type AnimationProblem,
  type ElementAnimation,
  type StepTimeline,
} from '../../../shared/properties/animations/animationsContract';
import { findEditorNodeById } from '../../editor/pageState';
import { animationNoun, animationPlace, animationTargets } from '../../features/animations/animationPage';
import { addTimelineStep, listAnimations, removeTimelineStep, swapAnimationCode } from '../../features/animations/animationsBridge';
import { editingOffFor } from '../../lib/editorGate';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { projectRelativePath } from '../../lib/projectPath';
import { loadingGesture, namingGesture, scrollerOf, together } from './animationGestures';
import { PROBLEM_KEYS, type AnimationOutcome } from './appAnimations';
import type { useCoreState } from './appLifecycle';
import type { useLifecycle } from './appNavigation';
import type { useHistory } from './appNodeEdits';

export interface StepChoice extends AnimationChoice {
  readonly timeline: StepTimeline;
}

interface CodeChange {
  readonly projectPath: string;
  readonly script: string;
  readonly before: string;
  readonly after: string;
}

export function useTimelines(coreState: ReturnType<typeof useCoreState>, lifecycle: ReturnType<typeof useLifecycle>, history: ReturnType<typeof useHistory>) {
  const translate = useTranslate();
  const { pageStateRef, projectRef, setRefreshKey } = coreState;
  const { flushSave, showToast } = lifecycle;
  const { commitEdit, pushCommand } = history;
  const refuse = useCallback(
    (problem: AnimationProblem): 'refused' => {
      showToast(translate(PROBLEM_KEYS[problem]), 'error');
      return 'refused';
    },
    [showToast, translate],
  );

  const addStep = useCallback(
    async (nodeId: string, choice: StepChoice, filePath: string): Promise<AnimationOutcome> => {
      const projectPath = projectRef.current?.path;
      const opened = pageStateRef.current.pageState;
      if (projectPath === undefined || opened?.editable !== true || editingOffFor('insert') !== undefined) {
        return 'refused';
      }
      const file = projectRelativePath(projectPath, filePath, window.avb.platform);
      const own = animationPlace(opened.model.nodes, file).script;
      const { timeline } = choice;
      const script = timeline.kind === 'existing' ? timeline.script : own;
      const held = await listAnimations(projectPath, own);
      if (!held.ok) {
        return refuse(held.error);
      }
      const state = pageStateRef.current.pageState;
      const node = state?.editable === true ? findEditorNodeById(state.model.nodes, nodeId) : undefined;
      if (state?.editable !== true || node === undefined) {
        return 'refused';
      }
      const named = node.props?.[ANIMATE_ATTRIBUTE];
      const taken = new Set([...animationTargets(state.model.nodes), ...held.value.map((entry) => entry.target)]);
      const target = named?.type === 'string' ? named.value : newTarget(file, animationNoun(String(node.name)), taken);
      const scroller = choice.containerId === undefined ? undefined : scrollerOf(state.model, choice.containerId, file, new Set([...taken, target]));
      const { trigger, effect, parts, order, scroll, id } = choice;
      const added = await addTimelineStep(projectPath, script, { target, trigger, effect, parts, order, scroll, id, container: scroller?.selector, timeline });
      if (!added.ok) {
        return refuse(added.error);
      }
      const { before, after } = added.value;
      const command = codeCommand({ projectPath, script, before, after }, translate('animations.add'));
      const current = pageStateRef.current.pageState;
      if (current?.editable !== true || findEditorNodeById(current.model.nodes, nodeId) === undefined) {
        await command.undo();
        return 'refused';
      }
      const naming = named === undefined ? namingGesture(nodeId, target) : undefined;
      const loaded = script !== own || animationPlace(current.model.nodes, file).tag === 'present';
      const gesture = together([naming, scroller?.naming, loaded ? undefined : loadingGesture(current.model, animationImport(file, script))]);
      if (gesture !== undefined) {
        if (!commitEdit(gesture)) {
          await command.undo();
          return 'refused';
        }
        await flushSave();
      }
      pushCommand(command);
      setRefreshKey((count) => count + 1);
      showToast(translate('animations.stepAdded', { name: added.value.id, timeline: timeline.id }), 'success');
      return 'done';
    },
    [commitEdit, flushSave, pageStateRef, projectRef, pushCommand, refuse, setRefreshKey, showToast, translate],
  );

  const removeStep = useCallback(
    async ({ script, id }: Pick<ElementAnimation, 'script' | 'id'>): Promise<void> => {
      const projectPath = projectRef.current?.path;
      if (projectPath === undefined || id === undefined || editingOffFor('delete') !== undefined) {
        return;
      }
      const removed = await removeTimelineStep(projectPath, script, id);
      if (!removed.ok) {
        refuse(removed.error);
        return;
      }
      pushCommand(codeCommand({ projectPath, script, ...removed.value }, translate('animations.remove')));
      setRefreshKey((count) => count + 1);
    },
    [projectRef, pushCommand, refuse, setRefreshKey, translate],
  );
  return { addTimelineStep: addStep, removeTimelineStep: removeStep };
}

/** One undo step over a piece of a script alone. */
export function codeCommand({ projectPath, script, before, after }: CodeChange, label: string) {
  const swap = async (from: string, to: string): Promise<void> => {
    const answer = await swapAnimationCode(projectPath, script, { from, to });
    if (!answer.ok) {
      throw new Error(answer.error);
    }
  };
  return { label, undo: () => swap(after, before), redo: () => swap(before, after) };
}
