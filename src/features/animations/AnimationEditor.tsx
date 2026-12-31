// The choices an animation of the element is made of, filled in with what its code says now, and the button that writes
// other ones into that same animation. A choice the code answers in a way of its own reads "Custom" and stays unless
// another is picked.
import { useState } from 'react';
import {
  effectsFor,
  effectsToChange,
  isShaderEffect,
  usualScroll,
  partsToChange,
  SCROLL_PLAYS,
  STAGGER_ORDERS,
  STEP_STARTS,
  textSplitBy,
  triggersToChange,
  type AnimationEffect,
  type AnimationParts,
  type AnimationRecipe,
  type AnimationRevision,
  type AnimationTrigger,
  type ElementAnimation,
  type ScrollPlay,
  type StaggerOrder,
  type StepStart,
} from '../../../shared/properties/animations/animationsContract';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { ChoiceField, useChoices } from './AnimationFields';
import { EFFECT_KEYS, ORDER_KEYS, PARTS_KEYS, SCROLL_KEYS, START_KEYS, TRIGGER_KEYS, WHOLE } from './animationLabels';
import type { AnimationSurrounding } from './animationPage';

interface AnimationEditorProps {
  readonly busy: boolean;
  readonly animation: ElementAnimation;
  readonly animations: readonly ElementAnimation[];
  readonly parts: readonly AnimationParts[];
  readonly images: boolean;
  readonly containers: readonly AnimationSurrounding[];
  readonly onRefused: (message: string) => void;
  readonly onUpdate: (revision: AnimationRevision) => Promise<unknown>;
}

/** What the person picked, each undefined until then. */
interface Picks {
  readonly trigger?: AnimationTrigger;
  readonly effect?: AnimationEffect | typeof CUSTOM;
  readonly parts?: AnimationParts | typeof WHOLE;
  readonly order?: StaggerOrder | typeof CUSTOM;
  readonly scroll?: ScrollPlay | typeof CUSTOM;
  readonly start?: StepStart | typeof CUSTOM;
  readonly container?: string;
}

const CUSTOM = 'custom' as const;
const PAGE = 'page';
const SAME = 'same';

export function AnimationEditor(props: AnimationEditorProps) {
  const { recipe } = props.animation;
  return recipe === undefined ? undefined : <RecipeEditor {...props} recipe={recipe} />;
}

