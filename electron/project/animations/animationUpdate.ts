// Another effect, split, order or start for an animation that is there: the same call with the same id, rewritten. What it
// says now is read from its code (animationRecipe.ts), and what a person tuned stays in a comment (propertyMerge.ts).
import type ts from 'typescript';
import { assert } from '../../../shared/core/assert';
import { err, ok } from '../../../shared/core/result';
import {
  effectsToChange,
  partsToChange,
  triggersToChange,
  usualScroll,
  type AnimationChange,
  type AnimationEffect,
  type AnimationParts,
  type AnimationRecipe,
  type AnimationResult,
} from '../../../shared/properties/animations/animationsContract';
import { movesOf, movingCalls, valueOf, type MovingCall } from './animationCalls';
import {
  edgeOf,
  effectMoves,
  effectTiming,
  scrollLine,
  scrollPlace,
  scrollPlay,
  staggerLines,
  statementCode,
  stepTargets,
  triggerLines,
  withImports,
  type TextEdge,
} from './animationCode';
import { indentAt, plain, type MergedAnimation, type ScriptText } from './animationMerge';
import { readAnimation, scrollOptions, staggerOf, type ReadAnimation } from './animationRecipe';
import { withProperties } from './propertyMerge';
import { eolOf, parsed } from './scriptSyntax';
import { POSITIONS } from './timelineScript';

/** The choices as they are to be, each one settled. */
interface Settled extends Omit<AnimationRecipe, 'shape'> {
  readonly parts: AnimationParts | undefined;
}

const SCROLL_NAMES = ['enter', 'leave', 'sync', 'repeat'] as const;

/** The script with other choices for one of its animations, and the statement that holds it before and after. */
export function withUpdate(script: ScriptText, change: AnimationChange): AnimationResult<MergedAnimation> {
  const file = parsed(script.source, script.name);
  if (file === undefined) {
    return err('script-code');
  }
  const call = movingCalls(file)[change.index];
  // The animation as the person sees it listed, or not at all: it need not have an id, and calls are told apart by their order.
  if (call?.parameters.getText(file) !== change.code) {
    return err('changed');
  }
  const animation = readAnimation(call);
  if (animation === undefined) {
    return err('script-code');
  }
  const { recipe, targets } = animation;
  const changeable = { recipe, parts: targets.parts, timeline: call.timeline === undefined ? undefined : 'timeline' };
  if (!triggersToChange(changeable).includes(change.trigger)) {
    return err('script-code');
  }
  if (!partsToChange(changeable, change.trigger).includes(change.parts)) {
    return err('script-code');
  }
  if (change.effect !== undefined && !effectsToChange(changeable, change.trigger, change.parts).includes(change.effect)) {
    return err('script-code');
  }
  const next = settled(animation, change);
  const parameters = parametersFor(call, animation, next);
  if (parameters === undefined) {
    return err('script-code');
  }
  const { source } = script;
  const { statement } = animation;
  const start = statement.getStart(file);
  const before = source.slice(start, statement.end);
  const after = statementFor({ file, call, animation, next }, parameters);
  const imported = withImports(source.slice(0, start) + after + source.slice(statement.end), newCalls(before, after));
  if (!imported.ok) {
    return imported;
  }
  const read = parsed(imported.value, script.name);
  assert(read !== undefined, 'withUpdate: what was written parses');
  assert(movingCalls(read).length === movingCalls(file).length, 'withUpdate: the script has the same animations');
  return ok({ source: imported.value, before, after });
}

function settled({ recipe, targets }: ReadAnimation, change: AnimationChange): Settled {
  const { trigger, parts } = change;
  const container = change.container.kind === 'same' ? recipe.container : change.container.kind === 'page' ? undefined : change.container.selector;
  return {
    trigger,
    parts,
    effect: change.effect ?? recipe.effect,
    // New parts play from the first one, and a scroll plays once, unless another choice is made.
    order: change.order ?? (targets.parts === undefined ? 'first' : recipe.order),
    scroll: change.scroll ?? (recipe.trigger === 'view' ? recipe.scroll : usualScroll(change.effect ?? recipe.effect)),
    container: trigger === 'view' ? container : undefined,
    start: change.start ?? recipe.start,
  };
}

