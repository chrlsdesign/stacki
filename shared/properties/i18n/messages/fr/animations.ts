// French `animations` strings. Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/animations';

export const messages = {
  'animations.add': 'Ajouter une animation',
  'animations.added': '« {name} » ajoutée. Cliquez sur « {interact} » sur le canevas pour l’affiner.',
  'animations.effect.fade': 'Estomper',
  'animations.effect.fadeIn': 'Apparaître',
  'animations.effect.grow': 'Agrandir',
  'animations.effect.lift': 'Soulever',
  'animations.effect.slideDown': 'Glisser vers le bas',
  'animations.effect.slideLeft': 'Glisser vers la gauche',
  'animations.effect.slideRight': 'Glisser vers la droite',
  'animations.effect.slideUp': 'Glisser vers le haut',
  'animations.effect.tilt': 'Incliner',
  'animations.effect.zoomIn': 'Zoom avant',
  'animations.extended': 'Ajouté à « {name} » dans {file}.',
  'animations.id': 'ID de l’animation',
  'animations.idTip': 'Le nom sous lequel l’éditeur Anime.js affiche cette animation. Saisissez un nom existant pour la compléter.',
  'animations.openComponent': 'Ouvrez ce composant pour animer les éléments qu’il contient.',
  'animations.problem.changed': 'Le script d’animation a changé au même moment. Réessayez.',
  'animations.problem.filesystem': 'Stacki n’a pas pu lire ou enregistrer le script d’animation.',
  'animations.problem.idCode': 'Stacki ne peut pas compléter l’animation qui a cet ID. Modifiez son code ou choisissez un autre ID.',
  'animations.problem.idElement': 'L’animation qui a cet ID anime un autre élément. Sélectionnez cet élément ou choisissez un autre ID.',
  'animations.problem.idSame': 'L’animation qui a cet ID fait déjà exactement cela.',
  'animations.problem.idTaken': 'Une autre animation a déjà cet ID. Choisissez-en un autre.',
  'animations.problem.idTrigger': 'L’animation qui a cet ID se lance à un autre moment. Choisissez ici le même moment ou un autre ID.',
  'animations.problem.missing': 'Cette animation n’est plus dans le script.',
  'animations.problem.noPackage': 'Ce site n’a pas Anime.js. Installez d’abord le paquet animejs.',
  'animations.problem.scriptCode': 'Le script d’animation contient du code que Stacki ne peut pas modifier. Modifiez-le dans le panneau Fichiers.',
  'animations.remove': 'Retirer l’animation',
  'animations.selectElement': 'Sélectionnez un élément de la page pour l’animer.',
  'animations.tab': 'Animation', // same
  'animations.title': 'Animations', // same
  'animations.trigger.click': 'Au clic',
  'animations.trigger.hover': 'Au survol',
  'animations.trigger.load': 'Au chargement de la page',
  'animations.trigger.view': 'À l’apparition au défilement',
  'animations.tune': 'Cliquez sur « {interact} » sur le canevas pour l’affiner dans l’éditeur Anime.js.',
  'animations.what': 'Effet',
  'animations.when': 'Lecture',
} as const satisfies CatalogOf<MessageKey>;
