/*
 * macOS only (run by .github/workflows/mac-window.yml): the native window buttons sit in the middle of the
 * page's 44 px title bar, and the title bar still moves the window (drag, double click, drag to the top edge fills
 * the screen). Mouse events come from cliclick (brew install cliclick).
 * It photographs the real screen (screencapture), since the native buttons are not part of the page.
 * Pictures and measures go to test-results/mac-window/.
 */
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeApp, editorWindow } from './support/windows';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.join(root, 'test-results', 'mac-window');
const variant = 'mac';
let app: ElectronApplication | undefined;
let page: Page;

test.skip(process.platform !== 'darwin', 'macOS only');
test.afterAll(async () => {
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, `${variant}-log.txt`), log.join('\n') + '\n');
  await closeApp(app);
});

type Rect = { x: number; y: number; width: number; height: number };
const bounds = () => app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('index.html'))!.getBounds());
const focus = () =>
  app!.evaluate(({ app: a, BrowserWindow }) => {
    a.focus({ steal: true });
    const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('index.html'))!;
    w.show();
    w.focus();
  });
const capture = (name: string) => {
  const file = path.join(out, `${variant}-${name}.png`);
  execFileSync('screencapture', ['-x', file]);
  return file;
};
/** cliclick: mouse events at screen points. */
const click = (...cmds: string[]) => execFileSync('cliclick', ['-e', '150', ...cmds]);
const log: string[] = [];
const problems: string[] = [];
const note = (s: string) => {
  log.push(s);
  console.log(`[mac-window ${variant}] ${s}`);
};

