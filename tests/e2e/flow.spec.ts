import { expect, test, type Page } from '@playwright/test';

/** マウスのドラッグで左右にスワイプする（REQ-FLOW-10：タップやボタンは使わない） */
async function swipe(page: Page, dir: -1 | 1): Promise<void> {
  const box = await page.locator('#app').boundingBox();
  if (!box) throw new Error('#app が見つかりません');
  const y = box.y + box.height * 0.6;
  const x0 = box.x + box.width / 2;
  const dx = dir * box.width * 0.3;
  await page.mouse.move(x0, y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(x0 + (dx * i) / 6, y);
  await page.mouse.up();
}

const phase = (page: Page) => page.locator('body');

test.describe('ゲームの流れ', () => {
  test('[REQ-FLOW-01][REQ-FLOW-02][REQ-FLOW-03][REQ-FLOW-04][REQ-FLOW-06][REQ-FLOW-07][REQ-FLOW-10][NFR-FEEL-02] タイトルからリザルトまで進み、リトライとタイトルに戻れる（起動時に画面効果のシェーダーを準備してもエラーが出ない）', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile-landscape', '横向きでは案内を表示する');
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.goto('/?stage=test');
    await expect(phase(page)).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });

    // タイトル（REQ-FLOW-01）
    await expect(phase(page)).toHaveAttribute('data-phase', 'title');
    const title = page.locator('[data-screen="title"]');
    await expect(title).toBeVisible();
    await expect(title).toContainText('テストコース');
    await expect(title).toContainText('スワイプしてスタート');
    await expect(title).toContainText('BEST');

    // カウントダウン（REQ-FLOW-02）
    await swipe(page, 1);
    await expect(phase(page)).toHaveAttribute('data-phase', 'countdown');
    await expect(page.locator('[data-screen="countdown"]')).toBeVisible();
    await expect(page.locator('[data-testid="hud-time"]')).toHaveText('00:00.00');

    // プレイ中の HUD（REQ-FLOW-03）
    await expect(phase(page)).toHaveAttribute('data-phase', 'playing', { timeout: 10_000 });
    await expect(page.locator('[data-testid="hud"]')).toBeVisible();
    await page.waitForTimeout(1500);
    await expect(page.locator('[data-testid="hud-time"]')).not.toHaveText('00:00.00');
    await expect(page.locator('[data-testid="hud-speed"]')).toContainText('km/h');
    await swipe(page, -1); // プレイ中の操作もスワイプ

    // ゴールとリザルト（REQ-FLOW-04, 06）
    await expect(phase(page)).toHaveAttribute('data-phase', 'result', { timeout: 60_000 });
    const result = page.locator('[data-screen="result"]');
    await expect(result).toBeVisible();
    await expect(result.locator('.result__rank')).toHaveText(/^[SABC]$/);
    for (const label of [
      'コイン',
      'ニアミス',
      'トリック',
      '破壊',
      '衝突',
      '最大コンボ',
      'タイムボーナス',
    ]) {
      await expect(result).toContainText(label);
    }
    await expect(result).toContainText('NEW BEST!');
    await expect(result).toContainText('リトライ');

    // 右スワイプでリトライ（REQ-FLOW-07）
    await swipe(page, 1);
    await expect(phase(page)).toHaveAttribute('data-phase', 'countdown');
    await expect(phase(page)).toHaveAttribute('data-phase', 'result', { timeout: 70_000 });

    // 左スワイプでタイトル。自己ベストが表示される（REQ-FLOW-07, 08）
    await swipe(page, -1);
    await expect(phase(page)).toHaveAttribute('data-phase', 'title');
    await expect(title).not.toContainText('BEST ―');
    expect(errors).toEqual([]);
  });
});
