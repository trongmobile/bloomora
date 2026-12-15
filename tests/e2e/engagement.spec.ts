import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { FLOWERS, getFlower } from '../../src/data';
import { dailyPick } from '../../src/lib/daily';
import { trackErrors, url } from './helpers';

const pngSize = (buf: Buffer) => ({ w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) });

test.describe('planner: calendar reminders and countdown card', () => {
  test.beforeEach(async ({ page }) => {
    // Reminders only cover dates from "today" on, so fix today.
    await page.clock.setFixedTime(new Date('2026-10-22T12:00:00Z'));
  });

  test('downloads a calendar file with the start, the deadlines and the bloom window', async ({ page }) => {
    const errors = await trackErrors(page);
    await page.goto(url('/vi/planner/?f=marigold&s=2026-10-22&g=tet'));
    await expect(page.locator('[data-planner]')).toHaveAttribute('data-planner-ready', 'true');
    await expect(page.locator('[data-planner-actions]')).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Thêm nhắc nhở vào lịch' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('bloomora-marigold-2026-10-22.ics');
    const text = await readFile((await file.path())!, 'utf8');
    expect(text.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(6);
    expect(text).toContain('DTSTART;VALUE=DATE:20261029'); // start by this date to be sure of Tết
    expect(text).toContain('DTSTART;VALUE=DATE:20270206'); // Tết itself
    await expect(page.locator('[data-planner-note]')).toContainText('Đã tải file lịch');
    expect(errors).toEqual([]);
  });

  test('makes a 9:16 countdown card only once a goal is set', async ({ page }) => {
    await page.goto(url('/vi/planner/?f=marigold&s=2026-10-22'));
    await expect(page.locator('[data-planner]')).toHaveAttribute('data-planner-ready', 'true');
    await expect(page.locator('[data-planner-card]')).toBeHidden();
    await page.locator('#pl-goal').selectOption('tet');
    await page.locator('#pl-card-msg').fill('Tặng mẹ chậu cúc ngày Tết');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Tạo thiệp đếm ngược' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('bloomora-countdown-marigold-2027-02-06.png');
    expect(pngSize(await readFile((await file.path())!))).toEqual({ w: 1080, h: 1920 });
    await expect(page.locator('[data-planner-note]')).toHaveText('Đã tạo thiệp đếm ngược 9:16');
    expect(new URL(page.url()).search).not.toContain('T%E1'); // the message never goes into the link
  });
});

test.describe('compare two species', () => {
  test('opens on the telling moment and follows the pickers', async ({ page }) => {
    const errors = await trackErrors(page);
    await page.goto(url('/vi/compare/'));
    const box = page.locator('[data-compare]');
    await expect(box).toHaveAttribute('data-compare-ready', 'true');
    await expect(page.locator('[data-compare-insight]')).toContainText('Khi Hoa hướng dương nở rộ');
    await expect(page.locator('[data-compare-side="a"] [data-compare-stage]')).toContainText('Nở rộ');
    await expect(page.locator('[data-compare-side="a"] [data-compare-live-art]')).toBeVisible();
    await expect(page.locator('[data-compare-side="a"] [data-compare-poster]')).toBeHidden();

    await page.locator('#cmp-b').selectOption('lotus');
    await expect(page).toHaveURL(/\/vi\/compare\/\?a=sunflower&b=lotus$/);
    await expect(page.locator('[data-compare-side="b"] [data-compare-name]')).toHaveText(getFlower('lotus')!.text.vi.name);

    await page.locator('[data-compare-play]').click();
    await expect(box).toHaveAttribute('data-status', 'playing');
    await page.locator('[data-compare-play]').click();
    await expect(box).toHaveAttribute('data-status', 'paused');
    expect(errors).toEqual([]);
  });

  test('the true-to-scale axis keeps the day and moves the slider', async ({ page }) => {
    await page.goto(url('/en/compare/?a=sunflower&b=cherry-blossom'));
    await expect(page.locator('[data-compare]')).toHaveAttribute('data-compare-ready', 'true');
    const day = await page.locator('[data-compare-day] strong').textContent();
    const before = Number(await page.locator('[data-compare-scrub]').inputValue());
    await page.getByRole('button', { name: 'True to scale' }).click();
    await expect(page.locator('[data-compare-day] strong')).toHaveText(day!);
    expect(Number(await page.locator('[data-compare-scrub]').inputValue())).toBeLessThan(before);
  });

  test('without JavaScript the default comparison is still readable', async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto(url('/en/compare/'));
    await expect(page.locator('[data-compare-insight]')).toContainText('When Sunflower is in full bloom');
    await expect(page.locator('[data-compare-side="a"] [data-compare-poster]')).toBeVisible();
    await expect(page.locator('.compare__pairs a')).toHaveCount(4);
    await ctx.close();
  });

  test('a species page links to a comparison that contrasts it', async ({ page }) => {
    await page.goto(url('/en/flowers/tulip/'));
    const link = page.getByRole('link', { name: /Compare Tulip with another flower/ });
    await expect(link).toHaveAttribute('href', /\/en\/compare\/\?a=tulip&b=cherry-blossom$/);
    await link.click();
    await expect(page.locator('#cmp-a')).toHaveValue('tulip');
  });
});

