import { _electron as electron, expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { closeApp, editorWindow } from './support/windows';
import { openCard } from './support/editor';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Entries made by the lines a command prints (items): in the tray menu, in sub menus by folder, in the
// launcher; the same lines as the choices of a "select" with a search field in the form.

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const shots = path.join(root, 'test-results', 'screens');
let app: ElectronApplication;
let page: Page;
let launcher: Page;
let work: string;
const out = (f: string) => path.join(work, 'out', f);
const read = (f: string) => (fs.existsSync(out(f)) ? fs.readFileSync(out(f), 'utf8').trim() : undefined);

/** apps.txt as the portal script writes it: favourites first, then all the apps by folder. */
const APPS = [
  '★ 5250 BancoBPM\t5250 BancoBPM',
  '★ Oracle SQL Developer\tOracle SQL Developer',
  '---',
  ...['PRODUZIONE\\SMART WORKING TOOLS\\5250 BancoBPM', 'PRODUZIONE\\SMART WORKING TOOLS\\Remote Desktop', 'PRODUZIONE\\Outlook', 'IT TOOLS\\ORACLE\\Oracle SQL Developer', 'IT TOOLS\\ORACLE\\SQL Plus', 'IT TOOLS\\Putty', 'IT TOOLS\\WinSCP', 'Città di prova', 'Notepad++', 'Calculator', 'Paint'],
].join('\n');

type Hook = {
  __traycommand: {
    engine: { get(k: string): { busy: boolean; generated?: { at?: number } } | undefined; click(k: string): Promise<boolean>; refreshItems(e: unknown): Promise<void> };
    trays: { menuFor(k: string): Electron.Menu; trayImage(e: unknown): Electron.NativeImage };
    launcher: { open(): Promise<void> };
  };
};
const hook = <T,>(fn: string) =>
  app.evaluate(async (_e, src) => {
    const tc = (globalThis as unknown as Hook).__traycommand;
    return new Function('tc', `return (async () => { ${src} })()`)(tc);
  }, fn) as Promise<T>;

/** The tray menu as text: labels, sub menus indented, separators, greyed out ones in brackets. */
const menuText = (key: string) =>
  hook<string[]>(`
    const lines = [];
    const walk = (menu, depth) => {
      for (const i of menu.items) {
        if (i.type === 'separator') { lines.push('  '.repeat(depth) + '---'); continue; }
        lines.push('  '.repeat(depth) + (i.enabled ? i.label : '(' + i.label + ')') + (i.icon && !i.icon.isEmpty() ? ' [icon]' : ''));
        if (i.submenu) walk(i.submenu, depth + 1);
      }
    };
    walk(tc.trays.menuFor(${JSON.stringify(key)}), 0);
    return lines;
  `);

async function shot(target: Page | Locator, name: string) {
  fs.mkdirSync(shots, { recursive: true });
  await target.screenshot({ path: path.join(shots, `${name}.png`) });
}

test.beforeAll(async () => {
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-e2e-items-'));
  fs.mkdirSync(path.join(work, 'out'));
  fs.mkdirSync(path.join(work, 'icons'));
  fs.writeFileSync(path.join(work, 'apps.txt'), APPS, 'utf8');
  fs.copyFileSync(path.join(root, 'assets', 'icon.png'), path.join(work, 'icons', 'Putty.png'));
  const list = `Get-Content -Encoding UTF8 -LiteralPath '${path.join(work, 'apps.txt')}'`;
  const config = {
    version: 2,
    settings: { shell: 'powershell', theme: 'system', appMenu: 'own' },
    trays: [
      {
        id: 'citrix',
        label: 'Citrix',
        action: {
          run: "Set-Content -Encoding UTF8 -Path (Join-Path $env:OUT 'chosen.txt') -Value $env:APP",
          env: { OUT: path.join(work, 'out') },
          inputs: [{ name: 'APP', label: 'App', type: 'select', optionsCommand: list, folders: '\\' }],
        },
        menu: [
          // the favourites in the menu itself, then all the apps by folder
          { id: 'favs', label: 'Favourites', inline: true, items: { command: `${list} | Select-Object -First 2`, action: { run: "Set-Content -Encoding UTF8 -Path (Join-Path $env:OUT 'opened.txt') -Value \"$env:TC_ITEM|$env:TC_ITEM_LABEL\"", env: { OUT: path.join(work, 'out') } } } },
          { separator: true },
          {
            id: 'all',
            label: 'All apps',
            items: {
              command: `${list} | Select-Object -Skip 3`,
              folders: '\\',
              icon: 'icons/${TC_ITEM_LABEL}.png',
              action: { run: "Start-Sleep -Seconds 3; Set-Content -Encoding UTF8 -Path (Join-Path $env:OUT 'all.txt') -Value \"$env:TC_ITEM|$env:TC_ITEM_FOLDER\"", env: { OUT: path.join(work, 'out') } },
            },
          },
          { id: 'broken', label: 'Broken list', items: { command: 'exit 4', action: 'echo x' } },
        ],
      },
    ],
  };
  fs.writeFileSync(path.join(work, 'config.json'), JSON.stringify(config, null, 2));
  app = await electron.launch({
    args: [root, `--data-dir=${path.join(work, 'data')}`, `--config=${path.join(work, 'config.json')}`],
    env: { ...process.env, TRAYCOMMAND_E2E: '1', TRAYCOMMAND_AGENTS_HOME: path.join(work, 'home') },
  });
  page = await editorWindow(app);
  await page.emulateMedia({ colorScheme: 'no-override' as never });
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.waitForSelector('[data-testid="tray-list"]');
  const notNow = page.getByRole('button', { name: 'Not now' });
  if (await notNow.isVisible().catch(() => false)) await notNow.click();
  await expect.poll(() => app.windows().some((w) => w.url().includes('launcher.html'))).toBe(true);
  launcher = app.windows().find((w) => w.url().includes('launcher.html'))!;
  await launcher.waitForLoadState('domcontentloaded');
});

test.afterAll(async () => {
  await closeApp(app);
  await new Promise((r) => setTimeout(r, 1500));
  try {
    fs.rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  } catch {
    /* temp folder still locked by the exiting app: harmless */
  }
});

test('the tray menu: favourites in the menu itself, all the apps in sub menus by folder, a list that fails greyed out', async () => {
  // the lists are made at start-up (PowerShell: slow on a busy PC)
  await expect.poll(() => menuText('citrix'), { timeout: 60_000 }).toEqual([
    '5250 BancoBPM',
    'Oracle SQL Developer',
    '---',
    'All apps',
    '  PRODUZIONE',
    '    SMART WORKING TOOLS',
    '      5250 BancoBPM',
    '      Remote Desktop',
    '    Outlook',
    '  IT TOOLS',
    '    ORACLE',
    '      Oracle SQL Developer',
    '      SQL Plus',
    '    Putty [icon]',
    '    WinSCP',
    '  Città di prova',
    '  Notepad++',
    '  Calculator',
    '  Paint',
    'Broken list',
    '  (list not available (Exit code 4))',
  ]);
});

test('an entry made by the command runs with its value and text; while it runs its icon has the badge; the launcher finds it', async () => {
  await hook(`await tc.engine.click('trays[0].menu[0]#★ 5250 BancoBPM')`);
  await expect.poll(() => read('opened.txt'), { timeout: 20_000 }).toBe('★ 5250 BancoBPM|5250 BancoBPM');

  // while it runs: greyed out (a second click is refused), "…", and the orange badge on its icon
  const running = hook(`return await tc.engine.click(${JSON.stringify('trays[0].menu[2]#IT TOOLS\\Putty')})`);
  await expect.poll(async () => (await menuText('citrix')).find((l) => l.includes('Putty'))).toBe('    (Putty …) [icon]');
  const badge = await hook<boolean>(`
    const find = (menu) => { for (const i of menu.items) { if (i.label.startsWith('Putty')) return i; if (i.submenu) { const f = find(i.submenu); if (f) return f; } } };
    const icon = find(tc.trays.menuFor('citrix')).icon;
    const px = icon.toBitmap({ scaleFactor: 1 }); const i = (11 * icon.getSize(1).width + 11) * 4;
    return px[i + 2] > 220 && px[i + 1] > 110 && px[i + 1] < 170 && px[i] < 60;
  `);
  expect(badge).toBe(true);
  expect(await running).toBe(true);
  await expect.poll(async () => (await menuText('citrix')).find((l) => l.includes('Putty'))).toBe('    Putty [icon]');
  expect(read('all.txt')).toBe('IT TOOLS\\Putty|IT TOOLS');

  await hook('await tc.launcher.open()');
  await launcher.getByTestId('launcher-input').fill('oracle sql');
  const rows = launcher.getByTestId('launcher-item');
  await expect(rows.first()).toContainText('Oracle SQL Developer');
  await expect(launcher.getByTestId('launcher-list')).toContainText('Citrix › All apps › IT TOOLS › ORACLE');
  await shot(launcher, '62-launcher-items');
  await launcher.keyboard.press('Escape');
});

test('the form: a select that filters as you type; closed it looks like a select; Enter chooses, Enter again runs', async () => {
  const run = hook(`await tc.engine.click('citrix')`);
  const field = launcher.getByTestId('launcher-field-APP');
  await expect(field).toBeVisible({ timeout: 20_000 });
  await field.focus();
  // closed: the choice, no list
  await expect(field).toHaveValue('5250 BancoBPM');
  const options = launcher.getByTestId('launcher-field-APP-options');
  await expect(options).toBeHidden();
  await shot(launcher, '63-form-search-closed');
  // the down arrow opens the list, by folder
  await launcher.keyboard.press('ArrowDown');
  await expect(options).toContainText('PRODUZIONE › SMART WORKING TOOLS');
  await shot(launcher, '63-form-search');
  // Esc closes the list only (the form stays)
  await launcher.keyboard.press('Escape');
  await expect(options).toBeHidden();
  await expect(launcher.getByTestId('launcher-form')).toBeVisible();
  // typing takes the place of the choice and filters, accents ignored
  await launcher.keyboard.type('citta');
  await expect(field).toHaveValue('citta');
  await expect(launcher.getByTestId('launcher-field-APP-option')).toHaveText(['Città di prova']);
  await field.fill('');
  await launcher.keyboard.type('oracle');
  await expect(launcher.getByTestId('launcher-field-APP-option')).toHaveText(['Oracle SQL Developer', 'Oracle SQL Developer', 'SQL Plus']);
  await launcher.keyboard.press('ArrowDown');
  await launcher.keyboard.press('ArrowDown');
  await expect(launcher.locator('.lx-opt.selected')).toHaveText('SQL Plus');
  await shot(launcher, '64-form-search-filtered');
  // Enter chooses and closes the list; Enter again runs
  await launcher.keyboard.press('Enter');
  await expect(options).toBeHidden();
  await expect(field).toHaveValue('SQL Plus');
  await launcher.keyboard.press('Enter');
  await run;
  await expect.poll(() => read('chosen.txt'), { timeout: 20_000 }).toBe('IT TOOLS\\ORACLE\\SQL Plus');
});

test('a picture of the real tray menu (Windows), with its sub menus open', async () => {
  test.skip(process.platform !== 'win32', 'the screen is captured on Windows');
  fs.mkdirSync(shots, { recursive: true });
  const capture = (sub: string) => app.evaluate(async ({ BrowserWindow, desktopCapturer, screen }, sub) => {
    const tc = (globalThis as unknown as { __traycommand: { trays: { menuFor(k: string): Electron.Menu } } }).__traycommand;
    const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('index.html'))!;
    win.show();
    win.focus();
    const full = tc.trays.menuFor('citrix');
    // the whole menu, or one of its sub menus (a sub menu does not open by itself)
    const menu = sub ? full.items.find((i) => i.label === sub)!.submenu! : full;
    const b = win.getBounds();
    menu.popup({ window: win, x: 40, y: 60 });
    await new Promise((r) => setTimeout(r, 700));
    const display = screen.getDisplayMatching(b);
    const size = { width: Math.round(display.size.width * display.scaleFactor), height: Math.round(display.size.height * display.scaleFactor) };
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
    const src = sources.find((s) => s.display_id === String(display.id)) ?? sources[0]!;
    menu.closePopup(win);
    const f = display.scaleFactor;
    const crop = { x: Math.round((b.x - display.bounds.x + 20) * f), y: Math.round((b.y - display.bounds.y + 40) * f), width: Math.round(560 * f), height: Math.round(380 * f) };
    return src.thumbnail.crop(crop).toPNG().toString('base64');
  }, sub);
  fs.writeFileSync(path.join(shots, '67-tray-menu.png'), Buffer.from(await capture(''), 'base64'));
  fs.writeFileSync(path.join(shots, '67-tray-menu-all-apps.png'), Buffer.from(await capture('All apps'), 'base64'));
});

