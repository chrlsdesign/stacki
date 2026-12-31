// What an `animate()` call of a script says, whoever wrote it: which element it moves, all of it or its parts one by one,
// and when it plays. The script is read and never run, so a call that works its targets out as it runs is not known.
import ts from 'typescript';
import type { AnimationParts, AnimationTrigger } from '../../../shared/properties/animations/animationsContract';
import { visit } from './scriptSyntax';

/** The two names Anime.js has for one movement: a second one would fight the first. */
const SAME_PROPERTY: Readonly<Record<string, string>> = { translateX: 'x', translateY: 'y', translateZ: 'z' };
const HOVER_EVENTS: ReadonlySet<string> = new Set(['mouseenter', 'mouseover', 'pointerenter', 'pointerover']);
const CHILDREN = /\s*>\s*\*$/;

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

export interface AnimateCall {
  readonly call: ts.CallExpression;
  readonly targets: ts.Expression;
  readonly parameters: ts.ObjectLiteralExpression;
}

/** The element a call is about. `parts` are what it moves of it, undefined for the element itself. */
export interface AnimationTargets {
  readonly selector: string;
  readonly parts: AnimationParts | undefined;
}

export function animateCallOf(node: ts.Node): AnimateCall | undefined {
  if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression) || node.expression.text !== 'animate') {
    return undefined;
  }
  const [targets, parameters] = node.arguments;
  return targets !== undefined && parameters !== undefined && ts.isObjectLiteralExpression(parameters) ? { call: node, targets, parameters } : undefined;
}

/** The `createTimeline()` call a step is added to, and the constant that holds it, if one does. */
export interface TimelineCall {
  readonly call: ts.CallExpression;
  readonly parameters: ts.ObjectLiteralExpression | undefined;
  readonly name: string | undefined;
}

/** An `animate()` call, or a `timeline.add()` that moves something as part of its timeline. */
export interface MovingCall extends AnimateCall {
  readonly timeline: TimelineCall | undefined;
}

export function movingCallOf(node: ts.Node): MovingCall | undefined {
  const animates = animateCallOf(node);
  if (animates !== undefined) {
    return { ...animates, timeline: undefined };
  }
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression) || node.expression.name.text !== 'add') {
    return undefined;
  }
  const [targets, parameters] = node.arguments;
  const timeline = timelineOf(node.expression.expression);
  if (timeline === undefined || targets === undefined || parameters === undefined || !ts.isObjectLiteralExpression(parameters)) {
    return undefined;
  }
  return { call: node, targets, parameters, timeline };
}

/** The timeline a chain of calls is on: `timeline`, `timeline.add(…)` or `createTimeline(…).add(…)`. */
export function timelineOf(chained: ts.Expression): TimelineCall | undefined {
  let holder = chained;
  while (ts.isCallExpression(holder) && ts.isPropertyAccessExpression(holder.expression)) {
    holder = holder.expression.expression; // Ends where the chain starts.
  }
  const made = ts.isIdentifier(holder) ? constantValue(holder) : holder;
  const first = made === undefined ? undefined : startOfChain(made);
  if (first === undefined || !ts.isCallExpression(first) || first.expression.getText() !== 'createTimeline') {
    return undefined;
  }
  const [parameters] = first.arguments;
  return {
    call: first,
    parameters: parameters !== undefined && ts.isObjectLiteralExpression(parameters) ? parameters : undefined,
    name: ts.isIdentifier(holder) ? holder.text : undefined,
  };
}

function startOfChain(expression: ts.Expression): ts.Expression {
  let start = expression;
  while (ts.isCallExpression(start) && ts.isPropertyAccessExpression(start.expression)) {
    start = start.expression.expression;
  }
  return start;
}

/** Every call of the script that moves something, in the order they are written. */
export function movingCalls(file: ts.SourceFile): readonly MovingCall[] {
  const found: MovingCall[] = [];
  visit(file, (node) => {
    const call = movingCallOf(node);
    if (call !== undefined) {
      found.push(call);
    }
  });
  return found;
}

