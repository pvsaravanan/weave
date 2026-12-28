import { expect, type Page, test } from '@playwright/test';

const LIGHT_APP = 'rgb(236, 236, 239)';
const DARK_APP = 'rgb(15, 15, 18)';

const expectBackground = (page: Page, color: string) =>
  expect(page.locator('body')).toHaveCSS('background-color', color);

test.describe('theme', () => {
  test('follows the computer and changes with it', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await expectBackground(page, LIGHT_APP);

    await page.emulateMedia({ colorScheme: 'dark' });
    await expectBackground(page, DARK_APP);
  });

  test('a saved choice wins over the computer, before the app starts', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.addInitScript(() => localStorage.setItem('weave:theme', 'dark'));
    await page.route('**/src/main.tsx', (route) => route.abort());
    await page.goto('/');

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.unroute('**/src/main.tsx');
    await page.reload();
    await expectBackground(page, DARK_APP);
  });
});

test('the font comes with the app', async ({ page, baseURL }) => {
  const hosts = new Set<string>();
  page.on('request', (request) => {
    if (request.url().startsWith('http')) hosts.add(new URL(request.url()).origin);
  });
  await page.goto('/');

  const loaded = await page.evaluate(async () => {
    const faces = await document.fonts.load('16px "Plus Jakarta Sans Variable"', 'Weave');
    return faces.map((face) => face.status);
  });

  expect(loaded).toEqual(['loaded']);
  expect([...hosts]).toEqual([baseURL]);
});

test('a wide window shows the sidebar beside the panel', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');

  expect(await page.getByRole('complementary').boundingBox()).toMatchObject({ x: 0, width: 268 });
  expect(await page.getByRole('main').boundingBox()).toEqual({
    x: 268,
    y: 10,
    width: 1002,
    height: 780,
  });
  await expect(page.getByRole('button', { name: 'Open sidebar' })).toBeHidden();
});

test.describe('on a phone', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
  });

  test('the panel fills the window and the sidebar is hidden', async ({ page }) => {
    expect(await page.getByRole('main').boundingBox()).toEqual({
      x: 0,
      y: 0,
      width: 390,
      height: 844,
    });
    await expect(page.getByRole('complementary')).toBeHidden();
  });

  test('the drawer opens by keyboard, and escape returns the focus', async ({ page }) => {
    const button = page.getByRole('button', { name: 'Open sidebar' });
    await button.press('Enter');
    await expect(page.getByRole('complementary')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.getByRole('complementary')).toBeHidden();
    await expect(button).toBeFocused();
  });

  test('a tap outside closes the drawer', async ({ page }) => {
    await page.getByRole('button', { name: 'Open sidebar' }).click();
    await expect(page.getByRole('complementary')).toBeVisible();

    await page.mouse.click(350, 400);
    await expect(page.getByRole('complementary')).toBeHidden();
  });

  test('widening the window with the drawer open keeps the layout', async ({ page }) => {
    await page.getByRole('button', { name: 'Open sidebar' }).click();
    await page.setViewportSize({ width: 1280, height: 800 });

    await expect(page.getByRole('complementary')).toBeVisible();
    expect(await page.getByRole('main').boundingBox()).toMatchObject({ x: 268, width: 1002 });
  });

  test('reduced motion turns the animation off', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('button', { name: 'Open sidebar' }).click();

    await expect(page.getByRole('complementary')).toHaveCSS('animation-name', 'none');
  });
});
