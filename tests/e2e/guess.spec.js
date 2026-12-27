import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { parsePuzzle, parseGroups, checkGuess } from '../../src/puzzle.js';

const nyt = JSON.parse(readFileSync(new URL('../fixtures/nyt-sample.json', import.meta.url)));
const groups = parseGroups(nyt);
const tile = (page, w) => page.locator(`.tile[data-word="${w}"]`);
let calls, fail;

test.beforeEach(async ({ page }) => {
  calls = 0; fail = false;
  await page.addInitScript(() => localStorage.setItem('seenAbout', '1'));
  await page.route('**/puzzle.json', r => r.fulfill({ json: parsePuzzle(nyt) }));
  await page.route('**/guess', r => {
    calls++;
    return fail ? r.fulfill({ status: 503 }) : r.fulfill({ json: checkGuess(groups, r.request().postDataJSON().positions) });
  });
  await page.goto('/');
  await expect(page.locator('#play')).toBeVisible();
  await page.waitForTimeout(250);
});

async function pick(page, words) {
  await page.keyboard.press('Escape');
  for (const w of words) { // long-press adds one tile
    await tile(page, w).hover();
    await page.mouse.down();
    await page.waitForTimeout(350);
    await page.mouse.up();
  }
}
async function guess(page, words) {
  await pick(page, words);
  await page.locator('#submit').click();
}
const verdict = page => page.locator('#verdict');

test('submit needs exactly four; a correct group locks to its color', async ({ page }) => {
  await pick(page, ['SOLE', 'PIKE', 'CARP']);
  await expect(page.locator('#submit')).toBeDisabled();
  await guess(page, ['SOLE', 'PIKE', 'CARP', 'PERCH']);
  await expect(verdict(page)).toHaveText('🟨🟨🟨🟨 FISH');
  await tile(page, 'SOLE').click();
  await expect(tile(page, 'SOLE')).toHaveAttribute('data-color', '1');
  await expect(tile(page, 'SOLE')).toHaveAttribute('data-solved', 'true');
  await expect(page.locator('#guesses')).toHaveText('1 guess');
});

test('unlimited wrong guesses; repeats and failures are not counted; reset', async ({ page }) => {
  const count = page.locator('#guesses');
  await guess(page, ['SOLE', 'PIKE', 'CARP', 'HEEL']);
  await expect(verdict(page)).toHaveText('🟨🟨🟨🟩 One away');
  await page.locator('#submit').click();
  await expect(verdict(page)).toHaveText('Already guessed');
  expect(calls).toBe(1);
  fail = true;
  await guess(page, ['SOLE', 'PIKE', 'LACE', 'HEEL']);
  await expect(verdict(page)).toContainText('Try again');
  await expect(count).toHaveText('1 guess');
  fail = false;
  await page.locator('#submit').click();
  await expect(verdict(page)).toHaveText('🟨🟨🟩🟩 Not a group');
  for (const w of ['TAB', 'SHIFT', 'ENTER', 'ESCAPE']) {
    await guess(page, ['SOLE', 'PIKE', 'LACE', w]);
    await expect(verdict(page)).toContainText('Not a group');
  }
  await expect(count).toHaveText('6 guesses');
  await guess(page, ['SOLE', 'PIKE', 'CARP', 'PERCH']);
  await expect(verdict(page)).toHaveText('🟨🟨🟨🟨 FISH');
  await page.locator('#reset').click();
  await expect(count).toHaveText('0 guesses');
});

test('each solve shows its color, then shows the color grid', async ({ page }) => {
  await guess(page, ['SOLE', 'PIKE', 'CARP', 'HEEL']);
  await expect(verdict(page)).toHaveText('🟨🟨🟨🟩 One away');
  const colors = ['🟨', '🟩', '🟦', '🟪'];
  for (const [i, c] of nyt.categories.entries()) {
    await guess(page, c.cards.map(k => k.content));
    await expect(verdict(page)).toHaveText(`${colors[i].repeat(4)} ${c.title}`);
  }
  await expect(page.locator('#results-title')).toHaveText('Solved in 5 guesses');
  const rows = (await page.locator('#results-grid').textContent()).split('\n');
  expect(rows[0]).toBe('🟨🟨🟨🟩');
  expect(rows.slice(1)).toEqual(['🟨🟨🟨🟨', '🟩🟩🟩🟩', '🟦🟦🟦🟦', '🟪🟪🟪🟪']);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.screenshot({ path: process.env.SHOT ?? 'test-results/solved.png' });
  await page.locator('#results-close').click();
  await expect(page.locator('#submit')).toBeDisabled();
});

test('phone width: play row fits', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await guess(page, ['SOLE', 'PIKE', 'CARP', 'PERCH']);
  await expect(verdict(page)).toHaveText('🟨🟨🟨🟨 FISH');
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'test-results/phone.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
