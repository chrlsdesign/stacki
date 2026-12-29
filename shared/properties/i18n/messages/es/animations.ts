// Spanish `animations` strings. Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/animations';

export const messages = {
  'animations.add': 'Añadir animación',
  'animations.added': '«{name}» añadida. Pulsa «{interact}» en el lienzo para ajustarla.',
  'animations.effect.fade': 'Atenuar',
  'animations.effect.fadeIn': 'Aparecer',
  'animations.effect.grow': 'Agrandar',
  'animations.effect.lift': 'Elevar',
  'animations.effect.slideDown': 'Deslizar hacia abajo',
  'animations.effect.slideLeft': 'Deslizar a la izquierda',
  'animations.effect.slideRight': 'Deslizar a la derecha',
  'animations.effect.slideUp': 'Deslizar hacia arriba',
  'animations.effect.tilt': 'Inclinar',
  'animations.effect.zoomIn': 'Acercar',
  'animations.openComponent': 'Abre este componente para animar los elementos que contiene.',
  'animations.problem.changed': 'El script de animación cambió al mismo tiempo. Inténtalo de nuevo.',
  'animations.problem.filesystem': 'Stacki no pudo leer ni guardar el script de animación.',
  'animations.problem.missing': 'Esa animación ya no está en el script.',
  'animations.problem.noPackage': 'Este sitio no tiene Anime.js. Instala primero el paquete animejs.',
  'animations.problem.scriptCode': 'El script de animación tiene código que Stacki no puede cambiar. Edítalo en el panel Archivos.',
  'animations.remove': 'Quitar animación',
  'animations.title': 'Animaciones',
  'animations.trigger.click': 'Al hacer clic',
  'animations.trigger.hover': 'Al pasar el cursor',
  'animations.trigger.load': 'Al cargar la página',
  'animations.trigger.view': 'Al aparecer con el scroll',
  'animations.tune': 'Pulsa «{interact}» en el lienzo para ajustarla en el editor de Anime.js.',
  'animations.what': 'Efecto',
  'animations.when': 'Se reproduce',
} as const satisfies CatalogOf<MessageKey>;
