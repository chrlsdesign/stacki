// The style guide's page and what it says to the app. The page is a temporary one in `.stacki/canvas/`, the folder of the
// component canvas (never in the site, git or a build), drawn by the site's own dev server: so its variables, fonts and
// styles are the live ones, and a saved variable reaches it as it reaches any open page, without loading again.
//
// The page itself holds only the site's buttons, which need the server. The rest is HTML the app sends it
// (styleGuideMarkup.ts) and sends again when a variable is added, renamed or removed. The script here puts that in place,
// gives each theme its copy of the buttons, and measures what the samples come out as, again after every style change.
import { assert } from '../../../shared/core/assert';
import { EMPTY_CANVAS_CONTEXT, type CanvasPageContext } from '../../../shared/properties/canvasPageContext';
import { STYLE_GUIDE_MARK } from '../../../shared/properties/defaultsCanvas';
import { BUTTONS_PLACE } from './styleGuideMarkup';
import { STYLE_GUIDE_TEXT } from './styleGuideText';

const MESSAGES = {
  ready: 'stacki:style-guide-ready',
  show: 'stacki:style-guide-show',
  pick: 'stacki:style-guide-pick',
  close: 'stacki:style-guide-close',
} as const;

export type FrameMessage =
  | { readonly kind: 'ready' }
  | { readonly kind: 'close' }
  | { readonly kind: 'pick'; readonly file: string; readonly group: number; readonly name: string }
  | undefined;

/** What the frame said, or undefined for a message that is not the guide's. */
export function frameMessage(input: unknown): FrameMessage {
  if (typeof input !== 'object' || input === null || !('type' in input)) {
    return undefined;
  }
  if (input.type === MESSAGES.ready) {
    return { kind: 'ready' };
  }
  if (input.type === MESSAGES.close) {
    return { kind: 'close' };
  }
  if (input.type !== MESSAGES.pick || !('file' in input) || !('group' in input) || !('name' in input)) {
    return undefined;
  }
  const { file, group, name } = input;
  if (typeof file !== 'string' || typeof name !== 'string') {
    return undefined;
  }
  return typeof group === 'number' && Number.isSafeInteger(group) && group >= 0 ? { kind: 'pick', file, group, name } : undefined;
}

export function showMessage(html: string): { readonly type: string; readonly html: string } {
  return { type: MESSAGES.show, html };
}

export interface GuideButton {
  readonly label: string;
  /** The instance as Astro markup. */
  readonly markup: string;
}

export interface GuidePageInput {
  readonly buttons: readonly GuideButton[];
  /** The import lines the buttons need. */
  readonly imports: readonly string[];
  /** What the page on the canvas gets from its layout: its theme, its fonts and its stylesheets. */
  readonly context: CanvasPageContext | undefined;
}

export function styleGuidePage({ buttons, imports, context }: GuidePageInput): string {
  assert(!FRAME_SCRIPT.includes('</'), 'The style guide script never closes its element');
  const { html, body, inlineStyles, sheets, definitions } = context ?? EMPTY_CANVAS_CONTEXT;
  const source = `${STYLE_GUIDE_MARK} Removed when the guide closes; never edited.
import 'virtual:stacki-component-preview-styles';
import { contextStyles, htmlAttributes, bodyAttributes } from 'virtual:stacki-component-preview-context';
${imports.join('\n')}
const page = ${JSON.stringify({ html, body, inlineStyles, sheets, definitions })};
const labels = ${JSON.stringify(buttons.map(({ label }) => label))};
const css = ${JSON.stringify(FRAME_STYLES)};
const script = ${JSON.stringify(FRAME_SCRIPT)};
---
<html {...{ ...htmlAttributes, ...page.html }}>
<head>
<meta charset="utf-8" />
{page.inlineStyles.map((text) => <style is:inline set:html={text}></style>)}
{page.sheets.map((sheet) => <link rel="stylesheet" href={sheet.href} data-sg-sheet={sheet.source ?? ''} />)}
</head>
<body {...{ ...bodyAttributes, ...page.body }}>
{page.definitions.length > 0 && <svg aria-hidden="true" width="0" height="0" style="position: absolute" set:html={page.definitions.join('')}></svg>}
{contextStyles.map((text) => <style is:inline set:html={text}></style>)}
<style is:inline set:html={css}></style>
<sg-guide></sg-guide>
<sg-source hidden>
${buttons.map(({ markup }, index) => `<sg-button><sg-stage>${markup}</sg-stage><sg-name>{labels[${String(index)}]}</sg-name></sg-button>`).join('\n')}
</sg-source>
<script is:inline set:html={script}></script>
</body>
</html>
`;
  assert(source.startsWith(STYLE_GUIDE_MARK), 'The style guide page opens with its frontmatter');
  return source;
}

