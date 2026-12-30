// German `animations` strings. Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/animations';

export const messages = {
  'animations.add': 'Animation hinzufügen',
  'animations.added': '„{name}“ hinzugefügt. Drücke auf der Arbeitsfläche auf „{interact}“, um sie fein abzustimmen.',
  'animations.effect.fade': 'Verblassen',
  'animations.effect.fadeIn': 'Einblenden',
  'animations.effect.grow': 'Vergrößern',
  'animations.effect.lift': 'Anheben',
  'animations.effect.slideDown': 'Nach unten gleiten',
  'animations.effect.slideLeft': 'Nach links gleiten',
  'animations.effect.slideRight': 'Nach rechts gleiten',
  'animations.effect.slideUp': 'Nach oben gleiten',
  'animations.effect.tilt': 'Neigen',
  'animations.effect.zoomIn': 'Hineinzoomen',
  'animations.id': 'Animations-ID',
  'animations.idTip': 'Der Name, unter dem der Anime.js-Editor diese Animation anzeigt.',
  'animations.openComponent': 'Öffne diese Komponente, um die Elemente darin zu animieren.',
  'animations.problem.changed': 'Das Animationsskript wurde gleichzeitig geändert. Versuche es noch einmal.',
  'animations.problem.filesystem': 'Stacki konnte das Animationsskript nicht lesen oder speichern.',
  'animations.problem.idTaken': 'Eine andere Animation hat diese ID schon. Wähle eine andere.',
  'animations.problem.missing': 'Diese Animation ist nicht mehr im Skript.',
  'animations.problem.noPackage': 'Diese Website hat kein Anime.js. Installiere zuerst das Paket animejs.',
  'animations.problem.scriptCode': 'Das Animationsskript enthält Code, den Stacki nicht ändern kann. Bearbeite es im Dateien-Panel.',
  'animations.remove': 'Animation entfernen',
  'animations.selectElement': 'Wähle ein Element auf der Seite aus, um es zu animieren.',
  'animations.tab': 'Animation', // same
  'animations.title': 'Animationen',
  'animations.trigger.click': 'Beim Klicken',
  'animations.trigger.hover': 'Beim Darüberfahren',
  'animations.trigger.load': 'Beim Laden der Seite',
  'animations.trigger.view': 'Beim Scrollen ins Bild',
  'animations.tune': 'Drücke auf der Arbeitsfläche auf „{interact}“, um sie im Anime.js-Editor fein abzustimmen.',
  'animations.what': 'Effekt',
  'animations.when': 'Abspielen',
} as const satisfies CatalogOf<MessageKey>;
