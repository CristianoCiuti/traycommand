/* items: entries made by the lines a command prints; the same lines are the choices of a "select". */
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Engine, type EngineDeps } from '../../src/main/engine';
import { ConfigSchema, parseConfig, type ConfigInput } from '../../src/shared/config';
import { itemTree, itemValues, parseItems, promptOptions } from '../../src/shared/items';
import { referencedIds, planImport, noChoices, buildExport, defaultExportSelection, flatten } from '../../src/shared/transfer';
import { renameVariable, textFields, undefinedReferences } from '../../src/shared/varRefs';
import type { RunResult } from '../../src/main/runner';
import type { ExecutionLog } from '../../src/shared/api';

const res = (o: Partial<RunResult> = {}): RunResult => ({ code: 0, stdout: '', stderr: '', durationMs: 1, timedOut: false, killed: false, ...o });

describe('lines → entries', () => {
  it('value, value<TAB>text, separators, titles, folders; empty lines skipped', () => {
    const out = 'Notepad\r\n\n★ 5250\t5250 BancoBPM\n---\n# Others\nPROD\\TOOLS\\Oracle\n  \\\\  \nx\t\n';
    expect(parseItems(out)).toEqual([
      { type: 'item', value: 'Notepad', label: 'Notepad', folder: [] },
      { type: 'item', value: '★ 5250', label: '5250 BancoBPM', folder: [] },
      { type: 'separator' },
      { type: 'title', label: 'Others' },
      { type: 'item', value: 'PROD\\TOOLS\\Oracle', label: 'PROD\\TOOLS\\Oracle', folder: [] },
      { type: 'item', value: '\\\\', label: '\\\\', folder: [] },
      { type: 'item', value: 'x', label: 'x', folder: [] },
    ]);
    expect(parseItems('PROD\\TOOLS\\Oracle\nk\t\\IT\\Putty\n\\\\', '\\')).toEqual([
      { type: 'item', value: 'PROD\\TOOLS\\Oracle', label: 'Oracle', folder: ['PROD', 'TOOLS'] },
      { type: 'item', value: 'k', label: 'Putty', folder: ['IT'] },
      { type: 'item', value: '\\\\', label: '\\\\', folder: [] }, // only separators: the text itself
    ]);
  });

  it('the menu: folders in the order they appear, separators tidied', () => {
    const tree = itemTree(parseItems('---\nA\\x\nb\n---\n---\nA\\y\nA\\B\\z\n# t\n---', '\\'));
    expect(tree).toEqual([
      { type: 'folder', name: 'A', children: [
        { type: 'item', item: { type: 'item', value: 'A\\x', label: 'x', folder: ['A'] } },
        { type: 'item', item: { type: 'item', value: 'A\\y', label: 'y', folder: ['A'] } },
        { type: 'folder', name: 'B', children: [{ type: 'item', item: { type: 'item', value: 'A\\B\\z', label: 'z', folder: ['A', 'B'] } }] },
      ] },
      { type: 'item', item: { type: 'item', value: 'b', label: 'b', folder: [] } },
      { type: 'separator' },
      { type: 'title', label: 't' },
    ]);
  });

  it('choices of a select: group = the title above and the folders', () => {
    expect(promptOptions(parseItems('a\n# Favourites\nb\tB\nX\\c\n---\nd', '\\'))).toEqual([
      { value: 'a', label: 'a' },
      { value: 'b', label: 'B', group: 'Favourites' },
      { value: 'X\\c', label: 'c', group: 'Favourites › X' },
      { separator: true },
      { value: 'd', label: 'd' },
    ]);
  });

  it('values for the action', () => {
    expect(itemValues({ value: 'v', label: 'l', folder: ['A', 'B'] }, '\\')).toEqual({ TC_ITEM: 'v', TC_ITEM_LABEL: 'l', TC_ITEM_FOLDER: 'A\\B' });
    expect(itemValues({ value: 'v', label: 'l', folder: ['A', 'B'] })).toEqual({ TC_ITEM: 'v', TC_ITEM_LABEL: 'l', TC_ITEM_FOLDER: 'A/B' });
  });
});