// The guide's own elements are `sg-…`, so no rule of the site names them, and what the site could still say to every
// element (a font, a letter spacing) is said again here. Colors follow the theme the element is in.
const FRAME_STYLES = `
html { overflow: auto; scrollbar-gutter: stable; }
body { display: block !important; margin: 0 !important; padding: 0 !important; min-height: 100vh; }
sg-guide { display: block; box-sizing: border-box; max-width: 1400px; margin: 0 auto; padding: 32px; }
sg-source[hidden] { display: none !important; }
sg-title, sg-heading, sg-name, sg-value, sg-reference, sg-note { display: block; margin: 0; font: 400 12px/1.4 system-ui, sans-serif; letter-spacing: 0; text-transform: none; text-align: start; }
sg-section { display: block; margin: 0 0 56px; }
sg-title { margin: 0 0 16px; font-size: 20px; font-weight: 600; }
sg-heading { margin: 20px 0 8px; font-weight: 600; }
sg-tiles + sg-theme { margin-top: 24px !important; }
sg-heading:first-child { margin-top: 0; }
sg-note { opacity: 0.7; font-size: 13px; }
sg-value, sg-reference { opacity: 0.65; overflow-wrap: anywhere; }
sg-name { font-weight: 500; overflow-wrap: anywhere; }
sg-theme { display: block !important; box-sizing: border-box; width: auto !important; padding: 20px !important; margin: 0 0 16px !important; border-radius: 12px; border: 1px solid color-mix(in srgb, currentcolor 14%, transparent); }
sg-tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(128px, 1fr)); gap: 16px; }
sg-tile { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
sg-caption { display: block; min-width: 0; }
sg-swatch, sg-corner, sg-shadow { display: block; box-sizing: border-box; height: 72px; border: 1px solid color-mix(in srgb, currentcolor 14%, transparent); }
sg-swatch, sg-shadow { border-radius: 8px; }
sg-corner { border: 2px solid currentcolor; }
sg-shadow { background: Canvas; }
sg-row { display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 16px; align-items: center; padding: 8px 0; }
sg-bar { display: block; max-width: 100%; height: 16px; border-radius: 3px; background: currentcolor; opacity: 0.8; }
sg-text, sg-font { display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 4px 16px; align-items: baseline; padding: 14px 0; border-top: 1px solid color-mix(in srgb, currentcolor 14%, transparent); }
sg-font sg-caption { grid-row: span 2; }
sg-sample { display: block; min-width: 0; overflow-wrap: anywhere; }
sg-buttons { display: flex; flex-wrap: wrap; gap: 24px 32px; align-items: flex-end; }
sg-button { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
sg-stage { display: block; }
sg-button sg-name { opacity: 0.65; font-weight: 400; }
[data-sg-file] { cursor: pointer; }
[data-sg-file]:hover sg-name { text-decoration: underline; }
[data-sg-file]:focus-visible { outline: 2px solid currentcolor; outline-offset: 4px; border-radius: 4px; }
@media (max-width: 600px) { sg-row, sg-text, sg-font { grid-template-columns: minmax(0, 1fr); } }
`;

