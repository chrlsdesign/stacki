// The Style panel's "Inheriting N selectors" list, for the browser tests: a selector is
// chosen by picking its row there (src/features/style/embed/InheritanceMenu.tsx).
import type { Locator, Page } from 'playwright';

const inheriting = (page: Page): Locator => page.locator('button.embed-editor_inheriting');

/** The open list's row for a selector. */
const inheritanceRow = (page: Page, selector: string): Locator =>
  page.locator('.embed-editor_inheritance button').filter({ has: page.locator(`[data-selector="${selector}"]`) });

async function openInheritance(page: Page): Promise<void> {
  await inheriting(page).and(page.locator(':enabled')).click();
  await page.locator('.embed-editor_inheritance').waitFor();
}

/** Every selector the list offers, broadest first. */
export async function listedSelectors(page: Page): Promise<readonly string[]> {
  await openInheritance(page);
  const selectors = await page
    .locator('.embed-editor_inheritance [data-selector]')
    .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-selector') ?? ''));
  await page.keyboard.press('Escape');
  await page.locator('.embed-editor_inheritance').waitFor({ state: 'detached' });
  return selectors;
}

/** Picks what to style, and waits until the panel styles it. */
export async function pickSelector(page: Page, selector: string): Promise<void> {
  await openInheritance(page);
  await inheritanceRow(page, selector).click();
  // The list leaves with a transition; the next open must not find the old one.
  await page.locator('.embed-editor_inheritance').waitFor({ state: 'detached' });
  await page.locator(`.embed-editor_selectors[data-active-selector="${selector}"]`).waitFor();
}
