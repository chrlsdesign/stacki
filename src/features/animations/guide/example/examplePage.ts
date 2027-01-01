// The page one example of the animation guide plays in (animationExample.html), shown in a frame of the guide's panel. It
// is a small page of a site: an element with the name its script finds it by, room to scroll when it is the scroll that
// plays it, and the script Stacki would write for it. The address says which example, `#slide-up`.
import { examples } from 'virtual:animation-examples';
import { ANIMATE_ATTRIBUTE } from '../../../../../shared/properties/animations/animationsContract';
import { EXAMPLE_TARGETS, GUIDE_ENTRIES, type ExampleStage } from '../guideEntries';
import { escapeMessage, exampleMessage } from '../exampleMessage';
import { startAutopilot } from './autopilot';
import './example.css';

const ART_COUNT = 6;
const ITEM_COUNT = 6;

// Sample words, as a template has them: the page stands for a person's own, so they are not Stacki's to translate.
const HEADLINE = 'Make it move';
const SENTENCE = 'Words that come in one after another';

function element(tag: string, className: string, children: readonly (HTMLElement | string)[] = []): HTMLElement {
  const made = document.createElement(tag);
  made.className = className;
  made.append(...children);
  return made;
}

// Drawn here and not files: a shader may only read an image the page is allowed to, which no file on the disk is.
function art(index: number): HTMLElement {
  const hue = Math.round((index * 360) / ART_COUNT);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="hsl(${hue} 80% 62%)"/><stop offset="1" stop-color="hsl(${hue + 70} 75% 30%)"/></linearGradient></defs>
    <rect width="480" height="360" fill="url(#g)"/>
    <circle cx="${130 + index * 40}" cy="140" r="86" fill="hsl(${hue + 30} 95% 82%)"/>
    <path d="M0 300 L150 170 L260 280 L350 210 L480 320 V360 H0Z" fill="hsl(${hue + 90} 60% 18%)"/>
  </svg>`;
  const image = document.createElement('img');
  image.alt = '';
  image.width = 480;
  image.height = 360;
  image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  return image;
}

function counted(count: number, make: (index: number) => HTMLElement): readonly HTMLElement[] {
  return Array.from({ length: count }, (_, index) => make(index));
}

// The elements an animation moves, each to be named in the order of EXAMPLE_TARGETS.
function animated(stage: ExampleStage): readonly HTMLElement[] {
  switch (stage) {
    case 'any':
      return [element('div', 'card', [element('strong', '', [HEADLINE]), element('span', 'line'), element('span', 'line short')])];
    case 'text':
      return [element('p', 'words', [SENTENCE])];
    case 'items':
      return [
        element(
          'div',
          'items',
          counted(ITEM_COUNT, () => element('div', 'item')),
        ),
      ];
    case 'image':
      return [element('div', 'picture', [art(0)])];
    case 'images':
      return [element('div', 'pictures', counted(ART_COUNT, art))];
    case 'blob':
      return [element('div', 'blob')];
    case 'timeline':
      return [element('p', 'words', [HEADLINE]), element('div', 'copy', [element('span', 'line'), element('span', 'line short')]), element('div', 'button')];
    default: {
      const exhaustive: never = stage;
      return exhaustive;
    }
  }
}

async function show(id: string): Promise<void> {
  const entry = GUIDE_ENTRIES.find((candidate) => candidate.id === id);
  const example = examples[id];
  if (entry === undefined || example === undefined) {
    throw new Error(`Animation example: none is called ${id}`);
  }
  const moving = animated(entry.stage);
  for (const [index, target] of EXAMPLE_TARGETS.entries()) {
    moving[index]?.setAttribute(ANIMATE_ATTRIBUTE, target);
  }
  const stage = element('main', `stage ${entry.choices.effect}`, moving);
  document.body.append(stage);
  if (entry.choices.trigger === 'view') {
    document.body.classList.add('scrolls');
  }
  await example.start();
  // To the guide that shows it. The page is a file, which has no origin to name.
  parent.postMessage(exampleMessage({ id, code: example.code, values: example.values }), '*');
  const [target] = moving;
  // For a person who asked for less motion nothing plays by itself; what they do still does.
  if (target !== undefined && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    startAutopilot(entry.choices, target);
  }
}

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    parent.postMessage(escapeMessage(), '*');
  }
});
void show(decodeURIComponent(location.hash.slice(1)));
