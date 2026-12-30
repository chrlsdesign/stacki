// The Animation tab's calls into the main process, each reply parsed before anything reads it.
import { parseIpcPayload } from '../../../shared/ipc/ipcPayloads';
import {
  parseAnimationAdded,
  parseAnimationEntries,
  parseAnimationMerge,
  parseAnimationRemoved,
  parseAnimationResult,
  type AnimationAddition,
  type AnimationDraft,
  type AnimationEntry,
  type AnimationMerge,
  type AnimationResult,
} from '../../../shared/properties/animations/animationsContract';

export async function listAnimations(projectPath: string, script: string): Promise<AnimationResult<readonly AnimationEntry[]>> {
  const payload = parseIpcPayload('animations:list', { projectPath, script });
  return parseAnimationResult(await window.avb.listAnimations(payload), parseAnimationEntries);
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

export async function restoreAnimation(projectPath: string, script: string, code: string): Promise<AnimationResult<undefined>> {
  const payload = parseIpcPayload('animations:restore', { projectPath, script, code });
  return parseAnimationResult(await window.avb.restoreAnimation(payload), () => undefined);
}
