// Other choices for an animation that is there (src/features/animations): the script's code is rewritten in place, and the
// page is touched only where an element that scrolls has to get a name first.
import { useCallback } from 'react';
import {
  animationScriptFor,
  type AnimationRevision,
  type ContainerChange,
  type ElementAnimation,
} from '../../../shared/properties/animations/animationsContract';
import { animationTargets } from '../../features/animations/animationPage';
import { listAnimations, updateAnimation } from '../../features/animations/animationsBridge';
import { editingOffFor } from '../../lib/editorGate';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { projectRelativePath } from '../../lib/projectPath';
import { scrollerOf } from './animationGestures';
import { PROBLEM_KEYS, type AnimationOutcome } from './appAnimations';
import type { useCoreState } from './appLifecycle';
import type { useLifecycle } from './appNavigation';
import type { useHistory } from './appNodeEdits';
import { codeCommand } from './appTimelines';

export function useAnimationUpdate(
  coreState: ReturnType<typeof useCoreState>,
  lifecycle: ReturnType<typeof useLifecycle>,
  history: ReturnType<typeof useHistory>,
) {
  const translate = useTranslate();
  const { pageStateRef, projectRef, setRefreshKey } = coreState;
  const { flushSave, showToast } = lifecycle;
  const { commitEdit, pushCommand } = history;
  const updateElementAnimation = useCallback(
    async (animation: ElementAnimation, revision: AnimationRevision, filePath: string): Promise<AnimationOutcome> => {
      const projectPath = projectRef.current?.path;
      if (projectPath === undefined || editingOffFor('insert') !== undefined) {
        return 'refused';
      }
      const { script, index, code } = animation;
      const file = projectRelativePath(projectPath, filePath, window.avb.platform);
      const held = revision.container.kind === 'element' ? await listAnimations(projectPath, animationScriptFor(file)) : undefined;
      const state = pageStateRef.current.pageState;
      const model = state?.editable === true ? state.model : undefined;
      const taken = new Set([...animationTargets(model?.nodes ?? []), ...(held?.ok === true ? held.value.map((entry) => entry.target) : [])]);
      const scroller = revision.container.kind === 'element' && model !== undefined ? scrollerOf(model, revision.container.nodeId, file, taken) : undefined;
      if (revision.container.kind === 'element' && scroller === undefined) {
        return 'refused';
      }
      const container: ContainerChange =
        scroller !== undefined ? { kind: 'element', selector: scroller.selector } : revision.container.kind === 'page' ? { kind: 'page' } : { kind: 'same' };
      const updated = await updateAnimation(projectPath, script, { ...revision, index, code, container });
      if (!updated.ok) {
        showToast(translate(PROBLEM_KEYS[updated.error]), 'error');
        return 'refused';
      }
      const { before, after } = updated.value;
      const command = codeCommand({ projectPath, script, before, after }, translate('animations.update'));
      if (scroller?.naming !== undefined) {
        if (!commitEdit(scroller.naming)) {
          await command.undo();
          return 'refused';
        }
        await flushSave();
      }
      pushCommand(command);
      setRefreshKey((count) => count + 1);
      if (comments(after) > comments(before)) {
        showToast(translate('animations.kept', { file: script }), 'success');
      }
      return 'done';
    },
    [commitEdit, flushSave, pageStateRef, projectRef, pushCommand, setRefreshKey, showToast, translate],
  );
  return { updateElementAnimation };
}

function comments(code: string): number {
  return code.match(/\/\*|(?<!:)\/\//g)?.length ?? 0;
}
