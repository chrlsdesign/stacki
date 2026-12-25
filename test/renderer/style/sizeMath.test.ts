// Goal: plain math typed into a size field becomes its answer, and nothing that already is CSS ever changes.
// Method: drive the pure model (src/features/style/model/sizeMath.ts) with typed texts per property. The first
// table is math and its answer; the second is CSS that looks like math and must stay as typed; the last cases
// pin what a commit writes for untouched text and for a division by zero.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import type * as SizeMathModule from '../../../src/features/style/model/sizeMath.ts';

const loadRenderer: unknown = createRequire(import.meta.url)('../../helpers/rendererModule.js');

const isLoader = (value: unknown): value is (file: string) => unknown => typeof value === 'function';
const isSizeMathModule = (value: unknown): value is typeof SizeMathModule =>
  typeof value === 'object' &&
  value !== null &&
  'sizeMath' in value &&
  typeof value.sizeMath === 'function' &&
  'committedText' in value &&
  typeof value.committedText === 'function';

function sizeMathModule(): typeof SizeMathModule {
  assert.ok(isLoader(loadRenderer), 'the renderer loader is a function');
  const loaded = loadRenderer('src/features/style/model/sizeMath.ts');
  assert.ok(isSizeMathModule(loaded), 'the module exports the math and the commit');
  return loaded;
}

const { sizeMath, committedText } = sizeMathModule();

const ANSWERS: ReadonlyArray<readonly [prop: string | undefined, typed: string, answer: string]> = [
  ['width', '190/16rem', '11.875rem'],
  ['width', '190rem/16', '11.875rem'],
  ['width', ' 190 / 16rem ', '11.875rem'],
  ['height', '100/3svh', '33.33333svh'],
  ['height', '50*2dvh', '100dvh'],
  ['width', '100%-20%', '80%'],
  ['width', '10px+5', '15px'],
  ['width', '10px - 5px', '5px'],
  ['width', '10-5px', '5px'],
  ['width', '2+3*4px', '14px'],
  ['width', '100/2/5px', '10px'],
  ['margin-top', '10*-2px', '-20px'],
  ['margin-top', '-8-8px', '-16px'],
  ['margin-top', '5px-5px', '0px'],
  ['margin-top', '0*-5px', '0px'],
  ['width', '.5*3em', '1.5em'],
  ['width', '0.1+0.2rem', '0.3rem'],
  ['width', '190/16REM', '11.875REM'],
  ['width', '190/16rem !important', '11.875rem !important'],
  ['line-height', '24/16', '1.5'],
  ['border-radius', '24/16rem', '1.5rem'],
  ['--space', '190/16rem', '11.875rem'],
  [undefined, '190/16rem', '11.875rem'],
];

const CSS_AS_TYPED: ReadonlyArray<readonly [prop: string | undefined, typed: string]> = [
  ['width', ''],
  ['width', '20rem'],
  ['margin-top', '-20px'],
  ['width', 'auto'],
  ['width', 'calc(190 / 16 * 1rem)'],
  ['width', 'var(--a)/2'],
  ['width', 'clamp(1rem, 2vw, 3rem)'],
  ['width', '(190-30)/16rem'],
  ['width', '190/'],
  ['width', '190/16foo'],
  ['width', '10px + 1rem'],
  ['width', '190px/16rem'],
  ['margin', '10px -5px'],
  ['margin', '10px 5px'],
  ['aspect-ratio', '16/9'],
  ['aspect-ratio', '16 / 9'],
  ['grid-area', '1 / 3'],
  ['grid-column', '1/-1'],
  ['border-radius', '10px / 5px'],
  ['border-radius', '10px/0'],
  ['--ratio', '16/9'],
  ['--radius', '10px/5px'],
  ['--released', '2026-12-25'],
  [undefined, '16/9'],
  ['color', '#123-456'],
  ['width', '999999999999*999999999999px'],
];

test('plain math becomes its answer in the unit typed', () => {
  for (const [prop, typed, answer] of ANSWERS) {
    assert.deepEqual(sizeMath(typed, prop), { kind: 'result', text: answer }, `${String(prop)}: ${typed}`);
  }
});

test('anything that is CSS, unfinished or ambiguous stays as typed', () => {
  for (const [prop, typed] of CSS_AS_TYPED) {
    assert.deepEqual(sizeMath(typed, prop), { kind: 'none' }, `${String(prop)}: ${typed}`);
    assert.equal(committedText(typed, 'before', prop), typed);
  }
});

test('a division by zero puts the earlier value back', () => {
  assert.deepEqual(sizeMath('10/0px', 'width'), { kind: 'impossible' });
  assert.deepEqual(sizeMath('0/0px', 'width'), { kind: 'impossible' });
  assert.equal(committedText('10/0px', '20rem', 'width'), '20rem');
  assert.equal(committedText('10/0px', '', 'width'), '');
});

test('text nobody changed is never rewritten', () => {
  assert.equal(committedText('190/16rem', '190/16rem', 'width'), '190/16rem');
  assert.equal(committedText('190/16rem', '', 'width'), '11.875rem');
});

test('a long sum is read to its end', () => {
  const terms = 20_000;
  assert.deepEqual(sizeMath(`${'1+'.repeat(terms)}1px`, 'width'), { kind: 'result', text: `${terms + 1}px` });
});
