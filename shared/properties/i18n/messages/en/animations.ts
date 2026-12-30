// English `animations` strings: the right panel's Animation tab (src/features/animations). Alphabetical.
// Each key is a stable dotted name; the other locales hold exactly these keys, checked by the compiler and the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';

export const messages = {
  'animations.add': 'Add animation',
  'animations.added': '“{name}” added. Press “{interact}” to fine-tune it.',
  'animations.effect.fade': 'Fade',
  'animations.effect.fadeIn': 'Fade in',
  'animations.effect.grow': 'Grow',
  'animations.effect.lift': 'Lift',
  'animations.effect.slideDown': 'Slide down',
  'animations.effect.slideLeft': 'Slide left',
  'animations.effect.slideRight': 'Slide right',
  'animations.effect.slideUp': 'Slide up',
  'animations.effect.tilt': 'Tilt',
  'animations.effect.zoomIn': 'Zoom in',
  'animations.id': 'Animation ID',
  'animations.idTip': 'The name the Anime.js editor lists this animation by.',
  'animations.openComponent': 'Open this component to animate the elements inside it.',
  'animations.problem.changed': 'The animation script changed at the same time. Try again.',
  'animations.problem.filesystem': 'Stacki could not read or save the animation script.',
  'animations.problem.idTaken': 'Another animation already has that ID. Pick a different one.',
  'animations.problem.missing': 'That animation is no longer in the script.',
  'animations.problem.noPackage': 'This site does not have Anime.js. Install the animejs package first.',
  'animations.problem.scriptCode': 'The animation script has code Stacki cannot change. Edit it in the Files panel.',
  'animations.remove': 'Remove animation',
  'animations.selectElement': 'Select an element on the page to animate it.',
  'animations.tab': 'Animation',
  'animations.title': 'Animations',
  'animations.trigger.click': 'On click',
  'animations.trigger.hover': 'On hover',
  'animations.trigger.load': 'On page load',
  'animations.trigger.view': 'When scrolled into view',
  'animations.tune': 'Press “{interact}” to fine-tune it in the Anime.js editor.',
  'animations.what': 'Effect',
  'animations.when': 'Plays',
} as const satisfies CatalogOf<`animations.${string}`>;

export type MessageKey = keyof typeof messages;
