// What each choice of an animation is called in the Animation tab.
import type {
  AnimationEffect,
  AnimationParts,
  AnimationTrigger,
  ScrollPlay,
  StaggerOrder,
  StepStart,
} from '../../../shared/properties/animations/animationsContract';
import type { MessageKey } from '../../../shared/properties/i18n/messages/en';

/** Stands for the element itself among the parts, which a dropdown needs a value for. */
export const WHOLE = 'whole' as const;

export const TRIGGER_KEYS: Readonly<Record<AnimationTrigger, MessageKey>> = {
  load: 'animations.trigger.load',
  view: 'animations.trigger.view',
  hover: 'animations.trigger.hover',
  click: 'animations.trigger.click',
  loop: 'animations.trigger.loop',
};

export const EFFECT_KEYS: Readonly<Record<AnimationEffect, MessageKey>> = {
  'fade-in': 'animations.effect.fadeIn',
  'slide-up': 'animations.effect.slideUp',
  'slide-down': 'animations.effect.slideDown',
  'slide-left': 'animations.effect.slideLeft',
  'slide-right': 'animations.effect.slideRight',
  'zoom-in': 'animations.effect.zoomIn',
  'zoom-out': 'animations.effect.zoomOut',
  'pop-in': 'animations.effect.popIn',
  'bounce-in': 'animations.effect.bounceIn',
  'rotate-in': 'animations.effect.rotateIn',
  'flip-in': 'animations.effect.flipIn',
  'blur-in': 'animations.effect.blurIn',
  unveil: 'animations.effect.unveil',
  'circle-in': 'animations.effect.circleIn',
  'skew-up': 'animations.effect.skewUp',
  'swing-in': 'animations.effect.swingIn',
  'mask-up': 'animations.effect.maskUp',
  'gather-in': 'animations.effect.gatherIn',
  'drum-in': 'animations.effect.drumIn',
  decode: 'animations.effect.decode',
  jelly: 'animations.effect.jelly',
  'tilt-3d': 'animations.effect.tilt3d',
  liquid: 'animations.effect.liquid',
  ring: 'animations.effect.ring',
  warp: 'animations.effect.warp',
  develop: 'animations.effect.develop',
  globe: 'animations.effect.globe',
  torn: 'animations.effect.torn',
  morph: 'animations.effect.morph',
  'scatter-in': 'animations.effect.scatterIn',
  grow: 'animations.effect.grow',
  shrink: 'animations.effect.shrink',
  lift: 'animations.effect.lift',
  nudge: 'animations.effect.nudge',
  tilt: 'animations.effect.tilt',
  spin: 'animations.effect.spin',
  shake: 'animations.effect.shake',
  fade: 'animations.effect.fade',
  float: 'animations.effect.float',
  pulse: 'animations.effect.pulse',
  blink: 'animations.effect.blink',
  wiggle: 'animations.effect.wiggle',
  turn: 'animations.effect.turn',
};

export const PARTS_KEYS: Readonly<Record<AnimationParts | 'whole', MessageKey>> = {
  whole: 'animations.parts.whole',
  children: 'animations.parts.children',
  lines: 'animations.parts.lines',
  words: 'animations.parts.words',
  chars: 'animations.parts.chars',
};

export const START_KEYS: Readonly<Record<StepStart, MessageKey>> = {
  after: 'animations.start.after',
  overlap: 'animations.start.overlap',
  with: 'animations.start.with',
};

export const ORDER_KEYS: Readonly<Record<StaggerOrder, MessageKey>> = {
  first: 'animations.order.first',
  last: 'animations.order.last',
  center: 'animations.order.center',
  random: 'animations.order.random',
};

export const SCROLL_KEYS: Readonly<Record<ScrollPlay, MessageKey>> = {
  once: 'animations.scroll.once',
  every: 'animations.scroll.every',
  follow: 'animations.scroll.follow',
};