test('the editor: Entries from a command, with the preview of the list', async () => {
  test.setTimeout(240_000);
  const openAllApps = async () => {
    await page.getByTestId('tab-trays').click();
    await page.getByTestId('tray-row').nth(0).click();
    await openCard(page, 'card-menu');
    await page.getByTestId('card-menu').getByText('All apps', { exact: true }).click();
  };
  await openAllApps();
  const card = page.getByTestId('card-items');
  await expect(page.getByTestId('toggle-items').locator('input')).toBeChecked();
  await card.getByTestId('items-test').click();
  await expect(card.getByTestId('items-count')).toHaveText('11 entries', { timeout: 30_000 });
  await expect(card.getByTestId('items-preview')).toContainText('SMART WORKING TOOLS ›');
  for (const look of ['aurora', 'terminal', 'brutal', 'neon']) {
    await page.getByTestId('tab-settings').click();
    await page.getByTestId(`look-${look}`).click();
    await page.keyboard.press('Control+S');
    await expect(page.getByTestId('savebar')).toBeHidden();
    await openAllApps();
    await card.getByTestId('items-test').click();
    await expect(card.getByTestId('items-count')).toHaveText('11 entries', { timeout: 30_000 });
    // a tall window: the whole card in the picture
    await page.setViewportSize({ width: 1200, height: 2600 });
    await card.scrollIntoViewIfNeeded();
    await shot(card, `65-items-editor-${look}`);
    await page.setViewportSize({ width: 1200, height: 900 });
    // the form with the search field in the same look
    const run = hook(`await tc.engine.click('citrix')`);
    await expect(launcher.getByTestId('launcher-field-APP')).toBeVisible({ timeout: 20_000 });
    await launcher.getByTestId('launcher-field-APP').focus();
    await launcher.keyboard.type('tools');
    await shot(launcher, `66-form-search-${look}`);
    await launcher.keyboard.press('Escape'); // closes the list
    await launcher.keyboard.press('Escape'); // cancels the form
    await run;
  }
});
