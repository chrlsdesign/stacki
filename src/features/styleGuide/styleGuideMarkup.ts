// The style guide as HTML: what the guide's frame puts on its page (styleGuideFrame.ts). Every sample is drawn with the
// variable itself, `var(--name)`, by the site's own page, so it is what the site shows; the text beside it, such as a
// color's hex or a size in pixels, is measured there.
import { STYLE_GUIDE_TEXT as TEXT } from './styleGuideText';
import type { GuideColors, GuideScope, GuideTextStyle, GuideTheme, GuideVariable, StyleGuideModel } from './styleGuideModel';

/** Where the frame puts the site's buttons: a copy in each of these. */
export const BUTTONS_PLACE = 'data-sg-buttons';

// Headings and body text as the site styles them, for a site without variables for its text.
const ELEMENTS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p'] as const;

export function styleGuideMarkup(model: StyleGuideModel): string {
  const { colors, themes, textStyles, fonts, spacing, radius, shadows, gradients } = model;
  const empty = [colors, textStyles, fonts, spacing, radius, shadows, gradients].every((list) => list.length === 0);
  return [
    empty ? `<sg-note>${TEXT.noVariables}</sg-note>` : '',
    section(TEXT.colors, colors.map(colorsMarkup)),
    section(TEXT.fonts, fonts.map(fontMarkup)),
    section(TEXT.text, textStyles.length > 0 ? textStyles.map(textStyleMarkup) : ELEMENTS.map(elementMarkup)),
    section(TEXT.buttons, (themes.length > 0 ? themes : [undefined]).map(buttonsMarkup)),
    section(TEXT.spacing, [list(spacing, (variable) => sample('sg-bar', `width: var(${variable.name})`))]),
    section(TEXT.radius, [tiles(radius, (variable) => sample('sg-corner', `border-radius: var(${variable.name})`))]),
    section(TEXT.shadows, [tiles(shadows, (variable) => sample('sg-shadow', `box-shadow: var(${variable.name})`), 'none')]),
    section(TEXT.gradients, [tiles(gradients, (variable) => sample('sg-swatch', `background: var(${variable.name})`), 'none')]),
  ].join('');
}

function section(title: string, parts: readonly string[]): string {
  const content = parts.join('');
  return content === '' ? '' : `<sg-section><sg-title role="heading" aria-level="2">${title}</sg-title>${content}</sg-section>`;
}

function colorsMarkup({ theme, sections }: GuideColors): string {
  const content = sections
    .map(({ title, variables }) => {
      const heading = title === undefined ? '' : `<sg-heading>${escaped(title)}</sg-heading>`;
      return heading + tiles(variables, (variable) => sample('sg-swatch', `background-color: var(${variable.name})`), 'color');
    })
    .join('');
  return themed(theme, content);
}

function buttonsMarkup(theme: GuideTheme | undefined): string {
  return themed(theme, `<sg-buttons ${BUTTONS_PLACE}></sg-buttons>`);
}

function fontMarkup(variable: GuideVariable): string {
  const style = `font-family: var(${variable.name}) !important`;
  return `<sg-font ${pick(variable)}>${caption(variable, 'family')}<sg-sample style="${style}; font-size: 40px !important">Aa</sg-sample><sg-sample style="${style}; font-size: 16px !important">${TEXT.alphabet}</sg-sample></sg-font>`;
}

function textStyleMarkup({ variable, properties }: GuideTextStyle): string {
  const style = [['font-size', variable.name] as const, ...properties].map(([property, name]) => `${property}: var(${name})`).join('; ');
  return `<sg-text ${pick(variable)}>${caption(variable, 'length')}<sg-sample style="${style}">${TEXT.specimen}</sg-sample></sg-text>`;
}

function elementMarkup(element: string): string {
  return `<sg-text><sg-caption><sg-name>${element}</sg-name><sg-value data-sg-measure="text"></sg-value></sg-caption><${element}>${TEXT.specimen}</${element}></sg-text>`;
}

type Draw = (variable: GuideVariable) => string;

function tiles(variables: readonly GuideVariable[], draw: Draw, measure: 'color' | 'length' | 'none' = 'length'): string {
  return variables.length === 0
    ? ''
    : `<sg-tiles>${variables.map((variable) => `<sg-tile ${pick(variable)}>${draw(variable)}${caption(variable, measure)}</sg-tile>`).join('')}</sg-tiles>`;
}

function list(variables: readonly GuideVariable[], draw: Draw): string {
  return variables.map((variable) => `<sg-row ${pick(variable)}>${caption(variable, 'length')}${draw(variable)}</sg-row>`).join('');
}

function caption(variable: GuideVariable, measure: 'color' | 'length' | 'family' | 'none'): string {
  const reference = variable.reference === undefined ? '' : `<sg-reference>→ ${escaped(variable.reference.slice(2))}</sg-reference>`;
  const value = measure === 'none' ? '' : `<sg-value data-sg-measure="${measure}" data-sg-name="${escaped(variable.name)}"></sg-value>`;
  return `<sg-caption><sg-name>${escaped(variable.label)}</sg-name>${value}${reference}</sg-caption>`;
}

function sample(tag: string, style: string): string {
  return `<${tag} style="${style}"></${tag}>`;
}

/** A press on what this is on shows the variable in the Variables panel (readPick in styleGuideFrame.ts). */
function pick({ name, file, group }: GuideVariable): string {
  return `role="button" tabindex="0" data-sg-file="${escaped(file)}" data-sg-group="${String(group)}" aria-label="${escaped(name)}"`;
}

function themed(theme: GuideTheme | undefined, content: string): string {
  if (theme === undefined) {
    return content;
  }
  const own = [
    ...(theme.scope.kind === 'values' ? theme.scope.values.map(([name, value]) => `${name}: ${value}`) : []),
    ...(theme.background === undefined ? [] : [`background-color: var(${theme.background})`]),
    ...(theme.text === undefined ? [] : [`color: var(${theme.text})`]),
  ].join('; ');
  return `<sg-theme ${attributeMarkup(theme.scope)} style="${escaped(own)}"><sg-heading>${escaped(theme.label)}</sg-heading>${content}</sg-theme>`;
}

function attributeMarkup(scope: GuideScope): string {
  return scope.kind === 'attribute' ? `${scope.name}="${escaped(scope.value)}"` : '';
}

function escaped(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}
