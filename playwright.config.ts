import { defineConfig } from '@playwright/test';

/** ブラウザがあらかじめ用意された環境では、PW_CHROMIUM_PATH でその実行ファイルを指定する */
const executablePath = process.env['PW_CHROMIUM_PATH'];

const mobile = { isMobile: true, hasTouch: true, deviceScaleFactor: 3 };

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env['CI']),
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'off',
    launchOptions: {
      // ヘッドレスでも WebGL2 を使えるよう、ソフトウェア描画（SwiftShader）を有効にする
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
      ...(executablePath ? { executablePath } : {}),
    },
  },
  projects: [
    {
      name: 'mobile-portrait',
      use: { browserName: 'chromium', viewport: { width: 390, height: 844 }, ...mobile },
    },
    {
      name: 'mobile-landscape',
      use: { browserName: 'chromium', viewport: { width: 844, height: 390 }, ...mobile },
    },
    {
      name: 'desktop-wide',
      use: { browserName: 'chromium', viewport: { width: 1280, height: 800 } },
    },
  ],
  // ビルド成果物に対してテストする（REQ-SETUP-02）
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env['CI'],
    timeout: 120_000,
  },
});
