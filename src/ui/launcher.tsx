import { render } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { BellRing, ChevronRight, CircleAlert, CornerDownLeft, EyeOff, FolderOpen, Loader2, RectangleEllipsis, Search, Terminal, X } from 'lucide-preact';
import { signal } from '@preact/signals';
import type { Style } from '../shared/config';
import { applyStyle } from './themes/apply';
import { LAUNCHER_CSS } from './themes/launcher';
import type { LauncherItem, LauncherShow, PromptField, PromptOption, PromptRequest } from '../shared/api';
import { fuzzyMatch } from '../shared/fuzzy';
import { alertKey, ALERT_ARM_MS, formatCountdown } from '../shared/scheduleForm';
import { Keys } from './components/keys';

const api = window.traycommand.launcher;
const MAX_RESULTS = 60;
const RECENT = 5;

type Row = { item: LauncherItem; highlight: number[]; section?: string };

/** Key of the menu an entry belongs to ("trays[0].menu[2]" → "trays[0]"). */
const parentKey = (key: string) => key.replace(/\.menu\[\d+\]$/, '') === key ? undefined : key.replace(/\.menu\[\d+\]$/, '');

function Highlight(props: { text: string; marks: number[] }) {
  if (!props.marks.length) return <>{props.text}</>;
  const set = new Set(props.marks);
  const out: preact.JSX.Element[] = [];
  let buf = '';
  let marked = false;
  const flush = () => {
    if (buf) out.push(marked ? <mark>{buf}</mark> : <>{buf}</>);
    buf = '';
  };
  [...props.text].forEach((ch, i) => {
    const m = set.has(i);
    if (m !== marked) {
      flush();
      marked = m;
    }
    buf += ch;
  });
  flush();
  return <>{out}</>;
}

function ItemIcon(props: { item: LauncherItem }) {
  const it = props.item;
  return <span class={`lx-icon${it.toggle && it.on === false ? ' off' : ''}`}>{it.icon ? <img src={it.icon} alt="" /> : <Terminal size={16} />}</span>;
}

function actionLabel(item: LauncherItem) {
  if (!item.kind) return item.group ? 'Open' : '';
  if (item.toggle) return item.kind === 'off' ? 'Turn off' : 'Turn on';
  return item.hasInputs ? 'Run…' : 'Run';
}

/* ---------------- list ---------------- */

