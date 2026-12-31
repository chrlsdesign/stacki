// The animations an element already has, in any of the site's scripts and whoever wrote them, for the Animation tab; and
// the name of one of them, given or changed. Pure: animationHandlers.ts reads and writes the scripts.
import ts from 'typescript';
import { assert } from '../../../shared/core/assert';
import { err, ok } from '../../../shared/core/result';
import {
  isAnimationScript,
  type AnimatedElement,
  type AnimationNaming,
  type AnimationResult,
  type ElementAnimation,
} from '../../../shared/properties/animations/animationsContract';
import { movingCalls, propertyName, targetsOf, triggerOf, valueOf } from './animationCalls';
import { timelineId } from './timelineScript';
import { idUses, objectsWithId, type MergedAnimation, type ScriptText } from './animationMerge';
import { isOwnSelector, quoted } from './animationCode';
import { elementMatches } from './elementSelector';
import { eolOf, parsed } from './scriptSyntax';

// The parameters of a call that say how it plays; every other one is something that moves.
const PLAYBACK: ReadonlySet<string> = new Set([
  'id',
  'duration',
  'delay',
  'ease',
  'autoplay',
  'loop',
  'loopDelay',
  'alternate',
  'reversed',
  'composition',
  'frameRate',
  'playbackRate',
  'playbackEase',
  'modifier',
  'muted',
  'persist',
  'keyframes',
]);

export function elementAnimations(scripts: readonly ScriptText[], element: AnimatedElement): readonly ElementAnimation[] {
  return scripts.flatMap((script) => {
    // Parsed only when it can hold one: a site has many scripts, and this runs for each selected element.
    const file = /\b(?:animate|createTimeline)\s*\(/.test(script.source) ? parsed(script.source, script.name) : undefined;
    return file === undefined ? [] : animationsOf(file, script.name, element);
  });
}

function animationsOf(file: ts.SourceFile, script: string, element: AnimatedElement): readonly ElementAnimation[] {
  return movingCalls(file).flatMap((call, index): readonly ElementAnimation[] => {
    const targets = targetsOf(call.targets);
    if (targets === undefined || elementMatches(targets.selector, element) !== true) {
      return [];
    }
    const written = valueOf(call.parameters, 'id');
    const id = written !== undefined && ts.isStringLiteralLike(written) ? written.text : undefined;
    const { timeline } = call;
    return [
      {
        script,
        index,
        id,
        code: call.parameters.getText(file),
        selector: targets.selector,
        parts: targets.parts,
        trigger: triggerOf(timeline ?? call),
        timeline: timeline === undefined ? undefined : (timelineId(timeline) ?? timeline.name ?? 'timeline'),
        moves: movesOf(call.parameters),
        // A step can be Stacki's in a timeline the person wrote.
        own: id !== undefined && isOwnSelector(targets.selector) && (timeline !== undefined || isAnimationScript(script)),
      },
    ];
  });
}

function movesOf(parameters: ts.ObjectLiteralExpression): readonly string[] {
  const names = parameters.properties.flatMap((property) => (property.name === undefined ? [] : (propertyName(property.name) ?? [])));
  return [...new Set(names)].filter((name) => !PLAYBACK.has(name) && !/^on[A-Z]/.test(name));
}

/** The script with the animation, timeline or other thing called `id` called `next` instead. Only that string changes. */
export function withAnimationId(
  script: ScriptText,
  change: { readonly id: string; readonly next: string },
  takenIds: ReadonlySet<string>,
): AnimationResult<string> {
  const file = parsed(script.source, script.name);
  if (file === undefined) {
    return err('script-code');
  }
  const [parameters, another] = objectsWithId(file, change.id);
  const written = parameters === undefined ? undefined : valueOf(parameters, 'id');
  if (written === undefined) {
    return err('missing');
  }
  if (another !== undefined) {
    return err('id-code');
  }
  if (takenIds.has(change.next)) {
    return err('id-taken');
  }
  // In the quotes its author uses, so undoing puts back the script as it was.
  const mark = written.getText(file).startsWith('"') ? '"' : "'";
  const text = change.next.replace(/["'\\]/g, (character) => (character === mark || character === '\\' ? `\\${character}` : character));
  const source = `${script.source.slice(0, written.getStart(file))}${mark}${text}${mark}${script.source.slice(written.end)}`;
  assert(idUses({ ...script, source }, change.next) === 1, 'withAnimationId: the new id reads back');
  return ok(source);
}

/** The script with an `id` for an animation that has none, which the Anime.js editor needs to list it. */
export function withFirstId(script: ScriptText, naming: AnimationNaming, takenIds: ReadonlySet<string>): AnimationResult<MergedAnimation> {
  const file = parsed(script.source, script.name);
  if (file === undefined) {
    return err('script-code');
  }
  const parameters = movingCalls(file)[naming.index]?.parameters;
  // The script as the person sees it listed, or not at all: its calls are only told apart by their order.
  if (parameters?.getText(file) !== naming.code) {
    return err('changed');
  }
  if (valueOf(parameters, 'id') !== undefined) {
    return err('id-code'); // One worked out as the script runs.
  }
  if (takenIds.has(naming.id)) {
    return err('id-taken');
  }
  const [first] = parameters.properties;
  const start = parameters.getStart(file);
  const before = naming.code;
  const lineStart = script.source.lastIndexOf('\n', first?.getStart(file) ?? 0) + 1;
  const ownLine = lineStart > start ? eolOf(script.source) + (/^[ \t]*/.exec(script.source.slice(lineStart))?.[0] ?? '') : ' ';
  const after = `{${ownLine}id: ${quoted(naming.id)}${first === undefined ? ' }' : `,${before.slice(1)}`}`;
  const source = script.source.slice(0, start) + after + script.source.slice(parameters.end);
  assert(idUses({ ...script, source }, naming.id) === 1, 'withFirstId: the id reads back');
  return ok({ source, before, after });
}