// The animation's parameters for the new choices. Undefined when a spread in them has the last word.
function parametersFor(call: MovingCall, animation: ReadAnimation, next: Settled): string | undefined {
  const { recipe, targets } = animation;
  const { parameters } = call;
  const moved = withProperties(parameters.getText(), effectChange(parameters, recipe, next));
  if (moved === undefined) {
    return undefined;
  }
  const kept =
    recipe.effect === undefined && next.effect !== undefined ? triggerLines(recipe.trigger, undefined).filter((line) => says(parameters, line)) : undefined;
  const timed = withProperties(moved, { before: kept ?? triggerLines(recipe.trigger, recipe.effect), after: triggerLines(next.trigger, next.effect) });
  const ordered = timed === undefined ? undefined : withProperties(timed, orderChange(parameters, { ...recipe, parts: targets.parts }, next));
  if (ordered === undefined || call.timeline !== undefined) {
    return ordered; // A step starts with its timeline, whose own parameters say when.
  }
  return recipe.trigger === 'view' && next.trigger === 'view' ? withScroll(ordered, call, animation, next) : withStart(ordered, animation, next);
}

function effectChange(parameters: ts.ObjectLiteralExpression, recipe: AnimationRecipe, next: Settled): Parameters<typeof withProperties>[1] {
  if (next.effect === undefined) {
    return { before: [], after: [] };
  }
  const after = effectLines(next.trigger, next.effect);
  return recipe.effect === undefined
    ? { before: [], after, replaces: [...movesOf(parameters), 'keyframes'] }
    : { before: effectLines(recipe.trigger, recipe.effect), after };
}

function effectLines(trigger: Settled['trigger'], effect: AnimationEffect): readonly string[] {
  return [...effectMoves(effect), ...effectTiming(trigger, effect)];
}

function orderChange(parameters: ts.ObjectLiteralExpression, old: Settled, next: Settled): Parameters<typeof withProperties>[1] {
  if (old.parts === next.parts) {
    if (next.order === old.order) {
      return { before: [], after: [] };
    }
    // Another order keeps the time between the parts.
    const between = staggerOf(parameters)?.arguments[0]?.getText();
    return { before: old.order === undefined ? [] : staggerLines(old.parts, old.order, between), after: staggerLines(next.parts, next.order, between) };
  }
  if (next.parts === undefined) {
    // One element has no others to wait for, whatever the delay between them was tuned to.
    return { before: staggerLines(old.parts, old.order), after: [], replaces: staggerOf(parameters) === undefined ? [] : ['delay'] };
  }
  if (old.parts !== undefined && next.order === undefined) {
    return { before: [], after: [] }; // An order of the person's own goes for these parts as well.
  }
  return { before: staggerLines(old.parts, old.order), after: staggerLines(next.parts, next.order) };
}

// Another start for the animation: from the page, a pointer or the scroll.
function withStart(code: string, { recipe, targets }: Pick<ReadAnimation, 'recipe' | 'targets'>, next: Settled): string | undefined {
  const old = { ...recipe, parts: targets.parts };
  return withProperties(code, {
    before: startLines(old, targets.selector),
    after: startLines(next, targets.selector),
    // One that is worked out as the script runs would be in the way of the new one.
    replaces: recipe.trigger === next.trigger ? [] : ['autoplay'],
  });
}

function startLines(choice: Settled, selector: string): readonly string[] {
  switch (choice.trigger) {
    case 'load':
    case 'loop':
      return [];
    case 'hover':
    case 'click':
      return ['autoplay: false'];
    case 'view':
      return [scrollLine({ container: choice.container, watched: watched(choice.parts, selector), play: choice.scroll, effect: choice.effect })];
    default: {
      const exhaustive: never = choice.trigger;
      return exhaustive;
    }
  }
}

// The parts of an element move and are remade, so the element itself is watched for them.
function watched(parts: AnimationParts | undefined, selector: string): string | undefined {
  return parts === undefined ? undefined : selector;
}

