// The guide's own sentences. They are English only, on purpose, where the rest of the app is in every language: each new
// effect adds some here, and a library that asks for eighteen translations of each would stop growing. The names of the
// effects and of the tab's fields come from the translated strings, as they are in the Animation tab.
export const GUIDE_TEXT = {
  title: 'Animation guide',
  start: 'Start here',
  entrances: 'Entrances',
  textEffects: 'For text and children',
  reactions: 'Hover and click',
  loops: 'Loops',
  shaders: 'Shaders',
  setup: 'Setup',
  select: 'Select',
  use: 'Use these settings',
  changes: 'What you can change',
  code: 'The code it adds',
  wrap: 'This component does not pass an animation on to what is in it. Put it in a div and select the div, or open the component and select an element there.',
  dismiss: 'Clear the settings from the guide',
} as const;

export interface StartWords {
  readonly tab: string;
  readonly when: string;
  readonly what: string;
  readonly add: string;
  readonly interact: string;
}

/** The basic setup, with the app's own words for what to press. */
export function startSteps({ tab, when, what, add, interact }: StartWords): readonly string[] {
  return [
    'Select an element on the page, like in Webflow.',
    `Open the ${tab} tab on the right, beside Settings.`,
    `Under “${when}”, pick when it plays. That is the trigger in Webflow Interactions. Under “${what}”, pick what it does.`,
    `Press “${add}”. The code goes in your site, in src/scripts/animations.`,
    `To fine-tune it, press “${interact}” above the page. The Anime.js editor opens there, and its Save button writes your changes to the code.`,
  ];
}

export const START_NOTE =
  'The Animation ID is only a name, to find the animation by in the editor. Stacki fills one in. New sites have Anime.js already; in an older one, install the animejs package first.';

export function changesNote(interact: string): string {
  return `Change these in the Anime.js editor (press “${interact}”) or in the code.`;
}

export function filledIn(name: string): string {
  return `From the guide: ${name}`;
}
