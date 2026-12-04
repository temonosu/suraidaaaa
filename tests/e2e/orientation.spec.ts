import { expect, test } from '@playwright/test';

test.describe('画面の向きとレイアウト', () => {
  test('[REQ-SETUP-12] タッチ端末の横向きでだけ「縦向きにしてください」を表示する', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const overlay = page.locator('#rotate-overlay');
    if (testInfo.project.name === 'mobile-landscape') {
      await expect(overlay).toBeVisible();
      await expect(overlay).toContainText('縦向きにしてください');
    } else {
      // 縦画面のスマホと、PC の横長画面では表示しない
      await expect(overlay).toBeHidden();
    }
  });

  test('[REQ-SETUP-19] PC の横長画面では、縦長（9:19.5）の表示領域を中央に置く', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-wide', 'PC の横長画面で確認する');
    await page.goto('/');
    const box = await page.locator('#app').boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;
    const viewport = page.viewportSize() ?? { width: 0, height: 0 };
    expect(box.height).toBeCloseTo(viewport.height, 0);
    expect(box.width / box.height).toBeCloseTo(9 / 19.5, 2);
    const center = box.x + box.width / 2;
    expect(center).toBeCloseTo(viewport.width / 2, 0);
  });

  test('[REQ-SETUP-19] スマホの縦画面では、表示領域は画面いっぱい', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile-portrait', '縦画面のスマホで確認する');
    await page.goto('/');
    const box = await page.locator('#app').boundingBox();
    expect(box).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  });
});
