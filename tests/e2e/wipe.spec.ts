import { expect, test } from '@playwright/test';

test.describe('ワイプ', () => {
  test('[REQ-FLOW-11] タイトルでは隠れ、プレイ中は左上に出て、HUD の上段と重ならず、タッチを受けない', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile-landscape', '横向きでは案内を表示する');
    // 起動とカウントダウンを含むので、ソフトウェア描画の環境では時間がかかる
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/?stage=test');
    await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
    const wipe = page.getByTestId('wipe');
    await expect(wipe).toBeHidden();

    // ステージと難易度を選んで始める（REQ-FLOW-01）
    await page.locator('.menu-button--stage').click();
    await page.locator('.menu-button--normal').click();
    await expect(page.locator('body')).toHaveAttribute('data-phase', 'countdown');
    await expect(wipe).toBeVisible();

    const box = await wipe.boundingBox();
    const top = await page.locator('.hud__top').boundingBox();
    // 画面（PC では中央の縦長の列）の範囲
    const view = await page.locator('#ui').boundingBox();
    expect(box && top && view).toBeTruthy();
    if (!box || !top || !view) return;
    // 左上（画面の左半分・上半分）にある
    expect(box.x - view.x).toBeLessThan(view.width * 0.1);
    expect(box.x + box.width - view.x).toBeLessThan(view.width * 0.5);
    expect(box.y + box.height - view.y).toBeLessThan(view.height * 0.5);
    // HUD の上段（タイム、スコア）より下
    expect(box.y).toBeGreaterThanOrEqual(top.y + top.height);
    // タッチを受けない
    expect(await wipe.evaluate((e) => getComputedStyle(e).pointerEvents)).toBe('none');
    expect(errors).toEqual([]);
  });
});