test.describe('species pages pin a guide under the player', () => {
  test('a tulip page offers the article on why it needs a cold winter first', async ({ page }) => {
    await page.goto(url('/en/flowers/tulip/'));
    const pinned = page.locator('#timelapse .reading-next');
    await expect(pinned.getByRole('heading', { name: 'Read next' })).toBeVisible();
    await expect(pinned.getByRole('link').first()).toHaveText('What decides when a flower blooms?');
  });

  test('a species no article names still gets the guide for its kind of plant', async ({ page }) => {
    const mai = getFlower('mai')!; // a tree: age decides when it first flowers
    await page.goto(url(`/vi/flowers/${mai.slugs.vi}/`));
    await expect(page.locator('#timelapse .reading-next').getByRole('link')).toHaveText('Điều gì quyết định thời điểm hoa nở?');
  });
});

test.describe('today’s flower', () => {
  test('is picked for the visitor’s own date', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-15T12:00:00Z'));
    await page.goto(url('/en/'));
    const box = page.locator('[data-daily]');
    await expect(box).toHaveAttribute('data-daily-ready', 'true');
    const pick = dailyPick('2026-12-15', FLOWERS.map((f) => ({ id: f.id, facts: f.text.en.facts.length })));
    const flower = getFlower(pick.id)!;
    await expect(box).toHaveAttribute('data-daily-id', pick.id);
    await expect(box.locator('[data-daily-name]')).toHaveText(flower.text.en.name);
    await expect(box.locator('[data-daily-fact]')).toHaveText(flower.text.en.facts[pick.fact]!);
    await expect(box.locator('[data-daily-date]')).toHaveText('Tuesday, December 15');
    await expect(box.locator('[data-daily-cta]')).toHaveAttribute('href', new RegExp(`/en/flowers/${flower.slugs.en}/$`));
  });

  test('changes the next day', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-16T12:00:00Z'));
    await page.goto(url('/vi/'));
    const today = dailyPick('2026-12-16', FLOWERS.map((f) => ({ id: f.id, facts: f.text.vi.facts.length })));
    const yesterday = dailyPick('2026-12-15', FLOWERS.map((f) => ({ id: f.id, facts: f.text.vi.facts.length })));
    expect(today.id).not.toBe(yesterday.id);
    await expect(page.locator('[data-daily]')).toHaveAttribute('data-daily-id', today.id);
  });
});

test.describe('quiz result invite', () => {
  test('copies a ready-to-send invite with the link', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'clipboard permissions are Chromium-specific');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(url('/vi/quiz/result/bud-development/?f=rose'));
    await page.getByRole('button', { name: 'Sao chép lời mời' }).click();
    await expect(page.locator('#toast')).toContainText('Đã sao chép lời mời');
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toMatch(/^Mình ra “Nụ đang căng tròn” trong trắc nghiệm .+ Làm thử 2 phút: https?:\/\/\S+\/vi\/quiz\/result\/bud-development\/\?f=rose$/);
  });
});

test.describe('the Vietnamese version is easy to find', () => {
  test.describe('for a browser set to Vietnamese', () => {
    test.use({ locale: 'vi-VN' });
    test('English pages offer the Vietnamese page, until the offer is closed', async ({ page }) => {
      await page.goto(url('/en/flowers/rose/'));
      const hint = page.locator('[data-lang-hint]');
      await expect(hint).toBeVisible();
      await expect(hint.getByRole('link', { name: 'Đọc bằng tiếng Việt' })).toHaveAttribute('href', /\/vi\/flowers\/hoa-hong\/$/);
      await hint.getByRole('button', { name: 'Đóng gợi ý này' }).click();
      await expect(hint).toBeHidden();
      await page.reload();
      await expect(page.locator('[data-lang-hint]')).toBeHidden();
    });

    test('following the offer lands on the same page in Vietnamese', async ({ page }) => {
      await page.goto(url('/en/planner/'));
      await page.locator('[data-lang-hint]').getByRole('link', { name: 'Đọc bằng tiếng Việt' }).click();
      await expect(page).toHaveURL(/\/vi\/planner\/$/);
      await expect(page.locator('[data-lang-hint]')).toHaveCount(0); // never on Vietnamese pages
    });
  });

  test.describe('for an English phone in Viet Nam', () => {
    test.use({ timezoneId: 'Asia/Ho_Chi_Minh' });
    test('English pages offer it too', async ({ page }) => {
      await page.goto(url('/en/'));
      await expect(page.locator('[data-lang-hint]')).toBeVisible();
    });
  });

  test('other readers see no offer', async ({ page }) => {
    await page.goto(url('/en/'));
    await expect(page.locator('[data-lang-hint]')).toBeHidden();
  });

  test('the header names the other language in full where there is room', async ({ page, isMobile }) => {
    await page.goto(url('/en/'));
    const link = page.locator('.site-header [data-lang-switch="vi"]');
    if (isMobile) await expect(link).toHaveAccessibleName(/^VI — /);
    else await expect(link).toHaveAccessibleName(/^Tiếng Việt — /);
  });
});
