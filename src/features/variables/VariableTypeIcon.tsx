import { centralIcon } from '../../ui/central/CentralIcon';
import {
  clock as centralClock,
  contrast as centralContrast,
  droplet as centralDroplet,
  ease as centralEase,
  font as centralFont,
  layers as centralLayers,
  number as centralNumber,
  pieChartOne as centralPieChartOne,
  ruler as centralRuler,
} from '../../ui/central/centralGeometry';
import type { IconProps } from '../../ui/IconBase';
import type { MessageKey } from '../../lib/i18n/localeContext';
import { useTranslate } from '../../lib/i18n/useTranslate';

interface TypeEntry {
  readonly Icon: ReturnType<typeof centralIcon>;
  readonly label: MessageKey;
}

const sizeType: TypeEntry = { Icon: centralIcon(centralRuler), label: 'variables.type.size' };
const TYPES: ReadonlyMap<string, TypeEntry> = new Map([
  ['color', { Icon: centralIcon(centralDroplet), label: 'variables.type.color' }],
  ['number', { Icon: centralIcon(centralNumber), label: 'variables.type.number' }],
  // Titled Size: a percentage is a size in CSS, and the panel has no separate type name for it.
  ['percentage', { Icon: centralIcon(centralPieChartOne), label: 'variables.type.size' }],
  ['duration', { Icon: centralIcon(centralClock), label: 'variables.type.duration' }],
  ['easing', { Icon: centralIcon(centralEase), label: 'variables.type.easing' }],
  ['gradient', { Icon: centralIcon(centralContrast), label: 'variables.type.gradient' }],
  ['shadow', { Icon: centralIcon(centralLayers), label: 'variables.type.shadow' }],
  ['font', { Icon: centralIcon(centralFont), label: 'variables.type.text' }],
]);

export default function VariableTypeIcon({ kind = 'size', size, className }: Pick<IconProps, 'size' | 'className'> & { readonly kind?: string }) {
  const translate = useTranslate();
  const { Icon, label } = TYPES.get(kind) ?? sizeType;
  // The icon draws nothing under the pointer (pointer-events: none), so the box around it carries the type's tip.
  return (
    <span data-tooltip={translate(label)} style={{ display: 'inline-flex' }}>
      <Icon size={size} className={className} />
    </span>
  );
}
