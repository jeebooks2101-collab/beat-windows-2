import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const { chromium } = require('/usr/local/share/bun-global/node_modules/playwright-core');

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');
const BASELINE_DIR = path.join(ROOT, 'tests', 'baseline');
const OUT_DIR = path.join(ROOT, 'tests', 'current');
const FIXTURE_MUSIC = path.join(ROOT, 'tests', 'fixtures', 'music');
const FIXTURE_LYRICS = path.join(ROOT, 'tests', 'fixtures', 'lyrics');
const EXEC_PATH = '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
};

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

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      if (urlPath === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }
      let filePath = path.join(DIST_DIR, urlPath === '/' ? 'index.html' : urlPath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(DIST_DIR, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function settle(page, ms = 220) {
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  await page.waitForTimeout(ms);
}

async function setThemeAndStyle(page, theme, themeStyle) {
  await page.locator('aside button[title="Settings"]').click();
  await settle(page, 180);
  await page.getByRole('button', { name: theme === 'dark' ? 'Dark' : 'Light', exact: true }).click();
  await page.getByRole('button', {
    name: themeStyle === 'current' ? 'Current' : 'Liquid Glass',
    exact: true,
  }).click();
  await settle(page, themeStyle === 'liquid-glass' ? 420 : 180);
}

function compareImages(baselinePath, currentPath) {
  try {
    execFileSync('compare', ['-metric', 'AE', '-fuzz', '3%', baselinePath, currentPath, 'null:'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return 0;
  } catch (err) {
    // ImageMagick compare exits with status 1 when images differ and writes pixel count to stderr
    const stderr = String(err.stderr || '').trim().split(/\s+/)[0];
    const num = Number.parseFloat(stderr);
    return Number.isFinite(num) ? num : -1;
  }
}

async function main() {
  const onlyScreens = process.env.ONLY_SCREENS ? process.env.ONLY_SCREENS.split(',') : null;
  const maxDiffPct = Number.parseFloat(process.env.MAX_DIFF_PCT || '2.0');
  const measurePerf = process.env.MEASURE_PERF === '1';

  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const { server, port } = await startStaticServer();
  const baseUrl = `http://127.0.0.1:${port}`;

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
      '--enable-precise-memory-info',
    ],
  });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 760 },
    deviceScaleFactor: 1,
    reducedMotion: 'no-preference',
  });
  const page = await context.newPage();

  const externalRequests = [];
  const consoleErrors = [];

  page.on('request', (req) => {
    const u = req.url();
    if (/^https?:\/\//i.test(u) && !u.startsWith(baseUrl)) {
      externalRequests.push(u);
    }
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => consoleErrors.push(String(err)));

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await settle(page, 350);

  // Measure idle startup performance if requested
  if (measurePerf) {
    const idleStats = await page.evaluate(() => ({
      heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(2) : null,
      scriptsLoaded: performance.getEntriesByType('resource').filter((e) => e.initiatorType === 'script').map((e) => e.name.split('/').pop()),
    }));
    console.log('PERF_IDLE:', JSON.stringify(idleStats));
  }

  // Load dummy fixtures
  const dirInputs = page.locator('input[type="file"][webkitdirectory]');
  await dirInputs.nth(0).setInputFiles(FIXTURE_MUSIC);
  await page.waitForFunction(() => {
    const btn = document.querySelector('aside button[title="Songs"]');
    return btn && /[1-9]\d*/.test(btn.textContent || '');
  }, { timeout: 15000 });
  await settle(page, 300);

  await dirInputs.nth(1).setInputFiles(FIXTURE_LYRICS);
  await settle(page, 500);

  const favBtn = page.locator('footer button[aria-label*="Add"][aria-label*="favourites"]').first();
  if (await favBtn.count()) {
    await favBtn.click();
    await settle(page, 120);
  }

  const playBtn = page.locator('footer button[aria-label="Play"]').first();
  if (await playBtn.count()) {
    await playBtn.click();
    await page.waitForTimeout(350);
    const pauseBtn = page.locator('footer button[aria-label="Pause"]').first();
    if (await pauseBtn.count()) await pauseBtn.click();
    await settle(page, 200);
  }

  // Create dummy playlist
  await page.locator('aside button[title="Playlists"]').click();
  await settle(page, 200);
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
  await page.waitForSelector('[role="status"]', { state: 'detached', timeout: 5000 }).catch(() => {});

  const diffs = [];
  const totalPixels = 1280 * 760;

  for (const theme of ['dark', 'light']) {
    for (const themeStyle of ['current', 'liquid-glass']) {
      await setThemeAndStyle(page, theme, themeStyle);

      if (measurePerf && theme === 'dark' && themeStyle === 'current') {
        const curStats = await page.evaluate(() => ({
          heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(2) : null,
          scriptsLoaded: performance.getEntriesByType('resource').filter((e) => e.initiatorType === 'script').map((e) => e.name.split('/').pop()),
        }));
        console.log('PERF_CURRENT_LOADED:', JSON.stringify(curStats));
      }
      if (measurePerf && theme === 'dark' && themeStyle === 'liquid-glass') {
        const lgStats = await page.evaluate(() => ({
          heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(2) : null,
          scriptsLoaded: performance.getEntriesByType('resource').filter((e) => e.initiatorType === 'script').map((e) => e.name.split('/').pop()),
        }));
        console.log('PERF_LIQUID_GLASS_LOADED:', JSON.stringify(lgStats));
      }

      for (const screen of LIBRARY_SCREENS) {
        if (onlyScreens && !onlyScreens.includes(screen.id)) continue;
        if (screen.id === 'search') {
          await page.locator('aside input[aria-label="Search library"]').fill('Alpha');
          await settle(page, 260);
        } else {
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
        const curPath = path.join(OUT_DIR, fileName);
        await page.screenshot({ path: curPath, animations: 'allow' });
        const basePath = path.join(BASELINE_DIR, fileName);
        if (fs.existsSync(basePath)) {
          const ae = compareImages(basePath, curPath);
          const pct = ae >= 0 ? +((ae / totalPixels) * 100).toFixed(3) : -1;
          diffs.push({ fileName, ae, pct });
        }
      }

      const clearBtn = page.locator('aside button[aria-label="Clear search"]');
      if (await clearBtn.count()) {
        await clearBtn.click();
        await settle(page, 100);
      }

      const wantsNp = !onlyScreens || NP_STYLES.some((s) => onlyScreens.includes(s.id));
      if (wantsNp) {
        await page.locator('footer button[aria-label^="Open Now Playing"]').first().click();
        await page.locator('[data-testid="now-playing-screen"]').waitFor({ state: 'visible', timeout: 5000 });
        await settle(page, 350);

        for (const style of NP_STYLES) {
          if (onlyScreens && !onlyScreens.includes(style.id)) continue;
          await page.locator('button[aria-label="Switch Now Playing style"]').click();
          await settle(page, 150);
          await page.getByRole('menuitemradio', { name: style.menuLabel }).click();
          await settle(page, themeStyle === 'liquid-glass' ? 420 : 260);

          const fileName = `${style.id}__${theme}__${themeStyle}.png`;
          const curPath = path.join(OUT_DIR, fileName);
          await page.screenshot({ path: curPath, animations: 'allow' });
          const basePath = path.join(BASELINE_DIR, fileName);
          if (fs.existsSync(basePath)) {
            const ae = compareImages(basePath, curPath);
            const pct = ae >= 0 ? +((ae / totalPixels) * 100).toFixed(3) : -1;
            diffs.push({ fileName, ae, pct });
          }
        }

        await page.locator('button[aria-label="Back to Home"]').click();
        await settle(page, 220);
      }
    }
  }

  await browser.close();
  server.close();

  const flagged = diffs.filter((d) => d.pct < 0 || d.pct > maxDiffPct);
  const maxSeen = diffs.reduce((m, d) => (d.pct > m ? d.pct : m), 0);

  console.log(`EXTERNAL_REQUESTS: ${externalRequests.length}`);
  if (externalRequests.length > 0) console.log('  ', externalRequests);
  console.log(`CONSOLE_ERRORS: ${consoleErrors.length}`);
  if (consoleErrors.length > 0) console.log('  ', consoleErrors.slice(0, 10));
  console.log(`COMPARED: ${diffs.length} screenshots | MAX_DIFF_PCT: ${maxSeen}% | FLAGGED (>${maxDiffPct}%): ${flagged.length}`);
  for (const d of diffs.filter((x) => x.pct > 0.1).sort((a, b) => b.pct - a.pct).slice(0, 12)) {
    console.log(`  DIFF ${d.fileName}: ${d.pct}% (${d.ae} px)`);
  }

  if (externalRequests.length > 0 || consoleErrors.length > 0 || flagged.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