// Still the scroll: only what is another choice changes inside `onScroll()`, so a tuned `enter` stays.
function withScroll(code: string, call: MovingCall, { recipe, targets }: ReadAnimation, next: Settled): string | undefined {
  const options = scrollOptions(call.parameters);
  const [played, plays] = [playLines(recipe), playLines(next)];
  const same = played.join() === plays.join() && recipe.container === next.container && targets.parts === next.parts;
  if (same) {
    return code;
  }
  const { selector } = targets;
  const container = options === undefined ? undefined : valueOf(options, 'container');
  const written = options?.getText();
  const at = written === undefined ? -1 : code.indexOf(written);
  if (written === undefined || at < 0) {
    return withStart(code, { recipe, targets }, next);
  }
  const replaced = withProperties(written, {
    // Which element scrolls is a choice and never a tuned value, however the code finds it.
    before: [
      ...(container === undefined ? [] : [`container: ${container.getText()}`]),
      ...scrollPlace({ container: undefined, watched: watched(targets.parts, selector) }),
      ...played,
    ],
    after: [...scrollPlace({ container: next.container, watched: watched(next.parts, selector) }), ...plays],
    replaces: recipe.scroll === undefined && next.scroll !== undefined ? SCROLL_NAMES : [],
  });
  return replaced === undefined ? undefined : code.slice(0, at) + replaced + code.slice(at + written.length);
}

function playLines({ scroll, effect }: Pick<Settled, 'scroll' | 'effect'>): readonly string[] {
  return scroll === undefined ? [] : scrollPlay(scroll, effect);
}

function says(parameters: ts.ObjectLiteralExpression, line: string): boolean {
  const name = line.slice(0, line.indexOf(':'));
  return plain(`${name}: ${valueOf(parameters, name)?.getText() ?? ''}`) === plain(line);
}

// What the script calls now and did not before. What it did call it has already, imported in a way of its own perhaps.
function newCalls(before: string, after: string): string {
  const calls = (code: string): readonly string[] => [...code.matchAll(/(?<![.\w])\w+\(/g)].map(([call]) => call);
  const had = new Set(calls(before));
  return calls(after)
    .filter((call) => !had.has(call))
    .join(' ');
}

interface Statement {
  readonly file: ts.SourceFile;
  readonly call: MovingCall;
  readonly animation: ReadAnimation;
  readonly next: Settled;
}

function statementFor({ file, call, animation, next }: Statement, parameters: string): string {
  const { recipe, statement, targets } = animation;
  const start = statement.getStart(file);
  const text = file.text.slice(start, statement.end);
  const put = (from: number, to: number, code: string): string => text.slice(0, from - start) + code + text.slice(to - start);
  const old = { ...targets, trigger: recipe.trigger, edge: animation.edge };
  const made = { selector: targets.selector, parts: next.parts, trigger: next.trigger, edge: nextEdge(animation, next) };
  const inPlace = put(call.parameters.getStart(file), call.parameters.end, parameters);
  if (call.timeline !== undefined) {
    const place =
      recipe.start === next.start || next.start === undefined ? file.text.slice(call.parameters.end, call.call.arguments.end) : POSITIONS[next.start];
    const split = old.parts === made.parts && old.edge === made.edge;
    const moved = split ? call.targets.getText(file) : stepTargets(made);
    const between = file.text.slice(call.targets.end, call.parameters.getStart(file));
    return put(call.targets.getStart(file), call.call.arguments.end, `${moved}${between}${parameters}${place}`);
  }
  // Where the code around the parameters is the person's, or would be the same, it is left as it is.
  if (recipe.shape === 'custom' || statementCode(old, '{}') === statementCode(made, '{}')) {
    return inPlace;
  }
  const indent = indentAt(file.text, call.parameters.end - 1);
  const lines = parameters.split(/\r?\n/).map((line, index) => (index > 0 && line.startsWith(indent) ? line.slice(indent.length) : line));
  return statementCode(made, lines.join('\n')).replace(/\n/g, eolOf(file.text));
}

// Text that rises is cut off around each part, and any other effect would be cut off by that.
function nextEdge({ edge, recipe, targets }: ReadAnimation, next: Settled): TextEdge {
  if (next.parts === undefined || next.parts === 'children') {
    return 'plain';
  }
  return next.effect === undefined || (next.effect === recipe.effect && next.parts === targets.parts) ? edge : edgeOf(next.effect);
}
