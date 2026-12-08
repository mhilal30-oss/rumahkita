import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.PORT || 4173);

export default defineConfig({
  testDir: './ui',
  timeout: 180_000,
  fullyParallel: true,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'laporan' }]],
  outputDir: 'hasil',
  use: {
    baseURL: `http://127.0.0.1:${PORT}/`,
    // Service worker dimatikan supaya setiap tes memuat file terbaru dan permintaan jaringan terlihat.
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    timezoneId: 'Asia/Jakarta',
    locale: 'id-ID',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: { command: 'node server.mjs', url: `http://127.0.0.1:${PORT}/`, reuseExistingServer: true },
});
