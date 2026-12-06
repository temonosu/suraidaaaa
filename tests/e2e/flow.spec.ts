import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';

/** 画面のボタンを押す（REQ-FLOW-10）。スマホではタッチ、PC ではマウスで押す */
async function press(button: Locator, info: TestInfo): Promise<void> {
  if (info.project.use.hasTouch) await button.tap();
  else await button.click();
}

/** マウスのドラッグで左右にスワイプする */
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

/** WebGL のシェーダー（プログラム）を作った回数を、その時の画面（data-phase）ごとに数える（NFR-FEEL-02） */
function countShaderLinks(): void {
  const counts: Record<string, number> = {};
  (window as unknown as { __links: Record<string, number> }).__links = counts;
  for (const proto of [WebGL2RenderingContext.prototype, WebGLRenderingContext.prototype]) {
    const link = proto.linkProgram;
    proto.linkProgram = function (this: WebGLRenderingContext, program: WebGLProgram) {
      const key = document.body?.dataset['phase'] ?? 'boot';
      counts[key] = (counts[key] ?? 0) + 1;
      link.call(this, program);
    };
  }
}

test.describe('ゲームの流れ', () => {
  test('[REQ-FLOW-01][REQ-FLOW-02][REQ-FLOW-03][REQ-FLOW-04][REQ-FLOW-06][REQ-FLOW-07][REQ-FLOW-08][REQ-FLOW-10][NFR-FEEL-02] タイトルでステージと難易度を選んでリザルトまで進み、ボタンとスワイプでリトライ・タイトルに戻れる（起動時にシェーダーを準備してもエラーが出ず、プレイ中に新しいシェーダーを作らない）', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile-landscape', '横向きでは案内を表示する');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.addInitScript(countShaderLinks);
    await page.goto('/?stage=test');
    await expect(phase(page)).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });

    // タイトル（REQ-FLOW-01）：タイトル、音のボタン、ステージのボタン。スワイプでは始まらない
    await expect(phase(page)).toHaveAttribute('data-phase', 'title');
    const title = page.locator('[data-screen="title"]');
    await expect(title).toBeVisible();
    await expect(title.locator('.title__name')).toBeVisible();
    await expect(page.locator('.sound-toggle')).toBeVisible();
    const stageButton = title.locator('.menu-button--stage');
    await expect(stageButton).toHaveCount(1);
    await expect(stageButton).toContainText('テストコース');
    await expect(stageButton).toContainText('BEST');
    await swipe(page, 1);
    await expect(phase(page)).toHaveAttribute('data-phase', 'title');

    // ステージ → 難易度。戻るでステージ選びへ
    await press(stageButton, testInfo);
    await expect(title.locator('.menu-button--normal')).toBeVisible();
    await expect(title.locator('.menu-button--hard')).toBeVisible();
    await press(title.locator('.menu-button--back'), testInfo);
    await expect(stageButton).toBeVisible();
    await press(stageButton, testInfo);
    await press(title.locator('.menu-button--normal'), testInfo);

    // カウントダウン（REQ-FLOW-02）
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
    await expect(result).toContainText('ふつう');

    // 「リトライ」のボタンでリトライ（REQ-FLOW-07, 10）
    await press(result.locator('.menu-button--retry'), testInfo);
    await expect(phase(page)).toHaveAttribute('data-phase', 'countdown');
    await expect(phase(page)).toHaveAttribute('data-phase', 'result', { timeout: 70_000 });

    // 左スワイプでもタイトルに戻れる。前のステージの難易度選びから出て、ふつうの自己ベストが表示される（REQ-FLOW-01, 07, 08）
    await swipe(page, -1);
    await expect(phase(page)).toHaveAttribute('data-phase', 'title');
    await expect(title.locator('.menu-button--normal')).toBeVisible();
    await expect(title.locator('.menu-button--normal')).not.toContainText('BEST ―');
    await expect(title.locator('.menu-button--hard')).toContainText('BEST ―');
    expect(errors).toEqual([]);

    // プレイ中（2回分）に新しいシェーダーを作っていない（NFR-FEEL-02）
    const links = await page.evaluate(
      () => (window as unknown as { __links: Record<string, number> }).__links,
    );
    expect(Object.values(links).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    expect(links['playing'] ?? 0).toBe(0);
    expect(links['goal'] ?? 0).toBe(0);
  });
});