describe('items: configuration', () => {
  const cfg = (menu: unknown[], tray: object = {}) => ({ version: 2, trays: [{ id: 't', label: 'T', menu, ...tray }] }) as never;
  const issues = (c: unknown) => {
    const r = parseConfig(c);
    return r.ok ? [] : r.issues.map((i) => `${i.path}: ${i.message}`);
  };
  it('a command and what each entry runs; refresh, refreshOnOpen, folders, icon, inline', () => {
    expect(issues(cfg([{ id: 'f', label: 'F', inline: true, items: { command: 'list', refresh: 30, refreshOnOpen: { olderThan: 10, wait: 100 }, folders: '\\', icon: 'i/${TC_ITEM_LABEL}.png', action: { run: 'open ${TC_ITEM}', after: ['g'] } } }, { id: 'g', label: 'G', action: 'g' }]))).toEqual([]);
    expect(issues(cfg([], { items: { command: 'list', action: 'x' } }))).toEqual([]);
  });
  it('wrong combinations are pointed out', () => {
    expect(issues(cfg([{ label: 'F', items: { command: 'list', action: 'x' }, menu: [{ label: 'a', action: 'a' }], action: 'y' }]))).toEqual([
      'trays[0].menu[0].items: Use either menu or items',
      'trays[0].menu[0].items: An entry with items has no action, offAction or state of its own: its entries run items.action',
    ]);
    expect(issues(cfg([{ label: 'F', inline: true }]))).toEqual(['trays[0].menu[0].inline: inline needs items']);
    expect(issues(cfg([], { inline: true, items: { command: 'c', action: 'x' } }))).toEqual(['trays[0].inline: A tray has no menu around it: inline is for menu entries']);
    expect(issues(cfg([{ label: 'F', items: { command: 'c', action: { run: 'x', before: ['ghost'] } } }]))).toEqual(['trays[0].menu[0].items.action.before[0]: Unknown id "ghost"']);
    expect(issues(cfg([{ label: 'F', items: { command: 'c', refresh: 2, action: 'x' } }]))).toHaveLength(1);
    expect(issues(cfg([{ label: 'F', items: { command: 'c', action: { run: 'x', inputs: [{ name: 'A' }, { name: 'A' }] } } }]))).toEqual(['trays[0].menu[0].items.action.inputs[1].name: Duplicate input "A"']);
    expect(issues(cfg([{ label: 'F', action: { run: 'x', inputs: [{ name: 'A', type: 'select', options: ['a', '', { value: '' }] }] } }]))).toEqual([
      'trays[0].menu[0].action.inputs[0].options[1]: Write the value of the choice',
      'trays[0].menu[0].action.inputs[0].options[2]: Write the value of the choice',
    ]);
    const admin = parseConfig(cfg([{ label: 'F', items: { command: 'c', action: { run: 'x', admin: true } } }]));
    expect(admin.ok && admin.warnings.map((w) => w.path)).toEqual(['trays[0].menu[0].items.action.admin']);
  });
  it('export follows the entries its items run; import renames them; Variables lists its texts', () => {
    const c = ConfigSchema.parse(cfg([{ id: 'f', label: 'F', items: { command: 'list ${DIR}', icon: '${DIR}/${TC_ITEM_LABEL}.png', action: { run: 'open ${TC_ITEM} ${DIR}', after: ['g'] } } }, { id: 'g', label: 'G', action: 'g' }]));
    c.variables = { DIR: 'd' };
    expect(referencedIds(c.trays[0]!.menu![0] as never)).toEqual(['g']);
    const fields = textFields(c).filter((f) => f.path.includes('items'));
    expect(fields.map((f) => [f.path, f.where])).toEqual([
      ['trays[0].menu[0].items.command', 'Generated entries › Command'],
      ['trays[0].menu[0].items.icon', 'Generated entries › Icon'],
      ['trays[0].menu[0].items.action.run', 'Generated entries › Script'],
    ]);
    expect(undefinedReferences(c)).toEqual([]); // ${TC_ITEM…} are known in items
    const renamed = renameVariable(c, 'DIR', 'FOLDER').trays[0]!.menu![0] as { items: { command: string; icon: string } };
    expect(renamed.items.command).toBe('list ${FOLDER}');
    expect(renamed.items.icon).toBe('${FOLDER}/${TC_ITEM_LABEL}.png');
    // imported next to an entry "g" already here: the reference of items.action follows the new id
    const here = ConfigSchema.parse({ version: 2, trays: [{ id: 'g', label: 'Other', action: 'h' }] });
    const plan = planImport(here, buildExport(c, defaultExportSelection(c)).pack, noChoices());
    const f = flatten(plan.config.trays).find((x) => x.node.id === 'f')!.node;
    expect(f.items!.action).toEqual({ run: 'open ${TC_ITEM} ${DIR}', after: ['g_2'] });
  });
});

