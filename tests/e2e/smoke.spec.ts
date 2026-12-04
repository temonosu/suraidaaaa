import { expect, test, type Page } from '@playwright/test';

/** ページを開き、コンソールエラーを集めながら最初の描画を待つ */
async function openAndWaitReady(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
  return errors;
}

test.describe('起動', () => {
  test('[REQ-SETUP-02][REQ-SETUP-06][REQ-SETUP-17] ビルド成果物が表示され、デモシーンが描画され、エラーが出ない', async ({
    page,
  }) => {
    const errors = await openAndWaitReady(page);
    const canvas = page.locator('#app > canvas');
    await expect(canvas).toBeVisible();
    await expect(page.locator('#unsupported')).toBeHidden();
    // 数フレーム進めてもエラーが出ない
    await page.waitForTimeout(500);
    expect(errors).toEqual([]);
  });

  test('[REQ-SETUP-09] canvas は表示領域いっぱいに広がり、ピクセル比は上限（2）を超えない', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile-portrait', '縦画面のスマホで確認する');
    await openAndWaitReady(page);
    const size = await page.locator('#app > canvas').evaluate((c: HTMLCanvasElement) => ({
      cssW: c.clientWidth,
      cssH: c.clientHeight,
      w: c.width,
      h: c.height,
    }));
    expect(size.cssW).toBe(390);
    expect(size.cssH).toBe(844);
    // deviceScaleFactor は 3 だが、上限の 2 で描画する
    expect(size.w).toBe(780);
    expect(size.h).toBe(1688);
  });

  test('[REQ-SETUP-09] 画面サイズが変わると、描画サイズが追従する', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile-portrait', '縦画面のスマホで確認する');
    await openAndWaitReady(page);
    await page.setViewportSize({ width: 360, height: 780 });
    await expect
      .poll(() => page.locator('#app > canvas').evaluate((c: HTMLCanvasElement) => c.width))
      .toBe(720);
    const cssH = await page.locator('#app > canvas').evaluate((c) => c.clientHeight);
    expect(cssH).toBe(780);
  });
});
