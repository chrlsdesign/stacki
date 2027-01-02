// Which of a project's components the style guide shows as its buttons.
import type { ScanComponent } from '../../../shared/properties/projectScan';
import { prettyComponentName } from '../../features/preview/componentCanvas/frameLabel';

/** A button by its name, and not what goes around buttons: `Button`, `CtaButton`, but not `ButtonWrapper`. */
export function isButton(component: Pick<ScanComponent, 'name' | 'origin' | 'isLayout'>): boolean {
  const words = prettyComponentName(component.name)
    .toLowerCase()
    .split(/[\s_-]+/);
  if (component.origin?.kind === 'package' || component.isLayout === true) {
    return false;
  }
  return words.some((word) => word === 'button' || word === 'btn') && !/^(wrapper|wrap|group|row|bar|list|set|container)s?$/.test(words.at(-1) ?? '');
}
