import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Opens a card of the entry editor (`card-click`, `card-state`, `card-schedule`…). Cards in use open and close
 * from their head; an entry opens with only its first card in use open.
 */
export async function openCard(scope: Page | Locator, testId: string) {
  const card = scope.getByTestId(testId);
  await expect(card).toHaveAttribute('data-open', /true|false/);
  if ((await card.getAttribute('data-open')) === 'false') await card.getByTestId(`${testId}-chev`).click();
  await expect(card).toHaveAttribute('data-open', 'true');
  return card;
}

/** Turns on a card that is an option (its switch in the head), or opens it when it is on already. */
export async function turnOnCard(scope: Page | Locator, testId: string, switchId: string) {
  const sw = scope.getByTestId(switchId);
  if (!(await sw.locator('input').isChecked())) await sw.click();
  return openCard(scope, testId);
}