export function targetsOf(targets: ts.Expression): AnimationTargets | undefined {
  const split = splitTargets(targets);
  if (split !== undefined) {
    return split;
  }
  const selector = selectorOf(targets);
  if (selector === undefined) {
    return undefined;
  }
  return CHILDREN.test(selector) ? { selector: selector.replace(CHILDREN, ''), parts: 'children' } : { selector, parts: undefined };
}

// `text.words`, where `text` is a constant that is `splitText('.box', …)` or what such a call hands its effect.
function splitTargets(targets: ts.Expression): AnimationTargets | undefined {
  if (!ts.isPropertyAccessExpression(targets)) {
    return undefined;
  }
  const part = targets.name.text;
  if (part !== 'lines' && part !== 'words' && part !== 'chars') {
    return undefined;
  }
  const splitter = ts.isIdentifier(targets.expression) ? splitterNamed(targets.expression) : targets.expression;
  if (splitter === undefined || !ts.isCallExpression(splitter) || calledName(splitter) !== 'splitText') {
    return undefined;
  }
  const [text] = splitter.arguments;
  const selector = text === undefined ? undefined : selectorOf(text);
  return selector === undefined ? undefined : { selector, parts: part };
}

function splitterNamed(name: ts.Identifier): ts.Expression | undefined {
  const binding = bindingOf(name);
  if (binding === undefined) {
    return undefined;
  }
  return ts.isParameter(binding) ? splitterOfEffect(binding) : binding.initializer;
}

// The `splitText()` call of `splitText(…).addEffect((text) => …)`, or of the constant that `.addEffect` is called on.
function splitterOfEffect(parameter: ts.ParameterDeclaration): ts.Expression | undefined {
  const added = parameter.parent.parent;
  if (!ts.isCallExpression(added) || !ts.isPropertyAccessExpression(added.expression) || added.expression.name.text !== 'addEffect') {
    return undefined;
  }
  const splitter = added.expression.expression;
  return ts.isIdentifier(splitter) ? constantValue(splitter) : splitter;
}

// The selector of `'.box'`, `document.querySelector('.box')`, `utils.$('.box')`, or a constant that is one of these.
function selectorOf(targets: ts.Expression): string | undefined {
  const written = ts.isIdentifier(targets) ? constantValue(targets) : targets;
  if (written === undefined) {
    return undefined;
  }
  if (ts.isStringLiteralLike(written)) {
    return written.text;
  }
  if (!ts.isCallExpression(written)) {
    return undefined;
  }
  const name = calledName(written);
  const [first] = written.arguments;
  const queries = name === 'querySelector' || name === 'querySelectorAll' || name === '$';
  return queries && first !== undefined && ts.isStringLiteralLike(first) ? first.text : undefined;
}

function calledName(call: ts.CallExpression): string {
  return ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : call.expression.getText();
}

function constantValue(name: ts.Identifier): ts.Expression | undefined {
  const binding = bindingOf(name);
  return binding !== undefined && ts.isVariableDeclaration(binding) ? binding.initializer : undefined;
}

// The constant or parameter a name means where it is used: the innermost one around it. Undefined for a variable that can
// be given another value, and for anything else a script can declare.
function bindingOf(name: ts.Identifier): ts.VariableDeclaration | ts.ParameterDeclaration | undefined {
  const named = (declared: { readonly name: ts.BindingName }): boolean => ts.isIdentifier(declared.name) && declared.name.text === name.text;
  // Climbs at most as far as the file, whose parent is undefined.
  for (let scope: ts.Node | undefined = name.parent; scope !== undefined; scope = scope.parent) {
    if (ts.isFunctionLike(scope)) {
      const parameter = scope.parameters.find(named);
      if (parameter !== undefined) {
        return parameter;
      }
    } else if (ts.isBlock(scope) || ts.isSourceFile(scope)) {
      const declaration = scope.statements
        .flatMap((statement) => (ts.isVariableStatement(statement) ? statement.declarationList.declarations : []))
        .find(named);
      if (declaration !== undefined) {
        return (ts.getCombinedNodeFlags(declaration) & ts.NodeFlags.Const) === 0 ? undefined : declaration;
      }
    }
  }
  return undefined;
}

