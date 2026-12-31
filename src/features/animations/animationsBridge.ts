// The Animation tab's calls into the main process, each reply parsed before anything reads it.
import { parseIpcPayload } from '../../../shared/ipc/ipcPayloads';
import {
  parseAnimationAdded,
  parseAnimationEntries,
  parseAnimationMerge,
  parseAnimationNamed,
  parseAnimationRemoved,
  parseAnimationResult,
  parseAnimationTimelines,
  parseElementAnimations,
  parseStepAdded,
  type AnimatedElement,
  type AnimationAddition,
  type AnimationChange,
  type AnimationDraft,
  type AnimationEntry,
  type AnimationMerge,
  type AnimationNaming,
  type AnimationResult,
  type AnimationTimeline,
  type ElementAnimation,
  type TimelineStep,
} from '../../../shared/properties/animations/animationsContract';

export async function listAnimations(projectPath: string, script: string): Promise<AnimationResult<readonly AnimationEntry[]>> {
  const payload = parseIpcPayload('animations:list', { projectPath, script });
  return parseAnimationResult(await window.avb.listAnimations(payload), parseAnimationEntries);
}

export async function listElementAnimations(projectPath: string, element: AnimatedElement): Promise<AnimationResult<readonly ElementAnimation[]>> {
  const payload = parseIpcPayload('animations:element', { projectPath, element });
  return parseAnimationResult(await window.avb.listElementAnimations(payload), parseElementAnimations);
}

export async function nameAnimation(
  projectPath: string,
  script: string,
  naming: AnimationNaming,
): Promise<AnimationResult<{ readonly before: string; readonly after: string }>> {
  const payload = parseIpcPayload('animations:name', { projectPath, script, naming });
  return parseAnimationResult(await window.avb.nameAnimation(payload), parseAnimationNamed);
}

export async function addAnimation(projectPath: string, script: string, draft: AnimationDraft): Promise<AnimationResult<{ readonly id: string }>> {
  const payload = parseIpcPayload('animations:add', { projectPath, script, draft });
  return parseAnimationResult(await window.avb.addAnimation(payload), parseAnimationAdded);
}

export async function removeAnimation(projectPath: string, script: string, id: string): Promise<AnimationResult<{ readonly code: string }>> {
  const payload = parseIpcPayload('animations:remove', { projectPath, script, id });
  return parseAnimationResult(await window.avb.removeAnimation(payload), parseAnimationRemoved);
}

export async function renameAnimation(
  projectPath: string,
  script: string,
  change: { readonly id: string; readonly next: string },
): Promise<AnimationResult<undefined>> {
  const payload = parseIpcPayload('animations:rename', { projectPath, script, ...change });
  return parseAnimationResult(await window.avb.renameAnimation(payload), () => undefined);
}

export async function mergeAnimation(projectPath: string, addition: AnimationAddition): Promise<AnimationResult<AnimationMerge>> {
  const payload = parseIpcPayload('animations:merge', { projectPath, addition });
  return parseAnimationResult(await window.avb.mergeAnimation(payload), parseAnimationMerge);
}

export async function rewriteAnimation(
  projectPath: string,
  script: string,
  change: { readonly id: string; readonly from: string; readonly to: string },
): Promise<AnimationResult<undefined>> {
  const payload = parseIpcPayload('animations:rewrite', { projectPath, script, ...change });
  return parseAnimationResult(await window.avb.rewriteAnimation(payload), () => undefined);
}

export async function listTimelines(projectPath: string, scripts: readonly string[]): Promise<AnimationResult<readonly AnimationTimeline[]>> {
  const payload = parseIpcPayload('animations:timelines', { projectPath, scripts });
  return parseAnimationResult(await window.avb.listTimelines(payload), parseAnimationTimelines);
}

export async function addTimelineStep(
  projectPath: string,
  script: string,
  step: TimelineStep,
): Promise<AnimationResult<{ readonly id: string; readonly before: string; readonly after: string }>> {
  const payload = parseIpcPayload('animations:step', { projectPath, script, step });
  return parseAnimationResult(await window.avb.addTimelineStep(payload), parseStepAdded);
}

export async function removeTimelineStep(
  projectPath: string,
  script: string,
  id: string,
): Promise<AnimationResult<{ readonly before: string; readonly after: string }>> {
  const payload = parseIpcPayload('animations:unstep', { projectPath, script, id });
  return parseAnimationResult(await window.avb.removeTimelineStep(payload), parseAnimationNamed);
}

export async function swapAnimationCode(
  projectPath: string,
  script: string,
  change: { readonly from: string; readonly to: string },
): Promise<AnimationResult<undefined>> {
  const payload = parseIpcPayload('animations:swap', { projectPath, script, ...change });
  return parseAnimationResult(await window.avb.swapAnimationCode(payload), () => undefined);
}

export async function updateAnimation(
  projectPath: string,
  script: string,
  change: AnimationChange,
): Promise<AnimationResult<{ readonly before: string; readonly after: string }>> {
  const payload = parseIpcPayload('animations:update', { projectPath, script, change });
  return parseAnimationResult(await window.avb.updateAnimation(payload), parseAnimationNamed);
}

export async function restoreAnimation(projectPath: string, script: string, code: string): Promise<AnimationResult<undefined>> {
  const payload = parseIpcPayload('animations:restore', { projectPath, script, code });
  return parseAnimationResult(await window.avb.restoreAnimation(payload), () => undefined);
}
