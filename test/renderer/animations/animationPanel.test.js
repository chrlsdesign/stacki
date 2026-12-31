// Goal: the Animation tab always says what it is for, suggests an id nobody has to type, and sends the id a person did
// type; and it fills the same choices in for an animation that is there, to change it in place. Method: mount the real panel in jsdom over a stubbed bridge that lists one animation, and use its fields.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { JSDOM } = require('jsdom');
const { ROOT, repoPath } = require('../../helpers/sources.js');

const directory = repoPath('node_modules/.stacki-test/animation-panel');
fs.mkdirSync(directory, { recursive: true });
const output = path.join(directory, 'panel.cjs');
buildSync({
  stdin: { contents: "export { AnimationPanel } from './src/features/animations/AnimationPanel';", resolveDir: ROOT, loader: 'ts' },
  outfile: output,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client'],
  loader: { '.css': 'empty' },
  logLevel: 'silent',
});

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost', pretendToBeVisual: true });
for (const name of ['window', 'document', 'HTMLElement', 'Element', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent', 'FocusEvent']) {
  global[name] = name === 'window' ? dom.window : dom.window[name];
}
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { AnimationPanel } = require(output);

const SCRIPT = 'src/scripts/animations/pages/index.js';
const ELEMENT = {
  kind: 'element',
  nodeId: 'h',
  target: 'home-heading',
  newTarget: 'home-heading',
  script: SCRIPT,
  scripts: [SCRIPT],
  file: 'src/pages/index.astro',
  parts: ['words', 'lines'],
  around: [],
};
const LISTED = [{ id: 'Home heading slide up', target: 'home-heading', trigger: 'load' }];
const OWN = {
  script: SCRIPT,
  index: 0,
  id: 'Home heading slide up',
  code: '{}',
  selector: '[data-animate="home-heading"]',
  trigger: 'load',
  moves: ['opacity', 'y'],
  own: true,
};
const BY_HAND = { ...OWN, script: 'src/scripts/motion.js', id: undefined, selector: '.box', trigger: 'click', moves: ['rotate'], own: false };
const TAG = { tag: 'h1', classes: [], attributes: {} };

async function mount(subject, animations = [], timelines = []) {
  const calls = [];
  let listed = animations;
  let heard = () => undefined;
  dom.window.avb = {
    onPageMaybeChanged: (listener) => {
      heard = listener;
      return () => {
        heard = () => undefined;
      };
    },
    listAnimations: async () => ({ ok: true, value: LISTED }),
    listElementAnimations: async () => ({ ok: true, value: listed }),
    listTimelines: async () => ({ ok: true, value: timelines }),
  };
  const record =
    (name, answer) =>
    async (...values) => {
      calls.push([name, ...values]);
      return answer;
    };
  const root = createRoot(document.getElementById('root'));
  const props = {
    projectPath: '/site',
    subject,
    title: 'h1',
    element: TAG,
    pathFor: () => undefined,
    revision: '0',
    onRefused: (message) => calls.push(['refused', message]),
  };
  const handlers = {
    onAdd: record('add', 'done'),
    onUpdate: record('update', 'done'),
    onRemove: record('remove'),
    onRename: record('rename', 'done'),
    onName: record('name', 'done'),
  };
  await act(async () => root.render(React.createElement(AnimationPanel, { ...props, ...handlers })));
  return {
    calls,
    inputs: () => [...document.querySelectorAll('input[type="text"]')],
    unmount: () => act(async () => root.unmount()),
    // The script is saved by something else, such as the Anime.js editor.
    save: (next) =>
      act(async () => {
        listed = next;
        heard({ external: true });
      }),
  };
}

async function type(input, value) {
  const set = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    set.call(input, value);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}

// The page here draws nothing, so it has no scrolling; an open dropdown shows its chosen row by it.
dom.window.HTMLElement.prototype.scrollIntoView = () => undefined;

// What a choice says, without the options that do not apply to it.
const said = (choice) => Object.fromEntries(Object.entries(choice).filter(([, value]) => value !== undefined));

const press = (element) => act(async () => element.click());

test('with nothing to animate the tab says what to do', async () => {
  const nothing = await mount({ kind: 'none' });
  assert.match(document.body.textContent, /Select an element/);
  await nothing.unmount();
  const component = await mount({ kind: 'component' });
  assert.match(document.body.textContent, /Open this component/);
  await component.unmount();
});

test('the id is suggested, free, and left to Stacki unless the person types one', async () => {
  const panel = await mount(ELEMENT);
  const field = panel.inputs().at(-1);
  assert.equal(field.value, 'Home heading slide up 2', 'the first is taken by the listed animation');
  const add = document.querySelector('.animations-add');
  await press(add);
  assert.deepEqual(panel.calls.pop(), [
    'add',
    'h',
    { trigger: 'load', effect: 'slide-up', parts: undefined, containerId: undefined, id: undefined, timeline: undefined, order: undefined, scroll: undefined },
  ]);
  await type(field, ' Hero title ');
  await press(add);
  assert.deepEqual(panel.calls.pop(), [
    'add',
    'h',
    {
      trigger: 'load',
      effect: 'slide-up',
      parts: undefined,
      containerId: undefined,
      id: 'Hero title',
      timeline: undefined,
      order: undefined,
      scroll: undefined,
    },
  ]);
  assert.equal(field.value, 'Home heading slide up 2', 'the next one starts from a suggestion again');
  await panel.unmount();
});

test('a listed animation is renamed when its field is left, and not when nothing changed or it is emptied', async () => {
  const panel = await mount(ELEMENT, [OWN]);
  const [field] = panel.inputs();
  assert.equal(field.value, 'Home heading slide up');
  const leave = () => act(async () => field.dispatchEvent(new dom.window.FocusEvent('focusout', { bubbles: true })));
  await leave();
  await type(field, '  ');
  await leave();
  assert.deepEqual(panel.calls, []);
  assert.equal(field.value, 'Home heading slide up');
  await type(field, 'Headline');
  await leave();
  assert.deepEqual(panel.calls, [['rename', SCRIPT, 'Home heading slide up', 'Headline']]);
  await panel.unmount();
});

test('an element with an animation is not asked for an id: the same time joins it, another time makes a new one', async () => {
  const panel = await mount(ELEMENT, [OWN, BY_HAND]);
  assert.equal(panel.inputs().length, 2, 'one for each animation, none in the form');
  const add = document.querySelector('.animations-add');
  assert.match(add.textContent, /Home heading slide up/);
  await press(add);
  assert.equal(panel.calls.pop()[2].id, 'Home heading slide up');
  await press(document.querySelector('[aria-label="Plays"]'));
  const hover = [...document.querySelectorAll('[role="option"]')].find((option) => option.textContent.includes('On hover'));
  await press(hover);
  assert.equal(add.textContent, 'Add animation');
  await press(add);
  assert.deepEqual(panel.calls.pop()[2], {
    trigger: 'hover',
    effect: 'grow',
    parts: undefined,
    containerId: undefined,
    id: undefined,
    timeline: undefined,
    order: undefined,
    scroll: undefined,
  });
  await panel.unmount();
});

test('an animation written by hand says what it does and where it is, and can be given an id but not removed', async () => {
  const panel = await mount(ELEMENT, [BY_HAND]);
  const [field, asked] = panel.inputs();
  assert.equal(field.value, '');
  assert.ok(asked, 'without an id on any, the form asks for one');
  assert.match(document.body.textContent, /On click · rotate · motion\.js/);
  assert.equal(document.querySelectorAll('.animation-row [aria-label="Remove animation"]').length, 0);
  await type(field, 'Box');
  await act(async () => field.dispatchEvent(new dom.window.FocusEvent('focusout', { bubbles: true })));
  assert.deepEqual(panel.calls.pop(), ['name', { ...BY_HAND, parts: undefined, timeline: undefined, recipe: undefined }, 'Box']);
  await panel.unmount();
});

async function choose(label, wanted) {
  await press(document.querySelector(`[aria-label="${label}"]`));
  const options = [...document.querySelectorAll('[role="option"]')];
  await press(options.find((option) => option.textContent.includes(wanted)));
  return options.map((option) => option.textContent);
}

test('a new timeline is named for the page, and takes the first step with when it plays', async () => {
  const panel = await mount(ELEMENT, [], [{ id: 'Home timeline', script: SCRIPT, trigger: 'load' }]);
  await choose('Timeline', 'New timeline');
  assert.equal(document.querySelector('[aria-label="Timeline name"]').value, 'Home timeline 2');
  await choose('Plays', 'When scrolled into view');
  assert.equal((await choose('Animate', 'Text by words')).includes('Text by lines'), false, 'a timeline cannot hold lines');
  await press(document.querySelector('.animations-add'));
  const [, , choice] = panel.calls.pop();
  assert.deepEqual(choice.timeline, { kind: 'new', id: 'Home timeline 2' });
  assert.deepEqual([choice.trigger, choice.parts], ['view', 'words']);
  assert.equal(document.querySelectorAll('[aria-label="Timeline name"]').length, 0, 'the form is back to an animation on its own');
  await panel.unmount();
});

test('a step plays when its timeline does, so it is asked where it starts instead', async () => {
  const step = { ...OWN, timeline: 'Menu', trigger: 'hover' };
  const panel = await mount(ELEMENT, [step], [{ id: 'Menu', script: 'src/scripts/motion.js', trigger: 'hover' }]);
  assert.match(document.body.textContent, /On hover · Menu · opacity, y/);
  assert.equal(document.querySelector('.animations-add').textContent, 'Add animation', 'an effect on its own never joins a step');
  await choose('Timeline', 'Menu');
  assert.equal(document.querySelectorAll('[aria-label="Plays"]').length, 0);
  await choose('Starts', 'Together');
  await press(document.querySelector('.animations-add'));
  const [, , choice] = panel.calls.pop();
  assert.deepEqual(choice.timeline, { kind: 'existing', id: 'Menu', script: 'src/scripts/motion.js', start: 'with' });
  assert.deepEqual([choice.trigger, choice.effect], ['hover', 'grow']);
  await press(document.querySelector('.animation-row [aria-label="Remove animation"]'));
  assert.equal(panel.calls.pop()[1].timeline, 'Menu');
  await panel.unmount();
});

test('text that one animation splits is not split again; its children and the whole element still can be', async () => {
  const chars = { ...OWN, parts: 'chars' };
  const panel = await mount({ ...ELEMENT, parts: ['children', 'words', 'chars'] }, [chars]);
  const add = () => press(document.querySelector('.animations-add'));
  await choose('Plays', 'On hover');
  for (const parts of ['Text by words', 'Text by characters']) {
    await choose('Animate', parts);
    await add();
    const [name, message] = panel.calls.pop();
    assert.equal(name, 'refused');
    assert.match(message, /Home heading slide up/);
  }
  await choose('Timeline', 'New timeline');
  await add();
  assert.equal(panel.calls.pop()[0], 'refused', 'a step would split it too');
  await choose('Timeline', 'None');
  for (const parts of ['Children', 'The whole element']) {
    await choose('Animate', parts);
    await add();
    assert.equal(panel.calls.pop()[0], 'add');
  }
  await choose('Plays', 'On page load');
  await choose('Animate', 'Text by characters');
  await add();
  assert.equal(panel.calls.pop()[2].id, 'Home heading slide up', 'the same time and parts join the animation');
  await panel.unmount();
});

test('order is asked for parts and scroll behaviour for scrolling, and neither for what joins an animation', async () => {
  const panel = await mount(ELEMENT, [OWN]);
  const fields = () => ['Order', 'Scroll behavior'].map((label) => document.querySelectorAll(`[aria-label="${label}"]`).length);
  const add = async () => {
    await press(document.querySelector('.animations-add'));
    return said(panel.calls.pop()[2]);
  };
  assert.deepEqual(fields(), [0, 0]);
  await choose('Plays', 'When scrolled into view');
  await choose('Scroll behavior', 'Follow');
  await choose('Animate', 'Text by words');
  await choose('Order', 'Random');
  await choose('Effect', 'Rise from a mask');
  assert.deepEqual(await add(), { trigger: 'view', effect: 'mask-up', parts: 'words', order: 'random', scroll: 'follow' });
  await choose('Animate', 'The whole element');
  await choose('Plays', 'On page load');
  assert.deepEqual(fields(), [0, 0]);
  assert.deepEqual(await add(), { trigger: 'load', effect: 'fade-in', id: 'Home heading slide up' });
  await choose('Plays', 'All the time');
  assert.deepEqual(await add(), { trigger: 'loop', effect: 'float' });
  await choose('Timeline', 'New timeline');
  assert.equal((await choose('Plays', 'On hover')).includes('All the time, in a loop'), false);
  await panel.unmount();
});

const RECIPE = { trigger: 'load', effect: 'slide-up', order: 'first', scroll: undefined, container: undefined, start: undefined, shape: 'stacki' };
const CHARS = { ...OWN, parts: 'chars', recipe: RECIPE };
const shows = (label) => document.querySelector(`[aria-label="${label}"]`)?.textContent;
const button = () => document.querySelector('.animations-add');

test('an animation fills the choices in, and Update writes other ones into it', async () => {
  const panel = await mount({ ...ELEMENT, parts: ['words', 'chars'] }, [CHARS]);
  assert.deepEqual([shows('Plays'), shows('Animate'), shows('Order'), shows('Effect')], ['On page load', 'Text by characters', 'From the first', 'Slide up']);
  assert.equal(button().textContent, 'Update animation');
  assert.equal(button().disabled, true, 'nothing to update yet');
  await choose('Animate', 'Text by words');
  await press(button());
  const [name, animation, revision] = panel.calls.pop();
  assert.deepEqual([name, animation.id], ['update', OWN.id]);
  const same = { container: { kind: 'same' } };
  assert.deepEqual(said(revision), { trigger: 'load', parts: 'words', effect: 'slide-up', order: 'first', ...same });
  await choose('Animate', 'Text by characters');
  assert.equal(button().disabled, true, 'back to what it is');
  await choose('Plays', 'On hover');
  assert.equal(shows('Effect'), 'Grow', 'an entrance is nothing to do on hover');
  await press(button());
  assert.deepEqual(said(panel.calls.pop()[2]), { trigger: 'hover', parts: 'chars', effect: 'grow', order: 'first', ...same });
  await panel.unmount();
});

test('what the tab does not know of an animation reads Custom and is not sent', async () => {
  const recipe = { ...RECIPE, trigger: 'view', effect: undefined, scroll: undefined, container: '#panel', shape: 'custom' };
  const panel = await mount({ ...ELEMENT, parts: ['words'] }, [{ ...BY_HAND, id: 'Box', trigger: 'view', recipe }]);
  assert.deepEqual([shows('Effect'), shows('Scroll behavior'), shows('Scroll container')], ['Custom', 'Custom', '#panel']);
  assert.equal(shows('Animate'), undefined, 'code of the person’s own is not split');
  assert.equal((await choose('Plays', 'On page load')).length, 2, 'nor does it get a pointer’s code around it');
  assert.equal(shows('Effect'), 'Custom');
  await choose('Effect', 'Fade in');
  await press(button());
  assert.deepEqual(said(panel.calls.pop()[2]), { trigger: 'load', effect: 'fade-in', container: { kind: 'same' } });
  await panel.unmount();
});

test('a row or New animation picks what the choices are of', async () => {
  const step = { ...CHARS, index: 1, id: 'Step', parts: undefined, timeline: 'Intro', recipe: { ...RECIPE, order: undefined, start: 'after' } };
  const panel = await mount({ ...ELEMENT, parts: ['words', 'chars'] }, [CHARS, step]);
  const rows = () => [...document.querySelectorAll('.animation-when')];
  const pressed = () => rows().map((row) => row.getAttribute('aria-pressed'));
  assert.deepEqual(pressed(), ['true', 'false']);
  await press(rows()[1]);
  assert.deepEqual(pressed(), ['false', 'true']);
  assert.equal(shows('Plays'), undefined, 'a step plays with its timeline');
  await choose('Starts', 'Together');
  await choose('Animate', 'Text by words');
  await press(button());
  assert.equal(panel.calls.pop()[0], 'refused', 'the other one splits this text');
  await choose('Animate', 'The whole element');
  await press(button());
  assert.equal(panel.calls.pop()[2].start, 'with');
  await press([...document.querySelectorAll('button')].find((other) => other.textContent === 'New animation'));
  assert.deepEqual(pressed(), ['false', 'false']);
  assert.notEqual(shows('Timeline'), undefined, 'the form for another one');
  await panel.unmount();
});

test('an animation saved in the Anime.js editor meanwhile is changed as it is now', async () => {
  const panel = await mount({ ...ELEMENT, parts: ['words', 'chars'] }, [CHARS]);
  await panel.save([{ ...CHARS, code: '{ duration: 400 }' }]);
  await choose('Effect', 'Pop in');
  await press(button());
  assert.equal(panel.calls.pop()[1].code, '{ duration: 400 }');
  await panel.unmount();
});
