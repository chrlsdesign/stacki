// Korean `animations` strings. Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/animations';

export const messages = {
  'animations.add': '애니메이션 추가',
  'animations.added': '“{name}” 애니메이션을 추가했습니다. 세부 조정하려면 캔버스에서 “{interact}”을(를) 누르세요.',
  'animations.effect.fade': '흐리게',
  'animations.effect.fadeIn': '페이드 인',
  'animations.effect.grow': '확대',
  'animations.effect.lift': '들어 올리기',
  'animations.effect.slideDown': '아래로 슬라이드',
  'animations.effect.slideLeft': '왼쪽으로 슬라이드',
  'animations.effect.slideRight': '오른쪽으로 슬라이드',
  'animations.effect.slideUp': '위로 슬라이드',
  'animations.effect.tilt': '기울이기',
  'animations.effect.zoomIn': '줌 인',
  'animations.openComponent': '안에 있는 요소에 애니메이션을 적용하려면 이 컴포넌트를 여세요.',
  'animations.problem.changed': '애니메이션 스크립트가 동시에 변경되었습니다. 다시 시도하세요.',
  'animations.problem.filesystem': 'Stacki가 애니메이션 스크립트를 읽거나 저장하지 못했습니다.',
  'animations.problem.missing': '해당 애니메이션이 더 이상 스크립트에 없습니다.',
  'animations.problem.noPackage': '이 사이트에는 Anime.js가 없습니다. 먼저 animejs 패키지를 설치하세요.',
  'animations.problem.scriptCode': '애니메이션 스크립트에 Stacki가 변경할 수 없는 코드가 있습니다. 파일 패널에서 편집하세요.',
  'animations.remove': '애니메이션 제거',
  'animations.title': '애니메이션',
  'animations.trigger.click': '클릭할 때',
  'animations.trigger.hover': '마우스를 올릴 때',
  'animations.trigger.load': '페이지를 불러올 때',
  'animations.trigger.view': '스크롤하여 보일 때',
  'animations.tune': 'Anime.js 편집기에서 세부 조정하려면 캔버스에서 “{interact}”을(를) 누르세요.',
  'animations.what': '효과',
  'animations.when': '재생 시점',
} as const satisfies CatalogOf<MessageKey>;
