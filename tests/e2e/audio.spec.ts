import { expect, test } from '@playwright/test';

test.describe('音', () => {
  test('[REQ-AUDIO-01][REQ-AUDIO-05] 音のボタンで消せて、設定が残り、押しても画面は進まない', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile-landscape', '横向きでは案内を表示する');
    // 読み込みを 2 回するので、ソフトウェア描画の環境では既定の 30 秒ぎりぎりになる
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/?stage=test');
    await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
    await expect(page.locator('body')).toHaveAttribute('data-phase', 'title');

    const toggle = page.locator('.sound-toggle');
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(toggle).toHaveAttribute('aria-label', '音を消す');

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(toggle).toHaveAttribute('aria-label', '音を出す');
    await page.waitForTimeout(300);
    await expect(page.locator('body')).toHaveAttribute('data-phase', 'title');

    await page.reload();
    await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
    await expect(page.locator('.sound-toggle')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('.sound-toggle').click();
    await expect(page.locator('.sound-toggle')).toHaveAttribute('aria-pressed', 'false');
    expect(errors).toEqual([]);
  });
});
