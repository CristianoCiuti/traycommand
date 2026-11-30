import { computed, effect, signal } from '@preact/signals';
import type { AppInfo, EntryStatus, ExecutionLog, HotkeyStatus, OpenImportResult, SecretChange, SecretsInfo, SkillsInfo, UpdateInfo } from '../shared/api';
import { type Config, type MenuEntry, type MenuNode, type Tray, isSeparator, parseConfig, type ConfigIssue, type Style, STYLES } from '../shared/config';

export const api = window.traycommand;

export const info = signal<AppInfo | undefined>(undefined);
export const saved = signal<Config | undefined>(undefined);
export const draft = signal<Config | undefined>(undefined);
export const loadIssues = signal<ConfigIssue[]>([]);
export const rawText = signal('');
export const status = signal<Map<string, EntryStatus>>(new Map());
export const logs = signal<ExecutionLog[]>([]);
export const update = signal<UpdateInfo | undefined>(undefined);
export const skills = signal<SkillsInfo | undefined>(undefined);
/** The skill banner was closed with "Not now" (until the next start). */
export const skillsSnoozed = signal(false);
export const route = signal<string>(location.hash.replace(/^#/, '') || '/');
/** Path of the selected entry: [trayIndex, menuIndex, ...] */
export const selection = signal<number[]>([]);
/** Registration result of every global shortcut (only what is saved is registered). */
export const hotkeyStatus = signal<HotkeyStatus[]>([]);
export const schedulesPaused = signal(false);
/** The export or import window, when open. */
export const transfer = signal<{ mode: 'export' } | { mode: 'import'; opened: Extract<OpenImportResult, { ok: true }> } | undefined>(undefined);
export const toast = signal<{ text: string; kind: 'ok' | 'error' } | undefined>(undefined);
/** Which secrets have a value on this PC (as saved). */
export const secretsInfo = signal<SecretsInfo>({ available: true, set: [] });
/** Changes to the values of the secrets, saved together with the configuration. */
export const secretOps = signal<SecretChange[]>([]);

/** JSON with sorted keys, so that key order does not count as a change. */
export function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_k, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))) : v,
  );
}

/** Look in use when the window was opened (given by the main process in the address), shown from the very first frame. */
const requested = new URLSearchParams(location.search).get('style');
export const bootStyle: Style = (STYLES as readonly string[]).includes(requested ?? '') ? (requested as Style) : 'aurora';

/** Look shown by the editor: the one being chosen in the settings (not saved yet) or the saved one. */
export const activeStyle = computed<Style>(() => draft.value?.settings.style ?? info.value?.style ?? bootStyle);

export const dirty = computed(() => stableStringify(saved.value) !== stableStringify(draft.value) || secretOps.value.length > 0);
export const validation = computed(() => (draft.value ? parseConfig(draft.value) : undefined));

/** "trays[1].menu[0]" → [1, 0] */
export function pathOfKey(key: string): number[] | undefined {
  const m = /^trays\[(\d+)\]((?:\.menu\[\d+\])*)$/.exec(key);
  if (!m) return undefined;
  return [Number(m[1]), ...[...m[2]!.matchAll(/\[(\d+)\]/g)].map((x) => Number(x[1]))];
}

/** "/entry/<key>" selects that entry in the tray editor (used by the launcher's Ctrl+E). */
function resolveRoute(to: string): string {
  if (!to.startsWith('/entry/')) return to;
  const p = pathOfKey(decodeURIComponent(to.slice('/entry/'.length)));
  if (p) selection.value = p;
  return '/';
}

