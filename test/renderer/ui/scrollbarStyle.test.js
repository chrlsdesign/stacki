// Goal: no part of Stacki's own UI draws the operating system's scrollbar. The app styles every bar once, with
// `::-webkit-scrollbar` (src/app/styles.css). Chromium 121 and later ignores all of that on any element that also sets
// `scrollbar-width` (other than `none`) or `scrollbar-color`, and draws its own bar there: on a Mac set to always show
// scrollbars, a chunky light one. A line in the Style panel once did that.
//
// Method: two halves. The sheets: every stylesheet and inline style of Desktop, Studio and the demo is scanned for
// the two properties; the only place they may appear is inside `@supports not selector(::-webkit-scrollbar)`, which
// only a browser without the WebKit pseudo-elements (Firefox) reads. Pages that cannot load the app's stylesheet (the
// recovery page, the apps' UI kit) are checked to carry the rules themselves. The layout: boxes that
// overflow, with the app's stylesheets, drawn in a hidden Electron window forced to classic scrollbars, because jsdom lays nothing out.
// STACKI_SCROLLBAR_SHOTS=<directory> also saves a picture of that window there. Without Electron the layout half is
// skipped, as cssCodeScroll.test.js does.

'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ROOT, repoPath } = require('../../helpers/sources.js');
const { classicScrollbarArguments } = require('../../helpers/classicScrollbars.js');
const { runElectronProbe } = require('../../helpers/electronProbe.js');