describe('items: engine', () => {
  let engine: Engine;
  afterEach(() => engine?.stop());
  function setup(trays: ConfigInput['trays'], outputs: Record<string, Partial<RunResult> | (() => Promise<RunResult>)> = {}) {
    const calls: { script: string; env?: Record<string, string> }[] = [];
    const logs: ExecutionLog[] = [];
    const deps: EngineDeps = {
      run: async (script, o) => {
        calls.push({ script, env: o.env });
        const out = outputs[script];
        return typeof out === 'function' ? out() : res(out);
      },
      runAdmin: async () => res(),
      notify: vi.fn(),
      log: (l) => logs.push(l),
      env: {},
      platform: 'win32',
      recheckDelay: 1,
      startupDelay: 1,
    };
    engine = new Engine(deps);
    engine.load(ConfigSchema.parse({ version: 2, trays }), 'C:\\cfg');
    return { engine, calls, logs };
  }
  const apps = (extra: object = {}) =>
    [{ id: 'citrix', label: 'Citrix', menu: [{ id: 'favs', label: 'Favourites', items: { command: 'list', folders: '\\', icon: 'icons/${TC_ITEM_LABEL}.png', action: 'open "${TC_ITEM}"', ...extra } }] }] as ConfigInput['trays'];

  it('the list makes entries that run the action with their value, also as environment variables; folders in the path', async () => {
    const { engine, calls } = setup(apps(), { list: { stdout: '★ 5250\t5250 BancoBPM\nPROD\\Oracle\n---\n# t' } });
    const favs = engine.get('favs')!;
    await engine.refreshItems(favs);
    const g = favs.generated!;
    expect(g.entries.map((e) => [e.key, engine.label(e), engine.pathLabel(e), engine.iconFor(e)])).toEqual([
      ['trays[0].menu[0]#★ 5250', '5250 BancoBPM', 'Citrix › Favourites', path.resolve('C:\\cfg', 'icons/5250 BancoBPM.png')],
      ['trays[0].menu[0]#PROD\\Oracle', 'Oracle', 'Citrix › Favourites › PROD', path.resolve('C:\\cfg', 'icons/Oracle.png')],
    ]);
    expect(g.nodes.map((n) => n.type)).toEqual(['item', 'folder', 'separator', 'title']);
    expect(engine.all.some((e) => e.key === 'trays[0].menu[0]#★ 5250')).toBe(true); // found by the launcher too
    await engine.click('trays[0].menu[0]#★ 5250');
    expect(calls.at(-1)).toMatchObject({ script: 'open "★ 5250"', env: { TC_ITEM: '★ 5250', TC_ITEM_LABEL: '5250 BancoBPM', TC_ITEM_FOLDER: '' } });
  });

  it('a new list keeps the entry of the same value, running or not; entries gone are removed', async () => {
    let list = 'a\nb';
    let release!: () => void;
    const { engine } = setup(apps({ icon: undefined }), { list: () => Promise.resolve(res({ stdout: list })), 'open "a"': () => new Promise<RunResult>((r) => (release = () => r(res()))) });
    const favs = engine.get('favs')!;
    await engine.refreshItems(favs);
    const a = engine.get('trays[0].menu[0]#a')!;
    expect(a.entry.icon).toBeUndefined();
    const running = engine.click(a.key);
    await vi.waitFor(() => expect(a.busy).toBe(true));
    list = 'a\nc';
    await engine.refreshItems(favs);
    expect(engine.get('trays[0].menu[0]#a')).toBe(a);
    expect(a.busy).toBe(true);
    expect(engine.get('trays[0].menu[0]#b')).toBeUndefined();
    expect(engine.get('trays[0].menu[0]#c')).toBeDefined();
    release();
    await running;
    expect(a.busy).toBe(false);
  });

  it('one run at a time; a failure keeps the last list and is logged; an empty list on the first failure; a run that throws', async () => {
    let out: () => Promise<RunResult> = () => Promise.resolve(res({ stdout: 'a' }));
    const { engine, calls, logs } = setup(apps(), { list: () => out() });
    const favs = engine.get('favs')!;
    const [p1, p2] = [engine.refreshItems(favs), engine.refreshItems(favs)];
    expect(p1).toBe(p2);
    await p1;
    expect(calls.filter((c) => c.script === 'list')).toHaveLength(1);
    out = () => Promise.resolve(res({ code: 2, stderr: 'no file' }));
    await engine.refreshItems(favs);
    expect(favs.generated!.error).toBe('Exit code 2');
    expect(favs.generated!.entries).toHaveLength(1);
    expect(logs.at(-1)).toMatchObject({ label: 'Favourites: list of entries', ok: false, error: 'Exit code 2', stderr: 'no file' });
    out = () => Promise.resolve(res({ code: null, timedOut: true }));
    await engine.refreshItems(favs);
    expect(favs.generated!.error).toBe('Timed out');
    out = () => Promise.reject(new Error('spawn failed'));
    await engine.refreshItems(favs);
    expect(favs.generated!.error).toBe('spawn failed');
    out = () => Promise.resolve(res({ code: null, error: 'denied' }));
    await engine.refreshItems(favs);
    expect(favs.generated!.error).toBe('denied');
    expect(await engine.refreshItems(engine.get('citrix')!)).toBeUndefined(); // no items: nothing to run
  });

  it('a list that ends after the configuration changed is dropped', async () => {
    let release!: (r: RunResult) => void;
    const { engine } = setup(apps(), { list: () => new Promise<RunResult>((r) => (release = r)) });
    const favs = engine.get('favs')!;
    const run = engine.refreshItems(favs);
    engine.stop();
    release(res({ stdout: 'a' }));
    await run;
    expect(favs.generated!.entries).toEqual([]);
    expect(favs.generated!.at).toBeUndefined();
  });

  it('start runs every list, then every "refresh" seconds; stop ends it', async () => {
    vi.useFakeTimers();
    try {
      const { engine, calls } = setup(apps({ refresh: 5 }), { list: { stdout: 'a' } });
      engine.start();
      await vi.advanceTimersByTimeAsync(0);
      expect(calls.filter((c) => c.script === 'list')).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(5000);
      expect(calls.filter((c) => c.script === 'list')).toHaveLength(2);
      engine.stop();
      await vi.advanceTimersByTimeAsync(10000);
      expect(calls.filter((c) => c.script === 'list')).toHaveLength(2);
      // without refresh: only at start
      const once = setup(apps(), { list: { stdout: 'a' } });
      once.engine.start();
      await vi.advanceTimersByTimeAsync(60000);
      expect(once.calls.filter((c) => c.script === 'list')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('opening the menu: lists with refreshOnOpen run again (if older than olderThan); it waits at most "wait"', async () => {
    let release!: (r: RunResult) => void;
    let slow = false;
    const { engine, calls } = setup(
      [
        {
          id: 'citrix',
          label: 'Citrix',
          menu: [
            { id: 'quick', label: 'Q', items: { command: 'quick', refreshOnOpen: { wait: 100 }, action: 'q' } },
            { id: 'aged', label: 'A', items: { command: 'aged', refreshOnOpen: { olderThan: 60 }, action: 'a' } },
            { id: 'plain', label: 'P', items: { command: 'plain', action: 'p' } },
          ],
        },
        { id: 'other', label: 'O', items: { command: 'other', action: 'o' } },
      ],
      { quick: () => (slow ? new Promise<RunResult>((r) => (release = r)) : Promise.resolve(res({ stdout: 'x' }))), aged: { stdout: 'y' } },
    );
    expect(engine.itemsIn('trays[0]').map((e) => e.entry.id)).toEqual(['quick', 'aged', 'plain']);
    // never run: every list with refreshOnOpen runs; "quick" is waited for, "aged" is not
    const wait = engine.beforeMenu(engine.itemsIn('trays[0]'));
    expect(wait).toBeInstanceOf(Promise);
    await wait;
    expect(engine.get('quick')!.generated!.entries.map((e) => engine.label(e))).toEqual(['x']);
    await vi.waitFor(() => expect(engine.get('aged')!.generated!.at).toBeDefined());
    expect(calls.map((c) => c.script)).toEqual(['quick', 'aged']);
    // "aged" is now younger than 60 s: only "quick" runs; slow, the menu opens after 100 ms with the last list
    slow = true;
    const t = Date.now();
    await engine.beforeMenu(engine.itemsIn('trays[0]'));
    expect(Date.now() - t).toBeGreaterThanOrEqual(90);
    expect(calls.map((c) => c.script)).toEqual(['quick', 'aged', 'quick']);
    expect(engine.get('quick')!.generated!.entries.map((e) => engine.label(e))).toEqual(['x']);
    release(res({ stdout: 'z' }));
    await vi.waitFor(() => expect(engine.get('quick')!.generated!.entries.map((e) => engine.label(e))).toEqual(['z']));
    // nothing to wait for: the menu opens at once
    expect(engine.beforeMenu([engine.get('plain')!])).toBeUndefined();
    expect(engine.beforeMenu([engine.get('aged')!])).toBeUndefined();
  });
});
