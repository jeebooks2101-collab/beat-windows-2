import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('/usr/local/share/bun-global/node_modules/playwright-core');

const BASE_URL = process.env.BEATS_URL || 'http://localhost:3000';
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'tests', 'baseline');
const FIXTURE_MUSIC = path.join(ROOT, 'tests', 'fixtures', 'music');
const FIXTURE_LYRICS = path.join(ROOT, 'tests', 'fixtures', 'lyrics');
const EXEC_PATH = '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell';

const LIBRARY_SCREENS = [
  { id: 'home', label: 'Home' },
  { id: 'songs', label: 'Songs' },
  { id: 'albums', label: 'Albums' },
  { id: 'artists', label: 'Artists' },
  { id: 'playlists', label: 'Playlists' },
  { id: 'recent', label: 'Recently Played' },
  { id: 'favourites', label: 'Favourites' },
  { id: 'search', label: 'Search' },
  { id: 'settings', label: 'Settings' },
];

const NP_STYLES = [
  { id: 'np-classic', menuLabel: 'Cover + Lyrics' },
  { id: 'np-lyrics-only', menuLabel: 'Lyrics Only' },
  { id: 'np-wavy-card', menuLabel: 'Wavy Card' },
];

const THEMES = ['dark', 'light'];
const THEME_STYLES = ['current', 'liquid-glass'];

async function settle(page, ms = 250) {
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  await page.waitForTimeout(ms);
}

async function setThemeAndStyle(page, theme, themeStyle) {
  // Always switch via Settings buttons for exact UI state consistency
  await page.locator('aside button[title="Settings"]').click();
  await settle(page, 180);

  const themeBtn = page.getByRole('button', { name: theme === 'dark' ? 'Dark' : 'Light', exact: true });
  await themeBtn.click();

  const styleBtn = page.getByRole('button', {
    name: themeStyle === 'current' ? 'Current' : 'Liquid Glass',
    exact: true,
  });
  await styleBtn.click();
  await settle(page, themeStyle === 'liquid-glass' ? 420 : 180);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const browser = await chromium.launch({
    executablePath: EXEC_PATH,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
    ],
  });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 760 },
    deviceScaleFactor: 1,
    reducedMotion: 'no-preference',
  });
  const page = await context.newPage();

  const consoleErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => consoleErrors.push(String(err)));

  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await settle(page, 400);

  // Load dummy fixtures via the hidden webkitdirectory inputs (music first, then lyrics)
  const dirInputs = page.locator('input[type="file"][webkitdirectory]');
  const dirCount = await dirInputs.count();
  if (dirCount < 2) {
    throw new Error(`Expected 2 webkitdirectory inputs, found ${dirCount}`);
  }

  await dirInputs.nth(0).setInputFiles(FIXTURE_MUSIC);
  // Wait for tracks to load into sidebar count badge or player bar
  await page.waitForFunction(() => {
    const btn = document.querySelector('aside button[title="Songs"]');
    return btn && /[1-9]\d*/.test(btn.textContent || '');
  }, { timeout: 15000 });
  await settle(page, 300);

  await dirInputs.nth(1).setInputFiles(FIXTURE_LYRICS);
  await settle(page, 500);

  // Heart first track so Favourites has content
  const favBtn = page.locator('footer button[aria-label*="Add"][aria-label*="favourites"]').first();
  if (await favBtn.count()) {
    await favBtn.click();
    await settle(page, 120);
  }

  // Click play briefly then pause so Recently Played has an entry and lyrics are positioned
  const playBtn = page.locator('footer button[aria-label="Play"]').first();
  if (await playBtn.count()) {
    await playBtn.click();
    await page.waitForTimeout(350);
    const pauseBtn = page.locator('footer button[aria-label="Pause"]').first();
    if (await pauseBtn.count()) {
      await pauseBtn.click();
    }
    await settle(page, 200);
  }

  // Create a dummy playlist so Playlists view shows populated state too
  await page.locator('aside button[title="Playlists"]').click();
  await settle(page, 200);
  const nameInput = page.locator('input[placeholder*="playlist" i], input[placeholder*="name" i]').first();
  if (await nameInput.count()) {
    await nameInput.fill('Fixture Mix');
    const createBtn = page.getByRole('button', { name: /create/i }).first();
    if (await createBtn.count()) {
      await createBtn.click();
      await settle(page, 200);
    }
  } else {
    const newBtn = page.getByRole('button', { name: /new playlist|create playlist/i }).first();
    if (await newBtn.count()) {
      await newBtn.click();
      await settle(page, 150);
      const modalInput = page.locator('input[type="text"]').first();
      if (await modalInput.count()) {
        await modalInput.fill('Fixture Mix');
        const confirmBtn = page.getByRole('button', { name: /^create/i }).first();
        if (await confirmBtn.count()) await confirmBtn.click();
        await settle(page, 200);
      }
    }
  }

  // Wait out the transient "Created playlist" toast before capturing baselines
  await page.waitForSelector('[role="status"]', { state: 'detached', timeout: 5000 }).catch(() => {});

  const captured = [];

  for (const theme of THEMES) {
    for (const themeStyle of THEME_STYLES) {
      await setThemeAndStyle(page, theme, themeStyle);

      // 1) All 9 library screens
      for (const screen of LIBRARY_SCREENS) {
        if (screen.id === 'search') {
          const searchInput = page.locator('aside input[aria-label="Search library"]');
          await searchInput.fill('Alpha');
          await settle(page, 260);
        } else {
          // Clear search if navigating away from search
          const clearBtn = page.locator('aside button[aria-label="Clear search"]');
          if (await clearBtn.count()) {
            await clearBtn.click();
            await settle(page, 100);
          }
          await page.locator(`aside button[title="${screen.label}"]`).click();
          await settle(page, themeStyle === 'liquid-glass' ? 350 : 220);
        }

        await page.evaluate(() => {
          const main = document.querySelector('main');
          if (main) main.scrollTop = 0;
        });
        await settle(page, 100);

        const fileName = `${screen.id}__${theme}__${themeStyle}.png`;
        await page.screenshot({ path: path.join(OUT_DIR, fileName), animations: 'allow' });
        captured.push(fileName);
      }

      // Clear search before Now Playing
      const clearBtn = page.locator('aside button[aria-label="Clear search"]');
      if (await clearBtn.count()) {
        await clearBtn.click();
        await settle(page, 100);
      }

      // Open Now Playing screen
      const openNpBtn = page.locator('footer button[aria-label^="Open Now Playing"]').first();
      await openNpBtn.click();
      await page.locator('[data-testid="now-playing-screen"]').waitFor({ state: 'visible', timeout: 5000 });
      await settle(page, 350);

      // 2) All 3 player styles
      for (const style of NP_STYLES) {
        await page.locator('button[aria-label="Switch Now Playing style"]').click();
        await settle(page, 150);
        await page.getByRole('menuitemradio', { name: style.menuLabel }).click();
        await settle(page, themeStyle === 'liquid-glass' ? 420 : 260);

        const fileName = `${style.id}__${theme}__${themeStyle}.png`;
        await page.screenshot({ path: path.join(OUT_DIR, fileName), animations: 'allow' });
        captured.push(fileName);
      }

      // Exit Now Playing back to library
      await page.locator('button[aria-label="Back to Home"]').click();
      await settle(page, 220);
    }
  }

  await browser.close();

  console.log(`Captured ${captured.length} baseline screenshots under tests/baseline/`);
  if (consoleErrors.length > 0) {
    console.log(`Console/page errors (${consoleErrors.length}):`);
    for (const e of consoleErrors.slice(0, 10)) console.log('  -', e);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
