// Polish `animations` strings. Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/animations';

export const messages = {
  'animations.add': 'Dodaj animację',
  'animations.added': 'Dodano „{name}”. Naciśnij „{interact}” na płótnie, aby ją dopracować.',
  'animations.effect.fade': 'Przygaszenie',
  'animations.effect.fadeIn': 'Pojawianie',
  'animations.effect.grow': 'Powiększenie',
  'animations.effect.lift': 'Uniesienie',
  'animations.effect.slideDown': 'Wsuwanie w dół',
  'animations.effect.slideLeft': 'Wsuwanie w lewo',
  'animations.effect.slideRight': 'Wsuwanie w prawo',
  'animations.effect.slideUp': 'Wsuwanie w górę',
  'animations.effect.tilt': 'Przechylenie',
  'animations.effect.zoomIn': 'Przybliżenie',
  'animations.openComponent': 'Otwórz ten komponent, aby animować elementy w jego wnętrzu.',
  'animations.problem.changed': 'Skrypt animacji zmienił się w tym samym czasie. Spróbuj ponownie.',
  'animations.problem.filesystem': 'Stacki nie mógł odczytać ani zapisać skryptu animacji.',
  'animations.problem.missing': 'Tej animacji nie ma już w skrypcie.',
  'animations.problem.noPackage': 'Ta witryna nie ma Anime.js. Najpierw zainstaluj pakiet animejs.',
  'animations.problem.scriptCode': 'Skrypt animacji zawiera kod, którego Stacki nie może zmienić. Edytuj go w panelu Pliki.',
  'animations.remove': 'Usuń animację',
  'animations.title': 'Animacje',
  'animations.trigger.click': 'Po kliknięciu',
  'animations.trigger.hover': 'Po najechaniu',
  'animations.trigger.load': 'Po wczytaniu strony',
  'animations.trigger.view': 'Po przewinięciu do widoku',
  'animations.tune': 'Naciśnij „{interact}” na płótnie, aby dopracować ją w edytorze Anime.js.',
  'animations.what': 'Efekt',
  'animations.when': 'Odtwarzanie',
} as const satisfies CatalogOf<MessageKey>;
