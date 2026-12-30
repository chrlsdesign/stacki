// Dutch `animations` strings. Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/animations';

export const messages = {
  'animations.add': 'Animatie toevoegen',
  'animations.added': '‘{name}’ toegevoegd. Klik op ‘{interact}’ op het canvas om hem te verfijnen.',
  'animations.effect.fade': 'Vervagen',
  'animations.effect.fadeIn': 'Infaden',
  'animations.effect.grow': 'Vergroten',
  'animations.effect.lift': 'Optillen',
  'animations.effect.slideDown': 'Naar beneden schuiven',
  'animations.effect.slideLeft': 'Naar links schuiven',
  'animations.effect.slideRight': 'Naar rechts schuiven',
  'animations.effect.slideUp': 'Naar boven schuiven',
  'animations.effect.tilt': 'Kantelen',
  'animations.effect.zoomIn': 'Inzoomen',
  'animations.id': 'Animatie-ID',
  'animations.idTip': 'De naam waaronder de Anime.js-editor deze animatie toont.',
  'animations.openComponent': 'Open deze component om de elementen erin te animeren.',
  'animations.problem.changed': 'Het animatiescript is tegelijk gewijzigd. Probeer het opnieuw.',
  'animations.problem.filesystem': 'Stacki kon het animatiescript niet lezen of opslaan.',
  'animations.problem.idTaken': 'Een andere animatie heeft deze ID al. Kies een andere.',
  'animations.problem.missing': 'Die animatie staat niet meer in het script.',
  'animations.problem.noPackage': 'Deze site heeft geen Anime.js. Installeer eerst het pakket animejs.',
  'animations.problem.scriptCode': 'Het animatiescript bevat code die Stacki niet kan wijzigen. Bewerk het in het paneel Bestanden.',
  'animations.remove': 'Animatie verwijderen',
  'animations.selectElement': 'Selecteer een element op de pagina om het te animeren.',
  'animations.tab': 'Animatie',
  'animations.title': 'Animaties',
  'animations.trigger.click': 'Bij klikken',
  'animations.trigger.hover': 'Bij aanwijzen',
  'animations.trigger.load': 'Bij laden van de pagina',
  'animations.trigger.view': 'Bij in beeld scrollen',
  'animations.tune': 'Klik op ‘{interact}’ op het canvas om hem te verfijnen in de Anime.js-editor.',
  'animations.what': 'Effect', // same
  'animations.when': 'Speelt af',
} as const satisfies CatalogOf<MessageKey>;
