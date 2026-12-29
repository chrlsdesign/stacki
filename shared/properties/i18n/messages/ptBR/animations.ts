// Brazilian Portuguese `animations` strings. Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/animations';

export const messages = {
  'animations.add': 'Adicionar animação',
  'animations.added': '“{name}” adicionada. Clique em “{interact}” na área de edição para ajustá-la.',
  'animations.effect.fade': 'Esmaecer',
  'animations.effect.fadeIn': 'Surgir',
  'animations.effect.grow': 'Aumentar',
  'animations.effect.lift': 'Elevar',
  'animations.effect.slideDown': 'Deslizar para baixo',
  'animations.effect.slideLeft': 'Deslizar para a esquerda',
  'animations.effect.slideRight': 'Deslizar para a direita',
  'animations.effect.slideUp': 'Deslizar para cima',
  'animations.effect.tilt': 'Inclinar',
  'animations.effect.zoomIn': 'Aproximar',
  'animations.openComponent': 'Abra este componente para animar os elementos dentro dele.',
  'animations.problem.changed': 'O script de animação mudou ao mesmo tempo. Tente novamente.',
  'animations.problem.filesystem': 'O Stacki não conseguiu ler ou salvar o script de animação.',
  'animations.problem.missing': 'Essa animação não está mais no script.',
  'animations.problem.noPackage': 'Este site não tem o Anime.js. Instale primeiro o pacote animejs.',
  'animations.problem.scriptCode': 'O script de animação tem código que o Stacki não consegue alterar. Edite-o no painel Arquivos.',
  'animations.remove': 'Remover animação',
  'animations.title': 'Animações',
  'animations.trigger.click': 'Ao clicar',
  'animations.trigger.hover': 'Ao passar o mouse',
  'animations.trigger.load': 'Ao carregar a página',
  'animations.trigger.view': 'Ao aparecer na rolagem',
  'animations.tune': 'Clique em “{interact}” na área de edição para ajustá-la no editor do Anime.js.',
  'animations.what': 'Efeito',
  'animations.when': 'Reprodução',
} as const satisfies CatalogOf<MessageKey>;