const FRAME_SCRIPT = `(function () {
  var guide = document.querySelector('sg-guide');
  var source = document.querySelector('sg-source');
  var tell = function (message) { window.parent.postMessage(message, '*'); };
  var root = document.documentElement;

  // The dev server's own copy of a stylesheet follows its file, so the page's other copy of the same one steps aside.
  var own = new Set();
  document.querySelectorAll('style[data-vite-dev-id]').forEach(function (style) { own.add(style.getAttribute('data-vite-dev-id')); });
  document.querySelectorAll('link[data-sg-sheet]').forEach(function (link) {
    if (!own.has(link.getAttribute('data-sg-sheet'))) return;
    var off = function () { if (link.sheet) link.sheet.disabled = true; };
    off();
    link.addEventListener('load', off);
  });

  // A color in any notation as the hex a person copies: the browser paints one pixel with it.
  var pixel = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  var paint = function (color) {
    pixel.clearRect(0, 0, 1, 1);
    pixel.fillStyle = color;
    pixel.fillRect(0, 0, 1, 1);
    return Array.from(pixel.getImageData(0, 0, 1, 1).data);
  };
  // A see-through pixel holds its color only roughly, so the color is painted solid and its opacity told apart.
  var hex = function (color) {
    var opacity = Math.round(paint(color)[3] / 2.55);
    if (opacity === 0) return 'transparent';
    var text = '#' + paint('color(from ' + color + ' srgb r g b / 1)').slice(0, 3).map(function (part) { return part.toString(16).padStart(2, '0'); }).join('');
    return opacity === 100 ? text : text + ' ' + opacity + '%';
  };
  var round = function (number) { return String(Math.round(number * 10) / 10); };

  // A length is measured on a box of that width. A clamp() is a fluid size, so both of its ends are told.
  var ends = function (value) {
    var match = /^clamp\\(([\\s\\S]*)\\)$/.exec(value);
    if (!match) return undefined;
    var parts = [''], depth = 0;
    for (var letter of match[1]) {
      if (letter === ',' && depth === 0) { parts.push(''); continue; }
      depth += letter === '(' ? 1 : letter === ')' ? -1 : 0;
      parts[parts.length - 1] += letter;
    }
    return parts.length === 3 ? [parts[0], parts[2]] : undefined;
  };
  var lengthOf = function (value, place) {
    var probe = document.createElement('sg-probe');
    probe.style.cssText = 'display: block; position: absolute; visibility: hidden; height: 0; max-width: none';
    probe.style.width = 'calc(' + value + ')';
    place.append(probe);
    var width = probe.style.width === '' ? undefined : probe.getBoundingClientRect().width;
    probe.remove();
    return width;
  };
  var length = function (name, place) {
    var value = getComputedStyle(place).getPropertyValue(name).trim();
    if (/^[\\d.]+(%|[a-z]*v[a-z]+)$/.test(value)) return value; // Of the screen or the parent: no one size.
    var range = ends(value);
    var sizes = (range || [value]).map(function (part) { return lengthOf(part, place); });
    if (sizes.includes(undefined)) return value;
    var texts = sizes.map(round);
    return (texts[0] === texts[1] ? texts.slice(1) : texts).join(' → ') + ' px';
  };
  var measured = function (element) {
    var holder = element.parentElement.parentElement;
    var kind = element.getAttribute('data-sg-measure');
    if (kind === 'color') return hex(getComputedStyle(holder.querySelector('sg-swatch')).backgroundColor);
    if (kind === 'family') return getComputedStyle(holder.querySelector('sg-sample')).fontFamily.split(',')[0].replace(/["']/g, '').replace(/-[0-9a-f]{12,}$/, '');
    if (kind === 'text') return round(parseFloat(getComputedStyle(holder.lastElementChild).fontSize)) + ' px';
    return length(element.getAttribute('data-sg-name'), holder);
  };
  // Every size is read before any text is written, so the page is laid out once.
  var measure = function () {
    var values = Array.from(guide.querySelectorAll('[data-sg-measure]'), function (element) { return [element, measured(element)]; });
    values.forEach(function (pair) { if (pair[0].textContent !== pair[1]) pair[0].textContent = pair[1]; });
  };
  var waiting = false;
  var later = function () {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(function () { waiting = false; measure(); });
  };
  new MutationObserver(later).observe(document.head, { childList: true, subtree: true, characterData: true });
  window.addEventListener('resize', later);
  document.fonts.ready.then(later);

  window.addEventListener('message', function (event) {
    if (event.source !== window.parent || !event.data || event.data.type !== '${MESSAGES.show}') return;
    guide.innerHTML = event.data.html;
    guide.querySelectorAll('[${BUTTONS_PLACE}]').forEach(function (place) {
      if (source.children.length === 0) {
        var note = document.createElement('sg-note');
        note.textContent = ${JSON.stringify(STYLE_GUIDE_TEXT.noButtons)};
        place.append(note);
      }
      for (var button of source.children) place.append(button.cloneNode(true));
    });
    measure();
  });

  var pick = function (event) {
    var picked = event.target.closest('[data-sg-file]');
    if (picked) tell({ type: '${MESSAGES.pick}', file: picked.getAttribute('data-sg-file'), group: Number(picked.getAttribute('data-sg-group')), name: picked.getAttribute('aria-label') });
    return picked;
  };
  // The buttons are samples: pressing one goes nowhere.
  window.addEventListener('click', function (event) { event.preventDefault(); pick(event); }, true);
  window.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') tell({ type: '${MESSAGES.close}' });
    if ((event.key === 'Enter' || event.key === ' ') && pick(event)) event.preventDefault();
  });
  tell({ type: '${MESSAGES.ready}' });
})();`;
