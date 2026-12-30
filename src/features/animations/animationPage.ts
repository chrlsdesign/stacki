// What an animation needs of the open page or component, read from its tree: the name the element already has, the
// script the file already loads, and what to call an element that has no name yet.
import type { EditorNode } from '../../editor/pageView';
import {
  ANIMATE_ATTRIBUTE,
  animationScriptFor,
  animationScriptIn,
  isAnimationTarget,
  newTarget,
  type AnimatedElement,
} from '../../../shared/properties/animations/animationsContract';

export interface AnimationPlace {
  readonly script: string;
  /** `missing`: the file has no `<script>` that loads it yet. */
  readonly tag: 'present' | 'missing';
}

/**
 * What can be done with the selection. A component that takes any HTML attribute (most of a Lumos site) hands the name to
 * its element, so this one use of it is animated; `component` is one that does not, and is opened to animate inside it.
 */
export type AnimationSubject =
  | { readonly kind: 'none' }
  | { readonly kind: 'component' }
  /** `target` is the name it has, `newTarget` the one it would get. */
  | { readonly kind: 'element'; readonly nodeId: string; readonly target: string | undefined; readonly newTarget: string; readonly script: string };

// They have no box of their own on the page, or are the page itself.
const UNSUITED_TAGS: ReadonlySet<string> = new Set(['html', 'head', 'body', 'slot', 'template', 'meta', 'link', 'title', 'Fragment', '']);

export function animationSubject(
  node: EditorNode | undefined,
  nodes: readonly EditorNode[],
  file: string | undefined,
  component: { readonly extendsTag?: string | undefined } | undefined,
): AnimationSubject {
  if (node === undefined || file?.endsWith('.astro') !== true || node.id === 'layout') {
    return { kind: 'none' };
  }
  if (node.kind === 'component') {
    if (node.name === 'Fragment') {
      return { kind: 'none' };
    }
    // Astro's own Image and Picture, and a tag kept in a variable, put every attribute on their element.
    if (node.astroAsset !== true && !node.dynamicTag && component?.extendsTag === undefined) {
      return { kind: 'component' };
    }
  } else if (node.kind !== 'element' || UNSUITED_TAGS.has(String(node.name))) {
    return { kind: 'none' };
  }
  const named = node.props?.[ANIMATE_ATTRIBUTE];
  if (named !== undefined && (named.type !== 'string' || !isAnimationTarget(named.value))) {
    return { kind: 'none' }; // Written by hand as code: its name is not known here.
  }
  return {
    kind: 'element',
    nodeId: node.id,
    target: named?.value,
    newTarget: newTarget(file, animationNoun(String(node.name)), animationTargets(nodes)),
    script: animationPlace(nodes, file).script,
  };
}

/** The element as a selector in a script can name it: what is written on it, and the classes it has on the canvas. */
export function animatedElement(node: EditorNode, renderedClasses: readonly string[]): AnimatedElement {
  const attributes: Record<string, string> = {};
  for (const [name, prop] of Object.entries(node.props ?? {})) {
    if (prop.type === 'string') {
      attributes[name] = prop.value;
    }
  }
  const written = (attributes['class'] ?? '').split(/\s+/).filter((name) => name !== '');
  return {
    tag: node.kind === 'element' ? node.name : attributes['tag'],
    classes: [...new Set([...written, ...renderedClasses])],
    attributes,
  };
}

export function animationPlace(nodes: readonly EditorNode[], file: string): AnimationPlace {
  for (const node of everyNode(nodes)) {
    const script = node.kind === 'raw' && node.name === 'script' ? animationScriptIn(node.inner ?? '', file) : undefined;
    if (script !== undefined) {
      return { script, tag: 'present' };
    }
  }
  return { script: animationScriptFor(file), tag: 'missing' };
}

export function animationTargets(nodes: readonly EditorNode[]): ReadonlySet<string> {
  const targets = new Set<string>();
  for (const node of everyNode(nodes)) {
    const named = node.props?.[ANIMATE_ATTRIBUTE];
    if (named?.type === 'string') {
      targets.add(named.value);
    }
  }
  return targets;
}

/** The word for a tag in an animation's name, which the editor lists: `h1` says less than `heading`. */
export function animationNoun(tag: string): string {
  if (/^h[1-6]$/.test(tag)) {
    return 'heading';
  }
  const words: Readonly<Record<string, string>> = { a: 'link', img: 'image', li: 'item', p: 'text', ul: 'list', ol: 'list' };
  return words[tag.toLowerCase()] ?? tag;
}

function everyNode(nodes: readonly EditorNode[]): readonly EditorNode[] {
  const all: EditorNode[] = [...nodes];
  // Grows as it is walked: each node of the page is added once, by its parent.
  for (const node of all) {
    all.push(...(node.children ?? []));
  }
  return all;
}