test('macOS window buttons and title bar', async () => {
  test.setTimeout(240_000);
  fs.mkdirSync(out, { recursive: true });
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-mac-'));
  fs.writeFileSync(path.join(work, 'config.json'), JSON.stringify({ version: 2, settings: { shell: 'bash', theme: 'system', appMenu: 'own' }, trays: [] }));
  app = await electron.launch({
    args: [root, `--data-dir=${path.join(work, 'data')}`, `--config=${path.join(work, 'config.json')}`],
    env: { ...process.env, TRAYCOMMAND_E2E: '1', TRAYCOMMAND_AGENTS_HOME: path.join(work, 'home') },
  });
  page = await editorWindow(app);
  await page.waitForSelector('[data-testid="tray-list"]');
  const notNow = page.getByRole('button', { name: 'Not now' });
  if (await notNow.isVisible().catch(() => false)) await notNow.click();

  const display = await app.evaluate(({ screen }) => {
    const d = screen.getPrimaryDisplay();
    return { bounds: d.bounds, workArea: d.workArea, scale: d.scaleFactor };
  });
  await app.evaluate(({ BrowserWindow }, wa) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('index.html'))!;
    if (w.isMaximized()) w.unmaximize();
    w.setBounds({ x: wa.x + 40, y: wa.y + 40, width: 880, height: 580 });
  }, display.workArea);
  await page.waitForTimeout(800);
  note(`display ${JSON.stringify(display)} macOS ${execFileSync('sw_vers', ['-productVersion']).toString().trim()}`);

  for (const look of ['aurora', 'terminal', 'brutal', 'neon']) {
    await page.getByTestId('tab-settings').click();
    await page.getByTestId(`look-${look}`).click();
    await page.keyboard.press('Meta+S');
    await expect(page.getByTestId('savebar')).toBeHidden();
    await page.getByTestId('tab-trays').click();
    await focus();
    await page.waitForTimeout(800);

    const b = await bounds();
    const bar = await page.evaluate(() => {
      const r = document.querySelector('.titlebar')!.getBoundingClientRect();
      return { top: r.top, height: r.height };
    });
    const file = capture(look);
    const m = await app.evaluate(({ nativeImage }, a) => {
      const img = nativeImage.createFromPath(a.file);
      const size = img.getSize();
      const px = img.toBitmap(); // BGRA
      const s = size.width / a.screenWidth; // pixels per point
      const x0 = Math.round(a.b.x * s), y0 = Math.round(a.b.y * s), x1 = Math.round((a.b.x + 82) * s), y1 = Math.round((a.b.y + 60) * s);
      const kinds = {
        red: (r: number, g: number, bl: number) => r > 190 && g < 130 && bl < 130,
        yellow: (r: number, g: number, bl: number) => r > 190 && g > 140 && bl < 100,
        green: (r: number, g: number, bl: number) => g > 150 && r < 150 && bl < 130,
      };
      const found: Record<string, { top: number; bottom: number; left: number; right: number; n: number } | null> = {};
      for (const [k, test] of Object.entries(kinds)) {
        let top = Infinity, bottom = -Infinity, left = Infinity, right = -Infinity, n = 0;
        for (let y = y0; y < y1; y++)
          for (let x = x0; x < x1; x++) {
            const i = (y * size.width + x) * 4;
            if (test(px[i + 2]!, px[i + 1]!, px[i]!)) {
              n++;
              top = Math.min(top, y); bottom = Math.max(bottom, y); left = Math.min(left, x); right = Math.max(right, x);
            }
          }
        found[k] = n > 10 ? { top: (top - y0) / s, bottom: (bottom + 1 - y0) / s, left: (left - x0) / s, right: (right + 1 - x0) / s, n } : null;
      }
      const crop = img.crop({ x: x0, y: y0, width: Math.round(160 * s), height: Math.round(60 * s) });
      return { s, size, found, crop: crop.resize({ width: Math.round(160 * 6), quality: 'good' }).toPNG().toString('base64') };
    }, { file, b, screenWidth: display.bounds.width });
    fs.writeFileSync(path.join(out, `${variant}-${look}-zoom.png`), Buffer.from(m.crop, 'base64'));
    const middle = bar.top + bar.height / 2;
    note(`${look}: window ${JSON.stringify(b)} titlebar ${JSON.stringify(bar)} middle ${middle} buttons ${JSON.stringify(m.found)}`);
    for (const k of ['red', 'yellow', 'green']) {
      const f = m.found[k];
      if (!f) { problems.push(`${look}: ${k} button not seen`); continue; }
      const centre = (f!.top + f!.bottom) / 2;
      note(`${look}: ${k} centre ${centre} (title bar middle ${middle}, off by ${(centre - middle).toFixed(2)})`);
      if (Math.abs(centre - middle) > 0.5) problems.push(`${look}: ${k} off centre by ${(centre - middle).toFixed(2)}`);
    }
  }

  // the title bar moves the window: an empty spot right of the tabs
  await focus();
  const spot = async () => {
    const b = await bounds();
    const p = await page.evaluate(() => {
      const bar = document.querySelector('.titlebar')!;
      const r = bar.getBoundingClientRect();
      const y = r.top + r.height / 2;
      const empty: number[] = [];
      for (let x = Math.min(window.innerWidth, r.right) - 4; x > r.left + 84; x--) if (document.elementFromPoint(x, y) === bar) empty.push(x);
      // the middle of the widest run of empty points
      let best = [0, 0], start = 0;
      for (let i = 1; i <= empty.length; i++)
        if (i === empty.length || empty[i - 1]! - empty[i]! !== 1) {
          if (i - start > best[1]! - best[0]!) best = [start, i];
          start = i;
        }
      return { x: empty[Math.floor((best[0]! + best[1]!) / 2)] ?? -1, y, runs: empty.length };
    });
    return { x: Math.round(b.x + p.x), y: Math.round(b.y + p.y), b };
  };
  let s = await spot();
  note(`drag spot ${JSON.stringify(s)}`);
  click(`m:${s.x},${s.y}`, `dd:${s.x},${s.y}`, `dm:${s.x + 40},${s.y + 30}`, `dm:${s.x + 80},${s.y + 60}`, `du:${s.x + 80},${s.y + 60}`);
  await page.waitForTimeout(800);
  const moved = await bounds();
  if (moved.x === s.b.x && moved.y === s.b.y) problems.push('drag did not move the window');
  note(`drag: before ${JSON.stringify(s.b)} after ${JSON.stringify(moved)}`);
  capture('after-drag');

  s = await spot();
  click(`dc:${s.x},${s.y}`);
  await page.waitForTimeout(1500);
  const zoomed = await bounds();
  note(`double click: before ${JSON.stringify(s.b)} after ${JSON.stringify(zoomed)} (work area ${JSON.stringify(display.workArea)})`);
  capture('after-double-click');
  s = await spot();
  click(`dc:${s.x},${s.y}`);
  await page.waitForTimeout(1500);
  note(`double click again: ${JSON.stringify(await bounds())}`);

  // drag to the top edge of the screen (macOS 15+ fills the screen), from a window of normal size
  const tx = Math.round(display.bounds.x + display.bounds.width / 2);
  const toTop = (x: number, y: number, name: string) => {
    click(`m:${x},${y}`, `dd:${x},${y}`, `dm:${x + 10},${y + 5}`, `dm:${Math.round((x + tx) / 2)},${Math.max(display.bounds.y + 60, y - 20)}`, `dm:${tx},${display.bounds.y + 20}`, `dm:${tx},${display.bounds.y + 5}`, `dm:${tx},${display.bounds.y + 1}`, 'w:500', `dm:${tx},${display.bounds.y}`, 'w:1500', `dm:${tx + 1},${display.bounds.y}`, 'w:500');
    capture(`${name}-top-edge-held`);
    click(`du:${tx},${display.bounds.y}`);
  };
  await app.evaluate(({ BrowserWindow }, wa) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('index.html'))!;
    if (w.isMaximized()) w.unmaximize();
    w.setBounds({ x: wa.x + 40, y: wa.y + 40, width: 880, height: 580 });
  }, display.workArea);
  await focus();
  await page.waitForTimeout(1000);
  s = await spot();
  note(`top edge: before ${JSON.stringify(s.b)}`);
  toTop(s.x, s.y, 'app');
  await page.waitForTimeout(2000);
  const top = await bounds();
  const full = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('index.html'))!.isFullScreen());
  note(`drag to top edge: after ${JSON.stringify(top)} fullscreen ${full} (work area ${JSON.stringify(display.workArea)})`);
  capture('after-top-edge');
  const wa = display.workArea;
  if (top.x !== wa.x || top.y !== wa.y || top.width !== wa.width || top.height !== wa.height) problems.push(`drag to the top edge did not fill the screen: ${JSON.stringify(top)}`);

  note(`problems: ${JSON.stringify(problems)}`);
  expect(problems).toEqual([]);
});
