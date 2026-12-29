// Italian `animations` strings. Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/animations';

export const messages = {
  'animations.add': 'Aggiungi animazione',
  'animations.added': '“{name}” aggiunta. Premi “{interact}” sull’area di lavoro per perfezionarla.',
  'animations.effect.fade': 'Attenua',
  'animations.effect.fadeIn': 'Appari',
  'animations.effect.grow': 'Ingrandisci',
  'animations.effect.lift': 'Solleva',
  'animations.effect.slideDown': 'Scorri in basso',
  'animations.effect.slideLeft': 'Scorri a sinistra',
  'animations.effect.slideRight': 'Scorri a destra',
  'animations.effect.slideUp': 'Scorri in alto',
  'animations.effect.tilt': 'Inclina',
  'animations.effect.zoomIn': 'Zoom avanti',
  'animations.openComponent': 'Apri questo componente per animare gli elementi al suo interno.',
  'animations.problem.changed': 'Lo script di animazione è cambiato nello stesso momento. Riprova.',
  'animations.problem.filesystem': 'Stacki non è riuscito a leggere o salvare lo script di animazione.',
  'animations.problem.missing': 'Questa animazione non è più nello script.',
  'animations.problem.noPackage': 'Questo sito non ha Anime.js. Installa prima il pacchetto animejs.',
  'animations.problem.scriptCode': 'Lo script di animazione contiene codice che Stacki non può modificare. Modificalo nel pannello File.',
  'animations.remove': 'Rimuovi animazione',
  'animations.title': 'Animazioni',
  'animations.trigger.click': 'Al clic',
  'animations.trigger.hover': 'Al passaggio del mouse',
  'animations.trigger.load': 'Al caricamento della pagina',
  'animations.trigger.view': 'Quando entra nella vista',
  'animations.tune': 'Premi “{interact}” sull’area di lavoro per perfezionarla nell’editor di Anime.js.',
  'animations.what': 'Effetto',
  'animations.when': 'Riproduzione',
} as const satisfies CatalogOf<MessageKey>;