/** When a call that moves something plays: a step when its timeline does. */
export function movingTrigger(call: MovingCall): AnimationTrigger | undefined {
  const trigger = triggerOf(call.timeline ?? call);
  return trigger === 'load' && loops(call) ? 'loop' : trigger;
}

/** Whether an animation starts over for good. One in a timeline ends, or the timeline never would. */
export function loops({ parameters, timeline }: Pick<MovingCall, 'parameters' | 'timeline'>): boolean {
  const loop = timeline === undefined ? valueOf(parameters, 'loop') : undefined;
  return loop?.kind === ts.SyntaxKind.TrueKeyword && valueOf(parameters, 'autoplay') === undefined;
}

/** Undefined for an animation that something other than the page, the scroll or a pointer starts. */
export function triggerOf({ call, parameters }: Pick<TimelineCall, 'call' | 'parameters'>): AnimationTrigger | undefined {
  const autoplay = parameters === undefined ? undefined : valueOf(parameters, 'autoplay');
  if (autoplay === undefined || autoplay.kind === ts.SyntaxKind.TrueKeyword) {
    // Made as a pointer event arrives, or else as the page starts.
    return triggerOfEvents(eventsAround(call)) ?? 'load';
  }
  if (autoplay.kind === ts.SyntaxKind.FalseKeyword) {
    return triggerOfEvents(eventsPlaying(call));
  }
  const scrolls = ts.isCallExpression(autoplay) && autoplay.expression.getText() === 'onScroll';
  return scrolls ? 'view' : undefined;
}

function triggerOfEvents(events: readonly string[]): AnimationTrigger | undefined {
  if (events.some((event) => HOVER_EVENTS.has(event))) {
    return 'hover';
  }
  return events.includes('click') ? 'click' : undefined;
}

function eventsAround(call: ts.Node): readonly string[] {
  const events: string[] = [];
  // Climbs at most as far as the file, whose parent is undefined.
  for (let node: ts.Node | undefined = call.parent; node !== undefined; node = node.parent) {
    events.push(...eventOf(node));
  }
  return events;
}

// The events whose listeners name the variable the animation is kept in, within the block that variable lives in.
function eventsPlaying(call: ts.CallExpression): readonly string[] {
  const declaration = call.parent;
  if (!ts.isVariableDeclaration(declaration) || !ts.isIdentifier(declaration.name)) {
    return [];
  }
  const name = declaration.name.text;
  let scope: ts.Node = declaration;
  while (!ts.isBlock(scope) && !ts.isSourceFile(scope)) {
    scope = scope.parent; // Ends at the file, which every node is in.
  }
  const events: string[] = [];
  visit(scope, (node) => {
    const event = eventOf(node);
    if (event.length > 0 && names(node, name)) {
      events.push(...event);
    }
  });
  return events;
}

function eventOf(node: ts.Node): readonly string[] {
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression) || node.expression.name.text !== 'addEventListener') {
    return [];
  }
  const [event] = node.arguments;
  return event !== undefined && ts.isStringLiteralLike(event) ? [event.text] : [];
}

function names(root: ts.Node, name: string): boolean {
  let found = false;
  visit(root, (node) => {
    if (ts.isIdentifier(node) && node.text === name) {
      found = true;
    }
  });
  return found;
}

export function propertyName(name: ts.PropertyName): string | undefined {
  if (!ts.isIdentifier(name) && !ts.isStringLiteralLike(name)) {
    return undefined;
  }
  return SAME_PROPERTY[name.text] ?? name.text;
}

/** The properties that a call changes, by their Anime.js names. */
export function movesOf(parameters: ts.ObjectLiteralExpression): readonly string[] {
  const names = parameters.properties.flatMap((property) => (property.name === undefined ? [] : (propertyName(property.name) ?? [])));
  return [...new Set(names)].filter((name) => !PLAYBACK.has(name) && !/^on[A-Z]/.test(name));
}

export function valueOf(parameters: ts.ObjectLiteralExpression, name: string): ts.Expression | undefined {
  for (const property of parameters.properties) {
    if (ts.isPropertyAssignment(property) && propertyName(property.name) === name) {
      return property.initializer;
    }
  }
  return undefined;
}
