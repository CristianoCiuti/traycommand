import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { closeApp, editorWindow } from './support/windows';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Pictures of every card of every page of the editor, with a configuration that uses every field, to look at
// the layout of all of them (not in CI: run it by hand, the pictures go to test-results/audit/<look>).

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
let app: ElectronApplication;
let page: Page;
let work: string;

const config = {
  version: 2,
  settings: { shell: 'powershell', theme: 'system', appMenu: 'own', allowAdminCommands: true },
  variables: { WS: 'C:/work', TOKEN_NAME: 'x' },
  trays: [
    {
      id: 'all',
      label: 'Everything',
      icon: 'icons/a.png',
      hotkey: 'Ctrl+Alt+F9',
      hotkeyConfirm: { text: 'Run ${WS}?', button: 'Go' },
      action: {
        run: 'echo ${TEXT} ${PASS} ${NUM} ${PICK} ${CMD} ${CHECK} ${FILE} ${DIR}',
        confirm: { text: 'Sure?', button: 'Yes' },
        notify: { text: 'Done ${TEXT}', click: 'side' },
        notifyError: { text: 'Failed' },
        cwd: '${WS}',
        timeout: 30,
        env: { A: '1' },
        terminal: true,
        before: ['side'],
        parallel: ['toggle'],
        after: ['side', { run: 'toggle:on', when: 'failed' }, { run: 'side', exitCodes: [3] }],
        inputs: [
          { name: 'TEXT', label: 'Text', default: 'a', placeholder: 'p', pattern: '[a-z]+' },
          { name: 'PASS', type: 'password', placeholder: 'secret' },
          { name: 'NUM', type: 'number', default: 3 },
          { name: 'PICK', type: 'select', options: ['dev', { value: 'prod', label: 'Production' }], default: 'dev' },
          { name: 'CMD', type: 'select', optionsCommand: 'git branch', folders: '\\', search: true },
          { name: 'CHECK', type: 'checkbox', default: true },
          { name: 'FILE', type: 'file' },
          { name: 'DIR', type: 'folder', optional: true, remember: false },
        ],
      },
      rightAction: { run: 'echo right', admin: true },
      schedules: [
        { cron: '0 9 * * 1-5' },
        { every: '15m', between: '08:00-18:00', days: 'mon-fri' },
        { startup: true, disabled: true },
        { watch: { path: 'C:/inbox', files: ['*.pdf'], events: ['add'] }, if: 'Test-Path x', alert: { title: 'New', text: 'File ${TC_FILE_NAME}', choices: [{ label: 'Run', run: 'self' }, { label: 'Other', run: 'side:on' }, { label: 'Cmd', action: 'echo x' }], timeout: '2m', default: 'Run' } },
      ],
      enabledWhen: { all: ['toggle', { any: ['!toggle', 'toggle'] }] },
      menu: [
        { id: 'toggle', label: 'Toggle', state: { check: 'exit 1', on: 'on', off: 'off', interval: 30, iconOff: 'icons/b.png', labelOff: 'Off now', recheckDelay: 100, optimistic: true, notify: { on: 'On!', off: 'Off!' } }, action: 'echo on', offAction: 'echo off' },
        { separator: true },
        { id: 'side', label: 'Side', action: 'echo side' },
        { id: 'gen', label: 'Generated', items: { command: 'echo a', refresh: 60, refreshOnOpen: { olderThan: 5, wait: 100 }, folders: '\\', icon: 'icons/${TC_ITEM_LABEL}.png', action: 'echo ${TC_ITEM}' } },
      ],
    },
  ],
};

test.setTimeout(600_000);

test('pictures of every card', async () => {
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-audit-'));
  fs.writeFileSync(path.join(work, 'config.json'), JSON.stringify(config, null, 2));
  app = await electron.launch({
    args: [root, `--data-dir=${path.join(work, 'data')}`, `--config=${path.join(work, 'config.json')}`],
    env: { ...process.env, TRAYCOMMAND_E2E: '1', TRAYCOMMAND_AGENTS_HOME: path.join(work, 'home') },
  });
  page = await editorWindow(app);
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.waitForSelector('[data-testid="tray-list"]');
  const notNow = page.getByRole('button', { name: 'Not now' });
  if (await notNow.isVisible().catch(() => false)) await notNow.click();

  for (const look of (process.env.AUDIT_LOOKS ?? 'aurora').split(',')) {
    const dir = path.join(root, 'test-results', 'audit', look);
    fs.mkdirSync(dir, { recursive: true });
    await page.getByTestId('tab-settings').click();
    await page.getByTestId(`look-${look}`).click();
    await page.keyboard.press('Control+S');
    await expect(page.getByTestId('savebar')).toBeHidden();
    // every card of a page, in a window tall enough for the biggest one
    const cards = async (prefix: string) => {
      await page.setViewportSize({ width: 1200, height: 4000 });
      if (await page.locator('.entry-head').isVisible().catch(() => false)) await page.locator('.entry-head').screenshot({ path: path.join(dir, `${prefix}-head.png`) });
      const list = page.locator('.card');
      const n = await list.count();
      for (let i = 0; i < n; i++) {
        const c = list.nth(i);
        if (!(await c.isVisible())) continue;
        await c.scrollIntoViewIfNeeded();
        await c.screenshot({ path: path.join(dir, `${prefix}-${String(i).padStart(2, '0')}.png`) });
      }
      await page.setViewportSize({ width: 1200, height: 900 });
    };
    // every card open (an entry opens with its first card in use only)
    const openAll = async () => {
      // in the page: a list of locators would go stale as each card opens
      await page.evaluate(() => document.querySelectorAll<HTMLElement>('section.card[data-open="false"] .card-chev').forEach((b) => b.click()));
      await page.waitForTimeout(200);
    };
    const openOptions = async () => {
      await openAll();
      await page.evaluate(() => document.querySelectorAll<HTMLElement>('button[aria-expanded="false"]').forEach((b) => { if (/^Options/.test(b.textContent ?? '')) b.click(); }));
      await page.waitForTimeout(200);
    };

    await page.getByTestId('tab-trays').click();
    await page.getByTestId('tray-row').nth(0).click();
    await openOptions();
    await cards('tray');
    for (const name of ['Toggle', 'Generated']) {
      await page.getByTestId('tab-trays').click();
      await page.getByTestId('tray-row').nth(0).click();
      await openAll();
      await page.getByTestId('card-menu').getByText(name, { exact: true }).click();
      await openOptions();
      await cards(`entry-${name.toLowerCase()}`);
    }
    for (const tab of ['settings', 'variables', 'activity', 'json']) {
      await page.getByTestId(`tab-${tab}`).click();
      await page.waitForTimeout(300);
      await page.setViewportSize({ width: 1200, height: 3000 });
      await page.screenshot({ path: path.join(dir, `page-${tab}.png`), fullPage: true });
      await page.setViewportSize({ width: 1200, height: 900 });
    }
    // the empty states: a new tray
    await page.getByTestId('tab-trays').click();
  }
  await closeApp(app);
});
