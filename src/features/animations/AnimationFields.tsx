// The labelled dropdowns the Animation tab's two forms share: the one that adds an animation and the one that changes it.
import type { MessageKey } from '../../../shared/properties/i18n/messages/en';
import { useTranslate } from '../../lib/i18n/useTranslate';
import Dropdown from '../../ui/Dropdown';

export interface Choice<T extends string> {
  readonly value: T;
  readonly label: string;
}

interface ChoiceFieldProps<T extends string> {
  readonly label: MessageKey;
  readonly tip?: MessageKey;
  readonly value: T;
  readonly options: readonly Choice<T>[];
  readonly onChange: (value: T) => void;
}

export function ChoiceField<T extends string>({ label, tip, value, options, onChange }: ChoiceFieldProps<T>) {
  const translate = useTranslate();
  return (
    <div className="props-field">
      <div className="props-label-row" data-tooltip={tip === undefined ? undefined : translate(tip)}>
        {translate(label)}
      </div>
      <Dropdown ariaLabel={translate(label)} value={value} options={options} onChange={onChange} />
    </div>
  );
}

/** One of the tab's own lists of choices, by the names it has for them. */
export function useChoices() {
  const translate = useTranslate();
  return <T extends string>(values: readonly T[], keys: Readonly<Record<T, MessageKey>>): readonly Choice<T>[] =>
    values.map((value) => ({ value, label: translate(keys[value]) }));
}