export function navigate(to: string) {
  const target = resolveRoute(to);
  location.hash = target;
  route.value = target;
}
window.addEventListener('hashchange', () => {
  const raw = location.hash.replace(/^#/, '') || '/';
  const target = resolveRoute(raw);
  if (target !== raw) location.hash = target;
  route.value = target;
});

/**
 * Every entry opened is a step of the window history, like the tabs: the back and forward buttons of the mouse
 * and Alt+Left / Alt+Right go through trays, menus and sub menus too. Each step keeps where the editor was scrolled.
 */
type Step = { sel?: number[]; scroll?: number };
let restoring = false;
/** Where to scroll the entry editor once it is drawn (going back to an entry seen before). */
export const pendingScroll = signal<number | undefined>(undefined);
const editorScroll = () => document.querySelector<HTMLElement>('.editor-scroll');
effect(() => {
  const sel = selection.value;
  if (restoring || !sel.length) return;
  const step = history.state as Step | null;
  if (step?.sel?.join('.') === sel.join('.')) return;
  if (!step?.sel) {
    history.replaceState({ ...step, sel, scroll: 0 }, '');
    return;
  }
  history.replaceState({ ...step, scroll: editorScroll()?.scrollTop ?? 0 }, '');
  history.pushState({ sel, scroll: 0 }, '');
});
window.addEventListener('popstate', (e) => {
  const step = e.state as Step | null;
  if (!step?.sel) return;
  // an entry deleted since: the menu that held it
  let sel = step.sel;
  while (sel.length && !entryAt(draft.peek(), sel)) sel = sel.slice(0, -1);
  if (!sel.length) return;
  restoring = true;
  pendingScroll.value = sel.length === step.sel.length ? step.scroll : 0;
  selection.value = sel;
  restoring = false;
  if (sel !== step.sel) history.replaceState({ sel, scroll: 0 }, '');
});
window.addEventListener('keydown', (e) => {
  if (!e.altKey || e.ctrlKey || e.shiftKey || e.metaKey) return;
  if (e.key === 'ArrowLeft') history.back();
  else if (e.key === 'ArrowRight') history.forward();
  else return;
  e.preventDefault();
});

let toastTimer: number | undefined;
export function showToast(text: string, kind: 'ok' | 'error' = 'ok') {
  toast.value = { text, kind };
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toast.value = undefined), 3500);
}

export async function reload() {
  const loaded = await api.loadConfig();
  rawText.value = loaded.raw;
  if (loaded.ok) {
    // keep local edits only if the user has unsaved changes
    const keepDraft = draft.peek() !== undefined && dirty.peek();
    saved.value = loaded.config;
    if (!keepDraft) draft.value = structuredClone(loaded.config);
    loadIssues.value = [];
  } else {
    loadIssues.value = loaded.issues;
  }
}

export async function init() {
  api.onStatus((list) => (status.value = new Map(list.map((s) => [s.key, s]))));
  api.onLog((log) => (logs.value = [log, ...logs.value].slice(0, 300)));
  api.onConfigChanged(() => void reload());
  api.onUpdate((u) => (update.value = u));
  api.onNavigate((to) => navigate(to));
  api.onSkills((s) => (skills.value = s));
  api.onHotkeys((h) => (hotkeyStatus.value = h));
  // asked all at once, each shown as soon as it arrives (the configuration does not wait for the others)
  await Promise.all([
    api.info().then((v) => (info.value = v)),
    reload().then(() => (draft.value = saved.value ? structuredClone(saved.value) : undefined)),
    api.status().then((list) => (status.value = new Map(list.map((s) => [s.key, s])))),
    api.logs().then((list) => (logs.value = list)),
    api.skills().then((v) => (skills.value = v)),
    api.hotkeys().then((v) => (hotkeyStatus.value = v)),
    api.schedulesPaused().then((v) => (schedulesPaused.value = v)),
    api.secrets().then((v) => (secretsInfo.value = v)),
  ]);
  if (route.value.startsWith('/entry/')) navigate(route.value);
  if (draft.value?.trays.length && selection.value.length === 0) selection.value = [0];
}

export async function save(): Promise<boolean> {
  const config = draft.value;
  if (!config) return false;
  const ops = secretOps.peek();
  const result = await api.saveConfig(config, ops);
  if (!result.ok) {
    showToast(`Not saved: ${result.issues?.[0]?.path} ${result.issues?.[0]?.message}`, 'error');
    return false;
  }
  if (ops.length) secretsInfo.value = await api.secrets();
  secretOps.value = [];
  saved.value = structuredClone(config);
  showToast('Saved');
  return true;
}