// The app-wide `::-webkit-scrollbar` size (--scrollbar-size, src/app/styles.css).
const BAR_PX = 8;
// A runaway guard on the walk of src/, studio/src/ and studio/demo/ (about 2,500 entries on 2026-12-01), not a budget.
const FILES_MAX = 50_000;
const FALLBACK = /@supports not selector\(::-webkit-scrollbar\)\s*\{/g;

const failures = [];
const check = (what, condition, detail) => {
  if (!condition) {
    failures.push(`  ${what}${detail === undefined ? '' : `\n    ${detail}`}`);
  }
};

// ── The sheets ──────────────────────────────────────────────────────────────
const SKIPPED = new Set(['node_modules', 'vendor', 'generated', 'dist']);

function sourceFiles(directory) {
  const found = fs
    .readdirSync(directory, { recursive: true })
    .filter((name) => /\.(css|ts|tsx|html)$/.test(name) && !name.split(path.sep).some((part) => SKIPPED.has(part)))
    .map((name) => path.join(directory, name));
  assert.ok(found.length <= FILES_MAX, 'scrollbarStyle: the source tree stays within its bound');
  return found;
}

/** The text without comments and without the Firefox-only `@supports` blocks. */
function withoutFallback(text) {
  let rest = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (let match = new RegExp(FALLBACK.source).exec(rest); match !== null; match = new RegExp(FALLBACK.source).exec(rest)) {
    let depth = 1;
    let index = match.index + match[0].length;
    for (; index < rest.length && depth > 0; index += 1) {
      depth += rest[index] === '{' ? 1 : rest[index] === '}' ? -1 : 0;
    }
    assert.equal(depth, 0, 'scrollbarStyle: the @supports block closes');
    rest = rest.slice(0, match.index) + rest.slice(index);
  }
  return rest;
}

/** Each declaration that would hand a bar back to the browser. `none` hides it, which is allowed. */
function nativeBarDeclarations(text) {
  const declarations = /(?<![\w-])(scrollbar-width|scrollbar-color|scrollbarWidth|scrollbarColor)['"]?\s*:\s*([^;}\n,]+)/g;
  return [...withoutFallback(text).matchAll(declarations)]
    .filter(([, property, value]) => !(/width/i.test(property) && /^['"]?none\b/.test(value.trim())))
    .map(([whole]) => whole.trim());
}

assert.deepEqual(nativeBarDeclarations('.a { scrollbar-width: thin; }'), ['scrollbar-width: thin']);
assert.deepEqual(nativeBarDeclarations('.a { scrollbar-color: red blue; }'), ['scrollbar-color: red blue']);
assert.deepEqual(nativeBarDeclarations("const style = { scrollbarWidth: 'thin' };"), ["scrollbarWidth: 'thin'"]);
assert.deepEqual(nativeBarDeclarations('.a { scrollbar-width: none; }'), []);
assert.deepEqual(nativeBarDeclarations('@supports not selector(::-webkit-scrollbar) { * { scrollbar-width: thin; } }'), []);

// Page frames are the person's page, not Stacki's UI (pageFrameSurfaces.test.js holds what each one does).
const scanned = ['src', 'studio/src', 'studio/demo'].flatMap((directory) => sourceFiles(repoPath(directory)));
scanned.push(repoPath('index.html'), repoPath('electron/app/recoveryPage.ts'));
assert.ok(scanned.length > 100, 'scrollbarStyle: the scan found the sources');
for (const file of scanned) {
  const found = nativeBarDeclarations(fs.readFileSync(file, 'utf8'));
  check(`${path.relative(ROOT, file)}: leaves every bar to ::-webkit-scrollbar`, found.length === 0, found.join(' | '));
}

const read = (file) => fs.readFileSync(repoPath(file), 'utf8');
check('the app’s stylesheet gives Firefox the same colors', new RegExp(FALLBACK.source).test(read('src/app/styles.css')));
check('the recovery page, which loads no stylesheet, styles its own bar', read('electron/app/recoveryPage.ts').includes('::-webkit-scrollbar-thumb'));
check('the apps’ UI kit styles the bars of its popups', read('src/features/apps/uiKit/kitHost.css').includes('.stacki-ui ::-webkit-scrollbar-thumb'));

// ── Real layout ─────────────────────────────────────────────────────────────
function report() {
  if (failures.length > 0) {
    console.error(`scrollbar style: ${failures.length} failure(s)\n${failures.join('\n')}`);
    process.exit(1);
  }
}

async function layout() {
  const esbuild = require('esbuild');
  const electronPath = (() => {
    try {
      return require('electron');
    } catch {
      return undefined;
    }
  })();
  if (typeof electronPath !== 'string') {
    report();
    console.log('scrollbar style: sheets ok; layout skipped — no Electron to lay it out in');
    return;
  }
  const buildDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-scrollbars-'));
  try {
    const entry = `
      import React from 'react'
      import { createRoot } from 'react-dom/client'
      import './src/app/styles.css'
      import './src/features/style/tokens.css'
      import './src/features/style/utilities.css'
      import './src/features/style/embedEditor.css'
      import './studio/src/features/ai/chat.css'

      const rows = Array.from({ length: 20 }, (_, index) => <div key={index}>Row {index} of a list that is longer than its box</div>)
      createRoot(document.getElementById('root')).render(
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, background: 'var(--bg-panel)', padding: 8, width: 260 }}>
          <div className="chat-transcript other" style={{ height: 80, overflowY: 'auto', scrollbarGutter: 'stable' }}>{rows}</div>
          <div className="other" style={{ width: 218, height: 60, overflow: 'auto', scrollbarGutter: 'stable', whiteSpace: 'nowrap' }}>{rows}</div>
          <textarea className="other" rows={3} readOnly style={{ width: 218, scrollbarGutter: 'stable' }} value={'a line\\n'.repeat(12)} />
        </div>,
      )
    `;
    await esbuild.build({
      stdin: { contents: entry, resolveDir: ROOT, loader: 'jsx' },
      outfile: path.join(buildDirectory, 'bundle.js'),
      bundle: true,
      format: 'iife',
      jsx: 'automatic',
      loader: { '.png': 'dataurl', '.svg': 'dataurl', '.ttf': 'dataurl', '.woff2': 'dataurl' },
      define: { 'process.env.NODE_ENV': '"production"' },
      logLevel: 'silent',
    });
    fs.writeFileSync(
      path.join(buildDirectory, 'index.html'),
      '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="bundle.css"><body style="overflow:hidden"><div id="root"></div><script src="bundle.js"></script></body>',
    );
    const measurePath = path.join(buildDirectory, 'measure.js');
    fs.writeFileSync(measurePath, `(${measure.toString()})()`);
    const shots = process.env.STACKI_SCROLLBAR_SHOTS ?? '';
    const scriptPath = path.join(buildDirectory, 'probe.js');
    fs.writeFileSync(
      scriptPath,
      `const { app, BrowserWindow } = require('electron');
const { capturePageRetrying } = require(${JSON.stringify(repoPath('test/helpers/capturePage.js'))});
       const fs = require('node:fs');
       const path = require('node:path');
       app.setPath('userData', ${JSON.stringify(path.join(buildDirectory, 'user-data'))});
       app.on('window-all-closed', () => app.quit());
       app.whenReady().then(async () => {
         const win = new BrowserWindow({ show: false, width: 300, height: 480, useContentSize: true });
         await win.loadFile(${JSON.stringify(path.join(buildDirectory, 'index.html'))});
         const { pollUntil } = require(${JSON.stringify(repoPath('test/helpers/waitFor.js'))});
         await pollUntil({
           what: 'the boxes drawn',
           read: () => win.webContents.executeJavaScript("document.querySelectorAll('.other').length"),
           until: (count) => count === 3,
         });
         await win.webContents.executeJavaScript('document.fonts.ready.then(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))');
         const out = await win.webContents.executeJavaScript(fs.readFileSync(${JSON.stringify(measurePath)}, 'utf8'));
         const shots = ${JSON.stringify(shots)};
         if (shots !== '') {
           fs.mkdirSync(shots, { recursive: true });
           fs.writeFileSync(path.join(shots, 'overflow.png'), (await capturePageRetrying(win.webContents)).toPNG());
         }
         console.log(JSON.stringify(out));
         app.quit();
       });`,
    );
    const environment = { ...process.env };
    delete environment.ELECTRON_RUN_AS_NODE;
    const run = runElectronProbe(electronPath, [scriptPath, '--use-mock-keychain', ...classicScrollbarArguments()], {
      env: environment,
      timeoutMs: 90_000,
    });
    const line = (run.stdout || '').split('\n').find((text) => text.trim().startsWith('{'));
    if (line === undefined) {
      check('the probe ran in a browser', false, (run.stderr || run.stdout || '').slice(0, 600));
    } else {
      assertLayout(JSON.parse(line));
    }
  } finally {
    fs.rmSync(buildDirectory, { recursive: true, force: true });
  }
  report();
  console.log('scrollbar style: ok');
}

function assertLayout({ others }) {
  check('three overflowing boxes were measured', others.length === 3, JSON.stringify(others));
  for (const box of others) {
    check(`${box.name}: draws the app’s bar`, box.nativeBar === false && box.barPx === BAR_PX, JSON.stringify(box));
  }
}

// Runs in the page, so it can only use what it declares.
function measure() {
  const nativeBar = (element) => {
    const style = getComputedStyle(element);
    return !['auto', 'none'].includes(style.scrollbarWidth) || style.scrollbarColor !== 'auto';
  };
  const others = [...document.querySelectorAll('.other')].map((element) => ({
    name: `${element.tagName.toLowerCase()}.${element.className}`,
    nativeBar: nativeBar(element),
    barPx: element.offsetWidth - element.clientWidth - parseFloat(getComputedStyle(element).borderLeftWidth) * 2,
  }));
  return { others };
}

layout().catch((error) => {
  console.error(error);
  process.exit(1);
});
