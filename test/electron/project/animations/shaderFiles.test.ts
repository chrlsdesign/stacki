// Goal: a script whose animation uses a shader effect loads the script that draws it, and one that no longer does loads
// nothing extra. Method: animations are added, changed and taken back as the tab does, each result is given its imports,
// and the files named are read from where the app ships them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { withAnimation } from '#dist/electron/project/animations/animationScript.js';
import { shaderFile, withShaders } from '#dist/electron/project/animations/shaderFiles.js';
import { SHADER_EFFECTS } from '#dist/shared/properties/animations/animationsContract.js';

const name = 'src/scripts/animations/pages/index.js';
const IMPORT = "import '../../shaders/liquid.js';";

function added(effect: 'liquid' | 'lift', source?: string): string {
  const draft = { target: 'home-image', trigger: 'hover', effect, parts: undefined, container: undefined, id: `Image ${effect}` } as const;
  const next = withAnimation(source, draft, new Set());
  assert.ok(next.ok);
  return next.value.source;
}

test('a shader effect brings its import, once, after the others', () => {
  const source = added('liquid');
  const shaded = withShaders({ name, source });
  assert.ok(shaded.source.startsWith(`import { animate, engine } from 'animejs';\n${IMPORT}\n`), shaded.source);
  assert.deepEqual(shaded.files, ['src/scripts/shaders/images.js', 'src/scripts/shaders/liquid.js']);
  assert.equal(withShaders({ name, source: shaded.source }).source, shaded.source);
  assert.equal(shaded.source.replace(`${IMPORT}\n`, ''), source, 'nothing else moves');
});

test('it goes with the last animation that uses it', () => {
  const plain = added('lift');
  assert.deepEqual(withShaders({ name, source: plain }), { source: plain, files: [] });
  const shaded = withShaders({ name, source: added('liquid', plain) }).source;
  assert.ok(shaded.includes(IMPORT));
  assert.equal(withShaders({ name, source: plain.replace("'animejs';\n", `'animejs';\n${IMPORT}\n`) }).source, plain);
  // A value kept in a comment asks for nothing.
  assert.ok(!withShaders({ name, source: `${plain}/* '--liquid': 1 */\n` }).source.includes(IMPORT));
});

test("a script of the person's own keeps its line endings and its imports", () => {
  const own = "import { animate } from 'animejs';\r\n\r\nanimate('.photo', { '--liquid': 1 });\r\n";
  const shaded = withShaders({ name: 'src/scripts/motion.js', source: own });
  assert.equal(shaded.source, own.replace("'animejs';", "'animejs';\r\nimport './shaders/liquid.js';"));
  const none = "animate('.photo', { '--liquid': 1 });\n";
  assert.equal(withShaders({ name: 'src/scripts/motion.js', source: none }).source, `import './shaders/liquid.js';\n${none}`);
  const taken = "import * as liquid from './shaders/liquid.js';\nliquid.start();\n";
  assert.equal(withShaders({ name: 'src/scripts/motion.js', source: taken }).source, taken);
  assert.deepEqual(withShaders({ name, source: 'const = broken' }), { source: 'const = broken', files: [] });
});

test('every shader effect has its files in the app', () => {
  for (const effect of SHADER_EFFECTS) {
    for (const file of ['images', effect]) {
      assert.match(shaderFile(`src/scripts/shaders/${file}.js`).toString('utf8'), /Made by Stacki/);
    }
  }
});