function List(props: {
  data: LauncherShow;
  scope?: string;
  setScope: (key: string | undefined) => void;
  query: string;
  setQuery: (q: string) => void;
  hidden: boolean;
}) {
  const { data, scope, query } = props;
  const [selected, setSelected] = useState(0);
  const [message, setMessage] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  /**
   * Hover selects only when the pointer really moves. Rows that slide under a still pointer
   * (the launcher opening, the arrow keys scrolling the list) fire mouse events at the same
   * screen point: those never change the selection.
   */
  const mouseAt = useRef<string>();
  /** The arrow keys are in use: no hover look on the row under the pointer until it moves again. */
  const [keys, setKeys] = useState(true);
  const platform = data.platform;

  const scopeItem = scope ? data.items.find((i) => i.key === scope) : undefined;
  const scopeLabel = scopeItem?.label ?? (scope === data.scope ? data.scopeLabel : undefined);
  const scopePath = scopeItem ? (scopeItem.path ? `${scopeItem.path} › ${scopeItem.label}` : scopeItem.label) : undefined;
  /** Path of an item below the current menu ("Docker › Compose" → "Compose" inside "Docker"). */
  const relPath = (item: LauncherItem) => (scopePath && item.path.startsWith(scopePath) ? item.path.slice(scopePath.length).replace(/^ › /, '') : item.path);

  const rows: Row[] = useMemo(() => {
    const inScope = scope ? data.items.filter((i) => i.key.startsWith(`${scope}.`)) : data.items;
    const q = query.trim();
    if (!q) {
      if (scope) return inScope.filter((i) => parentKey(i.key) === scope).map((item) => ({ item, highlight: [] }));
      const recent = [...inScope].filter((i) => i.recent !== undefined && i.kind).sort((a, b) => b.recent! - a.recent!).slice(0, RECENT);
      const rest = inScope.map((item) => ({ item, highlight: [] as number[], section: undefined as string | undefined }));
      if (!recent.length) return rest;
      if (rest[0]) rest[0].section = 'All commands';
      return [...recent.map((item, i) => ({ item, highlight: [], section: i === 0 ? 'Recent' : undefined })), ...rest];
    }
    const scored: (Row & { score: number })[] = [];
    for (const item of inScope) {
      const m = fuzzyMatch(q, item.label, relPath(item));
      if (m) scored.push({ item, highlight: m.label, score: m.score + (item.recent ?? 0) * 0.3 + (item.kind ? 1 : 0) });
    }
    return scored.sort((a, b) => b.score - a.score).slice(0, MAX_RESULTS);
  }, [data, scope, query]);

  useEffect(() => setSelected(0), [query, scope, data]);
  useEffect(() => {
    mouseAt.current = undefined;
    setKeys(true);
  }, [data]);
  useEffect(() => {
    if (!props.hidden) input.current?.focus();
  }, [data, scope, props.hidden]);
  // before the frame is drawn: otherwise one frame shows the selection on a row still out of
  // view (no row selected on screen), then the scrolled list, a flash at every page change
  useLayoutEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${selected}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [selected, rows]);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(undefined), 3500);
    return () => clearTimeout(t);
  }, [message]);

  const current = rows[selected]?.item;

  const run = async (item: LauncherItem | undefined, alternate = false) => {
    if (!item) return;
    if (!alternate && !item.kind) {
      if (item.group) enter(item);
      return;
    }
    const r = await api.run(item.key, alternate);
    if (!r.ok) setMessage(r.message ?? 'Cannot run it');
  };

  const enter = (item: LauncherItem | undefined) => {
    if (!item?.group) return false;
    props.setScope(item.key);
    props.setQuery('');
    return true;
  };

  const leave = () => {
    if (!scope) return false;
    const up = parentKey(scope);
    props.setScope(up && data.items.some((i) => i.key === up) ? up : undefined);
    return true;
  };

  const onKey = (e: KeyboardEvent) => {
    const move = (to: number) => {
      e.preventDefault();
      if (!rows.length) return;
      setKeys(true);
      setSelected((to + rows.length) % rows.length);
    };
    switch (e.key) {
      case 'ArrowDown':
        return move(selected + 1);
      case 'ArrowUp':
        return move(selected - 1);
      case 'PageDown':
        return move(Math.min(rows.length - 1, selected + 7));
      case 'PageUp':
        return move(Math.max(0, selected - 7));
      case 'Enter':
        e.preventDefault();
        return void run(current, e.shiftKey);
      case 'Tab':
        e.preventDefault();
        if (e.shiftKey) leave();
        else enter(current);
        return;
      case 'ArrowRight': {
        const el = e.currentTarget as HTMLInputElement;
        if (el.selectionStart === el.value.length && current?.group) {
          e.preventDefault();
          enter(current);
        }
        return;
      }
      case 'ArrowLeft': {
        const el = e.currentTarget as HTMLInputElement;
        if (el.selectionStart === 0 && el.selectionEnd === 0 && scope) {
          e.preventDefault();
          leave();
        }
        return;
      }
      case 'Backspace':
        if (!query && scope) {
          e.preventDefault();
          leave();
        }
        return;
      case 'Escape':
        e.preventDefault();
        if (query) props.setQuery('');
        else if (scope && scope !== data.scope) leave();
        else api.close();
        return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e' && current) {
      e.preventDefault();
      api.edit(current.key);
    }
  };

  return (
    <div class="lx" data-testid="launcher-list" style={props.hidden ? { display: 'none' } : undefined}>
      <div class="lx-search">
        {/* Phosphor shows a shell prompt with a block caret; the other looks a search icon */}
        {lookStyle.value === 'terminal' ? (
          <span class="lx-ps1" aria-hidden="true">
            tc<span class="lx-ps1-sep">:~$</span>
          </span>
        ) : (
          <Search size={18} class="lx-search-icon" />
        )}
        {scopeLabel && (
          <span class="lx-scope" title="Backspace to search everywhere">
            {scopeLabel}
            <button tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => props.setScope(undefined)} aria-label="Search everywhere">
              <X size={12} />
            </button>
          </span>
        )}
        <span class="lx-line">
          <input
            ref={input}
            value={query}
            placeholder={scopeLabel ? `Search in ${scopeLabel}` : 'Search commands'}
            spellcheck={false}
            autoComplete="off"
            onInput={(e) => props.setQuery((e.currentTarget as HTMLInputElement).value)}
            onKeyDown={onKey}
            data-testid="launcher-input"
            aria-activedescendant={current ? `lx-${selected}` : undefined}
            aria-controls="lx-list"
          />
          {lookStyle.value === 'terminal' && (
            <span class="lx-mirror" aria-hidden="true">
              {query}
              <i class="lx-caret" />
            </span>
          )}
        </span>
        {data.hotkey && <Keys hotkey={data.hotkey} platform={platform} small />}
      </div>
      <div
        class={`lx-list${keys ? ' lx-arrows' : ''}`}
        id="lx-list"
        role="listbox"
        ref={listRef}
        onMouseMove={(e) => {
          const at = `${e.screenX},${e.screenY}`;
          const moved = mouseAt.current !== undefined && mouseAt.current !== at;
          mouseAt.current = at;
          if (!moved) return;
          setKeys(false);
          const row = (e.target as Element).closest<HTMLElement>('[data-index]');
          if (row) setSelected(Number(row.dataset.index));
        }}
      >
        {rows.map((row, i) => {
          const it = row.item;
          return (
            <>
              {row.section && <div class="lx-section">{row.section}</div>}
              <div
                id={`lx-${i}`}
                role="option"
                aria-selected={i === selected}
                data-index={i}
                data-testid="launcher-item"
                class={`lx-row${i === selected ? ' selected' : ''}${it.enabled || it.group ? '' : ' unavailable'}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => void run(it, e.shiftKey)}
              >
                <ItemIcon item={it} />
                <span class="lx-text">
                  <span class="lx-label">
                    <Highlight text={it.label} marks={row.highlight} />
                  </span>
                  {relPath(it) && <span class="lx-path">{relPath(it)}</span>}
                </span>
                <span class="lx-meta">
                  {it.hidden && (
                    <span class="lx-tag" title="Hidden from the tray">
                      <EyeOff size={12} />
                    </span>
                  )}
                  {it.busy && <Loader2 size={14} class="spin" />}
                  {it.toggle && it.on !== undefined && <span class={`lx-state ${it.on ? 'on' : 'off'}`}>{it.on ? 'ON' : 'OFF'}</span>}
                  {it.hasInputs && (
                    <span class="lx-tag" title="Asks for values">
                      <RectangleEllipsis size={14} />
                    </span>
                  )}
                  {it.hotkey && <Keys hotkey={it.hotkey} platform={platform} small />}
                  {i === selected ? (
                    <span class="lx-go">
                      {actionLabel(it)} {it.kind ? <CornerDownLeft size={13} /> : it.group ? <ChevronRight size={14} /> : null}
                    </span>
                  ) : (
                    it.group && <ChevronRight size={14} class="lx-chev" />
                  )}
                </span>
              </div>
            </>
          );
        })}
        {!rows.length && (
          <div class="lx-empty">
            {query ? (
              <>
                No command matches “{query}”{scope && <div class="lx-hint">Press Backspace twice to search everywhere</div>}
              </>
            ) : (
              'No commands yet: add some in TrayCommand'
            )}
          </div>
        )}
      </div>
      {message && (
        <div class="lx-message" role="alert">
          <CircleAlert size={14} /> {message}
        </div>
      )}
      <div class="lx-foot">
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> move
        </span>
        <span>
          <kbd>↵</kbd> run
        </span>
        {current?.alternate && (
          <span>
            <kbd>⇧</kbd>
            <kbd>↵</kbd> right click
          </span>
        )}
        {current?.group && (
          <span>
            <kbd>Tab</kbd> open menu
          </span>
        )}
        {scope && (
          <span>
            <kbd>⌫</kbd> back
          </span>
        )}
        <span class="lx-spacer" />
        <span>
          <kbd>{platform === 'darwin' ? '⌘' : 'Ctrl'}</kbd>
          <kbd>E</kbd> edit
        </span>
        <span>
          <kbd>Esc</kbd> close
        </span>
      </div>
    </div>
  );
}

/* ---------------- form ---------------- */

function validate(field: PromptField, value: string): string | undefined {
  if (field.type === 'checkbox') return undefined;
  if (value === '') return field.optional ? undefined : 'Required';
  if (field.type === 'number' && !Number.isFinite(Number(value))) return 'Enter a number';
  if (field.pattern) {
    try {
      if (!new RegExp(`^(?:${field.pattern})$`).test(value)) return 'Not in the expected format';
    } catch {
      /* invalid pattern: already reported by the validator */
    }
  }
  return undefined;
}

type Choice = Extract<PromptOption, { value: string }>;
const isChoice = (o: PromptOption): o is Choice => 'value' in o;
/** Lower case, without accents: "Città" is found by "citta". */
const fold = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** Every word typed is in the text of the choice or of its group. */
const matches = (o: Choice, words: string[]) => {
  const hay = fold(`${o.group ?? ''} ${o.label}`);
  return words.every((w) => hay.includes(w));
};

function SelectField(props: { field: PromptField; value: string; onChange: (v: string) => void; promptId: number; refocus: () => void; testId: string }) {
  const { field } = props;
  const [options, setOptions] = useState<PromptOption[]>(field.options ?? []);
  const [loading, setLoading] = useState(!!field.dynamic);
  const [error, setError] = useState<string>();
  const firstChoice = (list: PromptOption[]) => list.find(isChoice);
  const load = () => {
    setLoading(true);
    setError(undefined);
    void api.options(props.promptId, field.name).then((r) => {
      setLoading(false);
      if (r.error) setError(r.error);
      const list = r.options ?? [];
      setOptions(list);
      const first = firstChoice(list);
      if (first && !list.some((o) => isChoice(o) && o.value === props.value)) props.onChange(first.value);
    });
  };
  useEffect(() => {
    if (field.dynamic) load();
    else {
      const first = firstChoice(options);
      if (first && !options.some((o) => isChoice(o) && o.value === props.value)) props.onChange(first.value);
    }
  }, [props.promptId, field.name]);
  if (loading)
    return (
      <div class="lx-input lx-loading">
        <Loader2 size={14} class="spin" /> Loading choices…
      </div>
    );
  const search = field.search ?? options.filter(isChoice).length > 10;
  return (
    <>
      {search ? (
        <SearchSelect options={options} value={props.value} onChange={props.onChange} name={field.name} testId={props.testId} />
      ) : (
        <select class="lx-input" value={props.value} onChange={(e) => props.onChange((e.currentTarget as HTMLSelectElement).value)} data-testid={props.testId} data-field={field.name}>
          {groupsOf(options).map((g) =>
            g.group ? (
              <optgroup label={g.group}>
                {g.choices.map((o) => (
                  <option value={o.value}>{o.label}</option>
                ))}
              </optgroup>
            ) : (
              g.choices.map((o) => <option value={o.value}>{o.label}</option>)
            ),
          )}
        </select>
      )}
      {error && (
        <div class="lx-field-error">
          {error}{' '}
          <button class="lx-link" onClick={load}>
            Retry
          </button>
        </div>
      )}
    </>
  );
}

/** Choices one after the other with the same group, as one block (a separator starts a new one). */
function groupsOf(options: PromptOption[]): { group?: string; choices: Choice[] }[] {
  const out: { group?: string; choices: Choice[]; open: boolean }[] = [];
  for (const o of options) {
    const last = out.at(-1);
    if (!isChoice(o)) {
      if (last) last.open = false;
      continue;
    }
    if (last?.open && last.group === o.group) last.choices.push(o);
    else out.push({ group: o.group, choices: [o], open: true });
  }
  return out;
}

/**
 * A "select" that filters as you type: closed it looks like the other selects (the choice and an arrow);
 * a click or the down arrow opens the list, typing replaces the text and filters it, the arrows move,
 * Enter takes the highlighted choice and closes it (a second Enter runs), Esc closes it without a choice.
 */
function SearchSelect(props: { options: PromptOption[]; value: string; onChange: (v: string) => void; name: string; testId: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string>();
  const [highlight, setHighlight] = useState(props.value);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const words = query ? fold(query).split(/\s+/).filter(Boolean) : [];
  const shown = words.length ? props.options.filter((o): o is Choice => isChoice(o) && matches(o, words)) : props.options;
  const choices = shown.filter(isChoice);
  const selected = props.options.find((o): o is Choice => isChoice(o) && o.value === props.value);
  useLayoutEffect(() => {
    if (open) listRef.current?.querySelector('.lx-opt.selected')?.scrollIntoView({ block: 'nearest' });
  }, [open, highlight, query]);
  const openList = () => {
    setHighlight(props.value);
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    setQuery(undefined);
  };
  const choose = (value: string) => {
    props.onChange(value);
    close();
  };
  const onInput = (q: string) => {
    setQuery(q);
    setOpen(true);
    const w = fold(q).split(/\s+/).filter(Boolean);
    setHighlight(props.options.find((o): o is Choice => isChoice(o) && matches(o, w))?.value ?? '');
  };
  const onKey = (e: KeyboardEvent) => {
    // the first letter typed (or Backspace) takes the place of the choice shown: a new search, not added to it
    if (query === undefined && ((e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) || e.key === 'Backspace')) inputRef.current?.select();
    if (e.key === 'Enter' || e.key === 'Escape') {
      if (!open) return; // closed: Enter runs, Esc cancels, as in the other fields
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Enter' && choices.some((o) => o.value === highlight)) choose(highlight);
      else close();
      return;
    }
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : e.key === 'PageDown' ? 7 : e.key === 'PageUp' ? -7 : 0;
    if (!step) return;
    e.preventDefault();
    if (!open) return openList();
    if (!choices.length) return;
    const at = choices.findIndex((o) => o.value === highlight);
    setHighlight(choices[Math.max(0, Math.min(choices.length - 1, (at < 0 ? -1 : at) + step))]!.value);
  };
  let lastGroup: string | undefined;
  return (
    <div class={`lx-combo${open ? ' open' : ''}`}>
      <input
        ref={inputRef}
        class="lx-input lx-combo-input"
        value={query ?? selected?.label ?? ''}
        placeholder={open ? (selected?.label ?? 'Type to search…') : 'Choose…'}
        spellcheck={false}
        autoComplete="off"
        onInput={(e) => onInput((e.currentTarget as HTMLInputElement).value)}
        onKeyDown={onKey}
        onMouseDown={() => (open ? close() : openList())}
        onBlur={close}
        data-field={props.name}
        data-testid={props.testId}
        role="combobox"
        aria-expanded={open}
      />
      {open && (
        <div class="lx-options" role="listbox" ref={listRef} data-testid={`${props.testId}-options`}>
          {shown.map((o) => {
            if (!isChoice(o)) {
              lastGroup = undefined;
              return <div class="lx-opt-sep" />;
            }
            const head = o.group && o.group !== lastGroup ? <div class="lx-opt-group">{o.group}</div> : null;
            lastGroup = o.group;
            return (
              <>
                {head}
                <div
                  class={`lx-opt${o.value === highlight ? ' selected' : ''}${o.group ? ' grouped' : ''}`}
                  role="option"
                  aria-selected={o.value === highlight}
                  onMouseDown={(e) => {
                    e.preventDefault(); // the field keeps the focus
                    choose(o.value);
                  }}
                  data-testid={`${props.testId}-option`}
                >
                  {o.label}
                </div>
              </>
            );
          })}
          {!choices.length && <div class="lx-opt-empty">Nothing found</div>}
        </div>
      )}
    </div>
  );
}

function Form(props: { request: PromptRequest & { fromList: boolean }; platform: string }) {
  const r = props.request;
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(r.fields.map((f) => [f.name, f.value])));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  const focusFirst = () => {
    const el = root.current?.querySelector<HTMLElement>('[data-field]');
    el?.focus();
    if (el instanceof HTMLInputElement) el.select();
  };
  useLayoutEffect(() => {
    focusFirst();
  }, [r.id]);

  const set = (name: string, value: string) => {
    setValues((v) => ({ ...v, [name]: value }));
    if (submitted) setErrors((e) => {
      const field = r.fields.find((f) => f.name === name)!;
      const next = { ...e };
      const problem = validate(field, value);
      if (problem) next[name] = problem;
      else delete next[name];
      return next;
    });
  };

  const submit = () => {
    setSubmitted(true);
    const problems: Record<string, string> = {};
    for (const f of r.fields) {
      const p = validate(f, values[f.name] ?? '');
      if (p) problems[f.name] = p;
    }
    setErrors(problems);
    const first = r.fields.find((f) => problems[f.name]);
    if (first) {
      root.current?.querySelector<HTMLElement>(`[data-field="${first.name}"]`)?.focus();
      return;
    }
    api.submit(r.id, values);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      api.cancel(r.id, r.fromList);
    } else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement) && !(e.target instanceof HTMLSelectElement && e.altKey)) {
      e.preventDefault();
      submit();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
      const el = e.target as HTMLElement;
      const field = r.fields.find((f) => f.name === el.dataset.field);
      if (field && (field.type === 'file' || field.type === 'folder')) {
        e.preventDefault();
        void browse(field);
      }
    }
  };

  const browse = async (field: PromptField) => {
    const picked = await api.pick(field.type as 'file' | 'folder', values[field.name] ?? '');
    if (picked !== undefined) set(field.name, picked);
    root.current?.querySelector<HTMLElement>(`[data-field="${field.name}"]`)?.focus();
  };

  return (
    <div class="lx lx-form" ref={root} onKeyDown={onKey} data-testid="launcher-form">
      <div class="lx-head">
        <span class="lx-icon">{r.icon ? <img src={r.icon} alt="" /> : <Terminal size={16} />}</span>
        <span class="lx-text">
          <span class="lx-title">{r.title}</span>
          {r.subtitle && <span class="lx-path">{r.subtitle}</span>}
        </span>
        <button class="lx-close" tabIndex={-1} onClick={() => api.cancel(r.id, false)} aria-label="Cancel">
          <X size={16} />
        </button>
      </div>
      <div class="lx-fields">
        {r.fields.map((f, i) => {
          const value = values[f.name] ?? '';
          const testId = `launcher-field-${f.name}`;
          const err = errors[f.name];
          return (
            <div class={`lx-field${err ? ' invalid' : ''}`}>
              {f.type === 'checkbox' ? (
                <label class="lx-check">
                  <input type="checkbox" checked={value === 'true'} onChange={(e) => set(f.name, (e.currentTarget as HTMLInputElement).checked ? 'true' : 'false')} data-field={f.name} data-testid={testId} />
                  <span class="lx-track" />
                  {f.label}
                </label>
              ) : (
                <>
                  <label for={`f-${i}`}>
                    {f.label}
                    {f.optional && <span class="lx-optional">optional</span>}
                  </label>
                  {f.type === 'select' ? (
                    <SelectField field={f} value={value} onChange={(v) => set(f.name, v)} promptId={r.id} refocus={focusFirst} testId={testId} />
                  ) : (
                    <div class="lx-input-row">
                      <input
                        id={`f-${i}`}
                        class="lx-input"
                        type={f.type === 'password' ? 'password' : 'text'}
                        inputMode={f.type === 'number' ? 'decimal' : undefined}
                        value={value}
                        placeholder={f.placeholder}
                        spellcheck={false}
                        autoComplete="off"
                        onInput={(e) => set(f.name, (e.currentTarget as HTMLInputElement).value)}
                        data-field={f.name}
                        data-testid={testId}
                      />
                      {(f.type === 'file' || f.type === 'folder') && (
                        <button class="lx-btn" onClick={() => void browse(f)} title={`Browse (${props.platform === 'darwin' ? '⌘' : 'Ctrl'}+O)`}>
                          <FolderOpen size={14} /> Browse
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
              {err && <div class="lx-field-error">{err}</div>}
            </div>
          );
        })}
      </div>
      <div class="lx-foot">
        <span>
          <kbd>Tab</kbd> next field
        </span>
        <span>
          <kbd>Esc</kbd> {r.fromList ? 'back' : 'cancel'}
        </span>
        <span class="lx-spacer" />
        <button class="lx-btn primary" onClick={submit} data-testid="launcher-submit">
          {r.submitLabel} <CornerDownLeft size={13} />
        </button>
      </div>
    </div>
  );
}

/* ---------------- alert ---------------- */

/**
 * An alert of a schedule: a message and up to 4 buttons, over all the other windows. Keys and
 * clicks are ignored for a moment after it appears, so that typing in another application does
 * not answer it by mistake.
 */
function AlertView(props: { request: PromptRequest & { fromList: boolean } }) {
  const r = props.request;
  const a = r.alert!;
  const labels = a.choices.length ? a.choices : ['OK'];
  const initial = a.defaultChoice ?? 0;
  const [armed, setArmed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  useLayoutEffect(() => {
    buttons.current[initial]?.focus();
    const t = setTimeout(() => setArmed(true), ALERT_ARM_MS);
    return () => clearTimeout(t);
  }, [r.id]);
  useEffect(() => {
    if (!a.deadline) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [r.id]);

  const choose = (i: number) => {
    if (!armed) return;
    if (a.choices.length) api.submit(r.id, { choice: String(i) });
    else api.cancel(r.id, false);
  };
  const onKey = (e: KeyboardEvent) => {
    const focused = buttons.current.findIndex((b) => b === document.activeElement);
    const k = alertKey(e.key, labels.length, focused, initial, armed);
    if (k.type !== 'none') e.preventDefault();
    if (k.type === 'focus') buttons.current[k.index]?.focus();
    else if (k.type === 'choose') choose(k.index);
    else if (k.type === 'dismiss') api.cancel(r.id, false);
  };
  const remaining = a.deadline ? formatCountdown(a.deadline - now) : undefined;

  return (
    <div class={`lx lx-form lx-alert${armed ? '' : ' arming'}`} onKeyDown={onKey} data-testid="launcher-alert" data-armed={armed}>
      <div class="lx-head">
        <span class="lx-icon">{r.icon ? <img src={r.icon} alt="" /> : <BellRing size={16} />}</span>
        <span class="lx-text">
          <span class="lx-title" data-testid="launcher-alert-title">{r.title}</span>
          {r.subtitle && <span class="lx-path">{r.subtitle}</span>}
        </span>
        <button class="lx-close" tabIndex={-1} onClick={() => armed && api.cancel(r.id, false)} aria-label="Dismiss">
          <X size={16} />
        </button>
      </div>
      {a.text && (
        <div class="lx-alert-text" data-testid="launcher-alert-text">
          {a.text}
        </div>
      )}
      <div class="lx-alert-actions" role="group" aria-label="Choices">
        {labels.map((label, i) => (
          <button
            ref={(el) => {
              buttons.current[i] = el;
            }}
            class={`lx-btn${i === initial ? ' primary' : ''}`}
            onClick={() => choose(i)}
            aria-disabled={!armed}
            data-testid={`launcher-alert-choice-${i}`}
          >
            {labels.length > 1 && <span class="lx-num">{i + 1}</span>}
            {label}
          </button>
        ))}
      </div>
      <div class="lx-foot">
        {labels.length > 1 && (
          <span>
            <kbd>←</kbd>
            <kbd>→</kbd> or <kbd>1</kbd>–<kbd>{labels.length}</kbd> choose
          </span>
        )}
        <span>
          <kbd>Enter</kbd> {a.choices.length ? 'run' : 'OK'}
        </span>
        <span>
          <kbd>Esc</kbd> {a.choices.length ? 'dismiss' : 'close'}
        </span>
        <span class="lx-spacer" />
        {remaining && (
          <span class="lx-alert-timer" data-testid="launcher-alert-timer">
            {a.defaultChoice !== undefined ? `${labels[a.defaultChoice]} in ${remaining}` : `Closes in ${remaining}`}
          </span>
        )}
      </div>
    </div>
  );
}

/* ---------------- root ---------------- */

function Launcher() {
  const [data, setData] = useState<LauncherShow>({ items: [], platform: 'win32' });
  const [scope, setScope] = useState<string>();
  const [query, setQuery] = useState('');
  const [prompt, setPrompt] = useState<PromptRequest & { fromList: boolean }>();
  const root = useRef<HTMLDivElement>(null);
  const anim = useRef<HTMLDivElement>(null);
  const inPrompt = useRef(false);
  inPrompt.current = !!prompt;
  const focusSearch = () => (document.querySelector('[data-testid="launcher-input"]') as HTMLInputElement | null)?.focus();

  useEffect(() => {
    const offs = [
      api.onShow((d) => {
        setPrompt(undefined);
        setQuery('');
        setScope(d.scope);
        setData(d);
        // the search field is always mounted: focus it at once, so that no key typed right after the shortcut is lost
        focusSearch();
        const el = anim.current;
        if (el) {
          el.classList.remove('lx-anim');
          void el.offsetWidth;
          el.classList.add('lx-anim');
        }
      }),
      api.onPrompt((p) => setPrompt(p)),
      api.onBack(() => {
        setPrompt(undefined);
        requestAnimationFrame(focusSearch);
      }),
      api.onHide(() => {
        // reset now, so that the next opening never shows the old content for a frame
        setPrompt(undefined);
        setQuery('');
        setScope(undefined);
      }),
    ];
    return () => offs.forEach((off) => off());
  }, []);

  // the window follows the height of the content
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(() => api.resize(el.getBoundingClientRect().height));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onFocus = () => !inPrompt.current && focusSearch();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  return (
    <div class="lx-root" ref={root}>
      <div class="lx-anim" ref={anim}>
        {prompt && (prompt.alert ? <AlertView request={prompt} key={prompt.id} /> : <Form request={prompt} platform={data.platform} key={prompt.id} />)}
        <List data={data} scope={scope} setScope={setScope} query={query} setQuery={setQuery} hidden={!!prompt} />
      </div>
    </div>
  );
}

/** The look in use (sent by the main process when it changes). */
const lookStyle = signal<Style>('aurora');
const setLook = (s: Style) => {
  lookStyle.value = s;
  applyStyle(s, LAUNCHER_CSS);
};
setLook('aurora');
void api.style().then(setLook);
api.onStyle(setLook);

render(<Launcher />, document.getElementById('launcher')!);