function RecipeEditor({
  busy,
  animation,
  recipe,
  animations,
  parts: possible,
  images,
  containers,
  onRefused,
  onUpdate,
}: AnimationEditorProps & { readonly recipe: AnimationRecipe }) {
  const translate = useTranslate();
  const choices = useChoices();
  const [picks, setPicks] = useState<Picks>({});
  const pick = (more: Picks): void => setPicks((held) => ({ ...held, ...more }));
  const changeable = { recipe, parts: animation.parts, timeline: animation.timeline };
  const triggers = triggersToChange(changeable);
  const trigger = picks.trigger ?? recipe.trigger;
  const offered = partsToChange(changeable, trigger)
    .filter((parts) => parts === undefined || parts === animation.parts || possible.includes(parts))
    .map((parts) => parts ?? WHOLE);
  const asked = picks.parts ?? animation.parts ?? WHOLE;
  const moved = offered.includes(asked) ? asked : WHOLE;
  const parts = moved === WHOLE ? undefined : moved;
  const effects = effectsToChange(changeable, trigger, parts).filter((choice) => images || choice === recipe.effect || !isShaderEffect(choice));
  const effect = effectFor(picks.effect ?? recipe.effect ?? CUSTOM, { effects, recipe, trigger });
  // Parts that were not there play from the first one, and a scroll that was not there as is usual for the effect.
  const order = picks.order ?? (animation.parts === undefined ? 'first' : (recipe.order ?? CUSTOM));
  const scroll = picks.scroll ?? (recipe.trigger === 'view' ? (recipe.scroll ?? CUSTOM) : usualScroll(known(effect)));
  const start = picks.start ?? recipe.start ?? CUSTOM;
  const scrolls = trigger === 'view' && animation.timeline === undefined;
  const place = recipe.container === undefined ? PAGE : (containers.find(({ selector }) => selector === recipe.container)?.nodeId ?? SAME);
  const container = picks.container ?? place;
  const differs = [
    trigger !== recipe.trigger,
    parts !== animation.parts,
    effect !== (recipe.effect ?? CUSTOM),
    parts !== undefined && order !== (recipe.order ?? CUSTOM),
    scrolls && scroll !== (recipe.scroll ?? CUSTOM),
    scrolls && container !== place,
    animation.timeline !== undefined && start !== (recipe.start ?? CUSTOM),
  ].includes(true);
  const update = (): void => {
    const split = textSplitBy(
      animations.filter((other) => other !== animation),
      parts,
    );
    if (split !== undefined && parts !== animation.parts) {
      onRefused(translate('animations.problem.split', { name: split.id ?? split.script }));
      return;
    }
    void onUpdate({
      trigger,
      parts,
      effect: known(effect),
      order: parts === undefined ? undefined : known(order),
      scroll: scrolls ? known(scroll) : undefined,
      start: animation.timeline === undefined ? undefined : known(start),
      container: !scrolls || container === place ? { kind: 'same' } : container === PAGE ? { kind: 'page' } : { kind: 'element', nodeId: container },
    });
  };
  const custom = { value: CUSTOM, label: translate('animations.custom') };
  return (
    <>
      {triggers.length > 1 && (
        <ChoiceField label="animations.when" value={trigger} options={choices(triggers, TRIGGER_KEYS)} onChange={(next) => pick({ trigger: next })} />
      )}
      {animation.timeline !== undefined && (
        <ChoiceField
          label="animations.start"
          value={start}
          options={[...(recipe.start === undefined ? [custom] : []), ...choices(STEP_STARTS, START_KEYS)]}
          onChange={(next) => pick({ start: next })}
        />
      )}
      {scrolls && (
        <ChoiceField
          label="animations.container"
          tip="animations.containerTip"
          value={container}
          options={[
            { value: PAGE, label: translate('animations.containerPage') },
            // One that is not around the element here, or that the code finds in a way of its own.
            ...(place === SAME ? [{ value: SAME, label: recipe.container ?? '' }] : []),
            ...containers.map(({ nodeId, label }) => ({ value: nodeId, label })),
          ]}
          onChange={(next) => pick({ container: next })}
        />
      )}
      {scrolls && (
        <ChoiceField
          label="animations.scroll"
          value={scroll}
          options={[...(recipe.trigger === 'view' && recipe.scroll === undefined ? [custom] : []), ...choices(SCROLL_PLAYS, SCROLL_KEYS)]}
          onChange={(next) => pick({ scroll: next })}
        />
      )}
      {offered.length > 1 && (
        <ChoiceField label="animations.parts" value={moved} options={choices(offered, PARTS_KEYS)} onChange={(next) => pick({ parts: next })} />
      )}
      {parts !== undefined && (
        <ChoiceField
          label="animations.order"
          value={order}
          options={[...(animation.parts !== undefined && recipe.order === undefined ? [custom] : []), ...choices(STAGGER_ORDERS, ORDER_KEYS)]}
          onChange={(next) => pick({ order: next })}
        />
      )}
      <ChoiceField
        label="animations.what"
        value={effect}
        options={[...(recipe.effect === undefined && isAlike(trigger, recipe.trigger) ? [custom] : []), ...choices(effects, EFFECT_KEYS)]}
        onChange={(next) => pick({ effect: next })}
      />
      <div className="props-field">
        <button type="button" className="primary animations-add" disabled={busy || !differs} onClick={update}>
          {translate('animations.update')}
        </button>
      </div>
    </>
  );
}

interface EffectPlace {
  readonly effects: readonly AnimationEffect[];
  readonly recipe: AnimationRecipe;
  readonly trigger: AnimationTrigger;
}

// An entrance is nothing to do on hover, so another trigger can need another effect.
function effectFor(asked: AnimationEffect | typeof CUSTOM, { effects, recipe, trigger }: EffectPlace): AnimationEffect | typeof CUSTOM {
  if (asked === CUSTOM) {
    return isAlike(trigger, recipe.trigger) ? CUSTOM : (effects[0] ?? CUSTOM);
  }
  return effects.includes(asked) ? asked : (effects[0] ?? CUSTOM);
}

function isAlike(trigger: AnimationTrigger, other: AnimationTrigger): boolean {
  return effectsFor(trigger)[0] === effectsFor(other)[0];
}

function known<T extends string>(choice: T | typeof CUSTOM): Exclude<T, typeof CUSTOM> | undefined {
  return isKnown(choice) ? choice : undefined;
}

function isKnown<T extends string>(choice: T | typeof CUSTOM): choice is Exclude<T, typeof CUSTOM> {
  return choice !== CUSTOM;
}
