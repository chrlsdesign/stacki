// What a running example tells the guide around it (example/examplePage.ts): the code it runs, as a site would have it, and
// that Escape was pressed in it, as the guide does not hear the keys of a frame.
// It comes from the frame and not from a module of its own, because that code is made with the page while the app is built.
import { list, object, record, text } from '../../../../shared/core/boundary';

const KIND = 'stacki-animation-example';
const ESCAPE_KIND = 'stacki-animation-example-escape';

/** A parameter of the animation, as its code has it: `duration`, `800`. */
export interface ExampleValue {
  readonly name: string;
  readonly value: string;
}

export interface ExampleCode {
  /** The guide entry's id. */
  readonly id: string;
  readonly code: string;
  readonly values: readonly ExampleValue[];
}

export function exampleMessage(example: ExampleCode): unknown {
  return { kind: KIND, ...example };
}

export function escapeMessage(): unknown {
  return { kind: ESCAPE_KIND };
}

export function isEscapeMessage(message: unknown): boolean {
  return typeof message === 'object' && message !== null && record(message)['kind'] === ESCAPE_KIND;
}

/** Undefined for a message that is something else's: every frame and the app itself post to the same window. */
export function exampleCodeIn(message: unknown): ExampleCode | undefined {
  if (typeof message !== 'object' || message === null || record(message)['kind'] !== KIND) {
    return undefined;
  }
  return object({ id: text, code: text, values: list(object({ name: text, value: text })) })(message);
}