export function discard() {
  draft.value = saved.value ? structuredClone(saved.value) : undefined;
  secretOps.value = [];
}

/* ---------- secrets ---------- */

export interface SecretState {
  /** It has a value (saved, or typed and not saved yet). */
  set: boolean;
  /** The value typed and not saved yet. */
  pending?: string;
  /** Its saved name, when its saved value is still the one it has. */
  origin?: string;
}

/** The secrets as they will be after Save: the saved values with the changes not saved yet. */
export function secretStates(info: SecretsInfo = secretsInfo.value, ops: SecretChange[] = secretOps.value): Map<string, SecretState> {
  const states = new Map<string, SecretState>(info.set.map((name) => [name, { set: true, origin: name }]));
  for (const op of ops) {
    if (op.op === 'set') states.set(op.name, { set: true, pending: op.value });
    else if (op.op === 'delete') states.delete(op.name);
    else {
      const from = states.get(op.from);
      states.delete(op.from);
      if (from) states.set(op.to, from);
    }
  }
  return states;
}

export function changeSecrets(...ops: SecretChange[]) {
  secretOps.value = [...secretOps.value, ...ops];
}

/** The value of a secret, typed or saved. */
export async function secretValue(name: string): Promise<string | undefined> {
  const s = secretStates().get(name);
  if (!s) return undefined;
  return s.pending ?? (s.origin ? api.revealSecret(s.origin) : undefined);
}

/* ---------- tree helpers ---------- */

export type AnyEntry = Tray | MenuEntry;

export function entryAt(config: Config | undefined, path: number[]): AnyEntry | undefined {
  if (!config || !path.length) return undefined;
  let node: AnyEntry | undefined = config.trays[path[0]!];
  for (const i of path.slice(1)) {
    const child: MenuNode | undefined = node?.menu?.[i];
    if (!child || isSeparator(child)) return undefined;
    node = child;
  }
  return node;
}

export function statusKey(path: number[]): string {
  return `trays[${path[0]}]${path
    .slice(1)
    .map((i) => `.menu[${i}]`)
    .join('')}`;
}

/** Immutable update of the draft. */
export function mutate(fn: (config: Config) => void) {
  if (!draft.value) return;
  const copy = structuredClone(draft.value);
  fn(copy);
  draft.value = copy;
}

export function updateEntry(path: number[], patch: (entry: AnyEntry) => void) {
  mutate((config) => {
    const entry = entryAt(config, path);
    if (entry) patch(entry);
  });
}

export function siblingsOf(config: Config, path: number[]): (MenuNode | Tray)[] | undefined {
  if (path.length === 1) return config.trays;
  const parent = entryAt(config, path.slice(0, -1));
  return parent?.menu;
}

export function allIds(config: Config | undefined): { id: string; label: string; toggle: boolean }[] {
  const out: { id: string; label: string; toggle: boolean }[] = [];
  const visit = (node: MenuNode | Tray) => {
    if (isSeparator(node as MenuNode)) return;
    const e = node as MenuEntry;
    if (e.id) out.push({ id: e.id, label: e.label, toggle: !!e.state });
    e.menu?.forEach(visit);
  };
  config?.trays.forEach(visit);
  return out;
}

export function uniqueId(config: Config, base: string): string {
  const slug = base.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'item';
  const ids = new Set(allIds(config).map((x) => x.id));
  if (!ids.has(slug)) return slug;
  let n = 2;
  while (ids.has(`${slug}_${n}`)) n++;
  return `${slug}_${n}`;
}

export function issuesFor(path: number[]): ConfigIssue[] {
  const v = validation.value;
  if (!v || v.ok) return [];
  const prefix = statusKey(path);
  return v.issues.filter((i) => i.path === prefix || i.path.startsWith(`${prefix}.`) && !i.path.slice(prefix.length).includes('.menu['));
}
