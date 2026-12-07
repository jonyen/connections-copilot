import { test, expect } from '@playwright/test';

const ROW0 = ['SOLE', 'SHIFT', 'CHECK', 'HEEL'];
const tile = (page, w) => page.locator(`.tile[data-word="${w}"]`);
const center = async (page, w) => {
  const b = await tile(page, w).boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const selectedWords = page =>
  page.locator('.tile[data-selected="true"]').evaluateAll(els => els.map(e => e.dataset.word).sort());

async function finger(page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  return {
    down: p => send('touchStart', [{ x: p.x, y: p.y }]),
    move: p => send('touchMove', [{ x: p.x, y: p.y }]),
    up: () => send('touchEnd', []),
    async path(from, to, steps = 6) {
      for (let s = 1; s <= steps; s++) {
        await this.move({ x: from.x + (to.x - from.x) * s / steps, y: from.y + (to.y - from.y) * s / steps });
      }
    },
  };
}

test.beforeEach(async ({ page }, testInfo) => {
  if (!testInfo.title.includes('first visit')) {
    await page.addInitScript(() => localStorage.setItem('seenAbout', '1')); // skip the pitch overlay
  }
  await page.route('**/puzzle.json', r => r.fulfill({ status: 404 })); // fixed sample board
  await page.goto('/');
  await page.waitForTimeout(250);
});

test('tap cycles color', async ({ page }) => {
  await tile(page, 'SOLE').tap();
  await expect(tile(page, 'SOLE')).toHaveAttribute('data-color', '1');
});

test('quick double tap on a tile cycles twice and cancels the zoom touchend', async ({ page }) => {
  const cancelled = page.evaluate(() => new Promise(res => {
    let n = 0;
    document.addEventListener('touchend', e => { if (++n === 2) setTimeout(() => res(e.defaultPrevented)); });
  }));
  await tile(page, 'SOLE').tap();
  await tile(page, 'SOLE').tap();
  await expect(tile(page, 'SOLE')).toHaveAttribute('data-color', '2');
  expect(await cancelled).toBe(true);
});

test('long-press sweep selects the swept row', async ({ page }) => {
  const f = await finger(page);
  let prev = await center(page, ROW0[0]);
  await f.down(prev);
  await page.waitForTimeout(400);
  for (const w of ROW0.slice(1)) {
    const c = await center(page, w);
    await f.path(prev, c);
    prev = c;
  }
  await f.up();
  expect(await selectedWords(page)).toEqual([...ROW0].sort());
});

test('quick drag moves one tile and selects nothing', async ({ page }) => {
  const f = await finger(page);
  const from = await center(page, 'SOLE');
  const to = await center(page, 'RAISE');
  const raiseBox = await tile(page, 'RAISE').boundingBox();
  await f.down(from);
  await f.path(from, to);
  await f.up();
  await page.waitForTimeout(250);
  expect(await selectedWords(page)).toEqual([]);
  const soleBox = await tile(page, 'SOLE').boundingBox();
  expect(Math.round(soleBox.x)).toBe(Math.round(raiseBox.x));
  expect(Math.round(soleBox.y)).toBe(Math.round(raiseBox.y));
});

test('touch drag on empty canvas draws a rectangle and selects', async ({ page }) => {
  const f = await finger(page);
  const tab = await tile(page, 'TAB').boundingBox();
  const from = { x: tab.x + 5, y: tab.y + tab.height + 40 }; // empty canvas below the grid
  await f.down(from);
  await f.path(from, await center(page, 'CALL'));
  await expect(page.locator('#marquee')).toBeVisible();
  await f.up();
  expect(await selectedWords(page)).toEqual(['CALL', 'TAB']);
});

test('long-press does not open a context menu or select text', async ({ page }) => {
  const f = await finger(page);
  await f.down(await center(page, 'SOLE'));
  await page.waitForTimeout(900);
  await f.up();
  const selection = await page.evaluate(() => String(getSelection()));
  expect(selection).toBe('');
  expect(await selectedWords(page)).toEqual(['SOLE']);
});

test('a very long word fits its tile without shrinking the rest of the board', async ({ page }) => {
  const words = ['UNDERGROUND', 'TUNNEL', 'CORD', 'CORK', 'SWITCH', 'EINSTEIN', 'HOTSHOT', 'BORE',
    'SAP', 'PLUG', 'WOOD', 'HOUSING', 'DIG', 'GALANGAL', 'RESIN', 'BURROW'];
  await page.unrouteAll();
  await page.route('**/puzzle.json', r => r.fulfill({ json: { id: 1373, date: '2026-11-19', words } }));
  await page.goto('/');
  await expect(page.locator('.tile[data-word="UNDERGROUND"]')).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
  const tiles = await page.locator('.tile').evaluateAll(els => els.map(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const cs = getComputedStyle(el);
    const inner = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    return { word: el.dataset.word, text: range.getBoundingClientRect().width, inner, font: parseFloat(cs.fontSize) };
  }));
  for (const t of tiles) expect(t.text, `${t.word} overflows its tile`).toBeLessThanOrEqual(t.inner);
  const size = w => tiles.find(t => t.word === w).font;
  expect(size('SAP')).toBeGreaterThanOrEqual(11);
  expect(size('UNDERGROUND')).toBeLessThan(size('SAP'));
});
