import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { ChevronRight, Terminal, Copy, Eye, EyeOff, ListPlus, ListTree, MousePointerClick, MousePointer2, Power, Trash2, ToggleRight, Ban, Link2, Keyboard, CalendarClock } from 'lucide-preact';
import type { MenuEntry, Tray } from '../../shared/config';
import { allIds, draft, entryAt, issuesFor, mutate, pendingScroll, selection, siblingsOf, status, statusKey, uniqueId, updateEntry, type AnyEntry } from '../store';
import { describeEnabled, isSeparator, normalizeAction, type MenuNode } from '../../shared/config';
import { actionSummary, hotkeySummary, itemsSummary, menuSummary, scheduleSummary, stateSummary } from '../../shared/summary';
import { HotkeyInput } from '../components/HotkeyInput';
import { SchedulesEditor } from './SchedulesEditor';
import { scheduleCardText } from '../../shared/scheduleForm';
import { schedulesPaused } from '../store';
import { Card, EntryIcon, Field, Switch } from '../components/ui';
import { VarField } from '../components/VarField';
import { ActionEditor } from './ActionEditor';
import { StateEditor } from './StateEditor';
import { MenuEditor } from './MenuEditor';
import { EnabledWhenEditor } from './EnabledWhenEditor';
import { ItemsEditor } from './ItemsEditor';
import { IconPicker } from './IconPicker';
import { askConfirm } from '../components/ConfirmDialog';

/** "Ask before running": a confirmation before the shortcut runs the entry, with its own texts. */
function HotkeyConfirmEditor(props: { entry: AnyEntry; setKey: <K extends keyof Tray>(key: K, value: Tray[K] | undefined) => void }) {
  const { entry, setKey } = props;
  const c = entry.hotkeyConfirm;
  const custom = typeof c === 'object' ? c : {};
  const change = (patch: { text?: string; button?: string }) => {
    const next = { ...custom, ...patch };
    if (!next.text) delete next.text;
    if (!next.button) delete next.button;
    setKey('hotkeyConfirm', (Object.keys(next).length ? next : true) as never);
  };
  return (
    <>
      <Switch
        checked={!!c}
        onChange={(v) => setKey('hotkeyConfirm', (v || undefined) as never)}
        label="Ask before running"
        hint={c ? undefined : 'The shortcut shows a confirmation first; clicks and the launcher do not ask'}
        testId="hotkey-confirm"
      />
      {c && (
        <div class="grid2">
          <Field label="Question" hint="${VARIABLES} allowed">
            <VarField value={custom.text ?? ''} placeholder={`${entry.state ? 'Turn on/off' : 'Run'} “${entry.label}”?`} onInput={(text) => change({ text })} testId="hotkey-confirm-text" />
          </Field>
          <Field label="Confirm button">
            <VarField value={custom.button ?? ''} placeholder={entry.state ? 'Turn on / Turn off' : 'Run'} onInput={(button) => change({ button })} testId="hotkey-confirm-button" />
          </Field>
        </div>
      )}
    </>
  );
}

/** A part of the entry: a card, and a chip in the bar above while it is in use. */
type Section = {
  key: string;
  title: string;
  /** Text of the chip. */
  chip: string;
  icon: ComponentChildren;
  desc: ComponentChildren;
  /** In use: its chip is shown and it can be opened. */
  on: boolean;
  summary: string;
  /** No chip in the bar (an empty sub menu). */
  chipless?: boolean;
  /** Turns it on or off from the switch of the card; absent for the menu, always there. */
  turn?: (on: boolean) => void;
  /** Asked before turning it off, when it holds something. */
  loses?: string;
  body: () => ComponentChildren;
  testId: string;
  switchId?: string;
};

/** The cards opened in each entry, kept while the window is open: going back to an entry shows it as it was. */
const openMemory = new Map<string, Record<string, boolean>>();

/**
 * The fixed bar over the entry. At the top of the entry it holds the large head (icon, name, id, buttons) under
 * the menus that hold the entry; once the entry is scrolled, the head becomes one row: icon, menus › name, id.
 * Under it, a chip for each part in use.
 */
function EntryBar(props: { path: number[]; sections: Section[]; active: string | undefined; onChip: (key: string) => void; compact: boolean; head: ComponentChildren; row: ComponentChildren }) {
  const parents = props.path.slice(0, -1).map((_, i) => props.path.slice(0, i + 1));
  const used = props.sections.filter((s) => s.on && !s.chipless);
  const crumbs = parents.length > 0 && (
    <div class="crumbs" data-testid="crumbs">
      {parents.map((p, i) => (
        <>
          {i > 0 && <ChevronRight size={13} />}
          <button onClick={() => (selection.value = p)}>{entryAt(draft.value, p)?.label || '(no label)'}</button>
        </>
      ))}
      {props.compact && <ChevronRight size={13} />}
    </div>
  );
  return (
    // the wrapper keeps the room of the scroll bar, like the cards under it: the bar lines up with them
    <div class="entry-bar-wrap">
      <div class="entry-bar-in">
        <div class={`entry-bar${props.compact ? ' compact' : ''}`} data-testid="entry-bar">
          {props.compact ? (
            <div class="bar-row" data-testid="bar-row">
              {props.row && (props.row as ComponentChildren[])[0]}
              {crumbs}
              {props.row && (props.row as ComponentChildren[]).slice(1)}
            </div>
          ) : (
            <>
              {crumbs}
              {props.head}
            </>
          )}
          {used.length > 0 && (
            <>
              <div class="bar-sep" />
              <div class="section-chips" data-testid="section-chips">
                {used.map((s) => (
                  <button class={`section-chip${props.active === s.key ? ' active' : ''}`} onClick={() => props.onChip(s.key)} data-testid={`chip-${s.key}`}>
                    {s.chip}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function EntryEditor(props: { path: number[] }) {
  const path = props.path;
  const memoryKey = path.join('.');
  const entry = entryAt(draft.value, path);
  const scroller = useRef<HTMLDivElement>(null);
  // turned on but still empty (no keys, no schedules, no conditions yet): the card stays on to fill it
  const [started, setStarted] = useState(() => ({ hotkey: !!entry?.hotkey, schedule: !!entry?.schedules?.length, enabledWhen: entry?.enabledWhen !== undefined }));
  const [open, setOpenState] = useState<Record<string, boolean> | undefined>(() => openMemory.get(memoryKey));
  const [active, setActive] = useState<string>();
  const [goTo, setGoTo] = useState<string>();
  // the head shrinks to one row once the entry is scrolled, and grows back at the top
  const [compact, setCompact] = useState(() => (pendingScroll.peek() ?? 0) > 48);

  // back to an entry seen before: where it was scrolled
  useLayoutEffect(() => {
    if (pendingScroll.value !== undefined && scroller.current) scroller.current.scrollTop = pendingScroll.value;
    pendingScroll.value = undefined;
  }, []);

  if (!entry) return <div class="empty">Select a tray</div>;
  const isTray = path.length === 1;
  const tray = entry as Tray;
  const st = status.value.get(statusKey(path));
  const issues = issuesFor(path);
  const set = (fn: (e: AnyEntry) => void) => updateEntry(path, fn);
  const setKey = <K extends keyof Tray>(key: K, value: Tray[K] | undefined) =>
    set((e) => {
      if (value === undefined || value === false || value === '') delete (e as Tray)[key];
      else (e as Tray)[key] = value as never;
    });

  const remove = async () => {
    const what = entry.menu?.length ? ' and its menu' : '';
    if (!(await askConfirm({ title: 'Delete', text: `Delete “${entry.label}”${what}?`, button: 'Delete', danger: true }))) return;
    mutate((c) => siblingsOf(c, path)?.splice(path.at(-1)!, 1));
    selection.value = path.length > 1 ? path.slice(0, -1) : draft.value!.trays.length > 1 ? [Math.max(0, path[0]! - 1)] : [];
  };

  const duplicate = () => {
    mutate((c) => {
      const list = siblingsOf(c, path)!;
      const copy = structuredClone(list[path.at(-1)!]!) as AnyEntry;
      const renumber = (n: MenuNode | AnyEntry) => {
        if (isSeparator(n as MenuNode)) return;
        const e = n as AnyEntry;
        if (e.id) e.id = uniqueId(c, e.id);
        delete e.hotkey; // a shortcut can belong to one entry only
        delete e.hotkeyConfirm;
        e.menu?.forEach(renumber);
      };
      renumber(copy);
      copy.label = `${copy.label} (copy)`;
      list.splice(path.at(-1)! + 1, 0, copy as never);
    });
    selection.value = [...path.slice(0, -1), path.at(-1)! + 1];
  };

  const otherIds = allIds(draft.value).filter((x) => x.id !== entry.id);
  // runs started by a folder watch get the file: its values can be used in the actions
  const scope = { files: (entry.schedules ?? []).some((s) => s.watch !== undefined) };
  const hasScript = (a: unknown) => !!normalizeAction(a as never)?.run || !!normalizeAction(a as never)?.inputs?.length;
  const labelOf = (id: string) => otherIds.find((x) => x.id === id)?.label ?? id;
  const menuCount = (entry.menu ?? []).length;
  const when = scheduleCardText(st, schedulesPaused.value, !!entry.schedules?.length, (t) => new Date(t).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }));

  // entries from a command: what runs is theirs, so the cards of its own action, state, schedules and menu are
  // hidden (shown only while they still have something, to remove it)
  const items = !!entry.items;
  const all: (Section | false)[] = [
    (!items || entry.action !== undefined) && {
      key: 'click',
      title: 'Click',
      chip: 'Click',
      icon: <MousePointerClick size={16} />,
      desc: entry.state ? 'Runs while OFF (turns it on)' : isTray ? 'Without an action, a click opens the menu' : 'Runs when the menu item is clicked',
      on: entry.action !== undefined,
      summary: actionSummary(entry.action),
      turn: (v) => setKey('action', v ? ({ run: '' } as never) : undefined),
      loses: hasScript(entry.action) ? 'Remove the click action? Its script and options are lost.' : undefined,
      body: () => <ActionEditor value={entry.action!} onChange={(v) => setKey('action', v as never)} testId="action" scope={scope} />,
      testId: 'card-click',
      switchId: 'toggle-action',
    },
    (!items || !!entry.state) && {
      key: 'state',
      title: 'On / Off state',
      chip: 'State',
      icon: <ToggleRight size={16} />,
      desc: 'Turns the entry into a toggle with a live state',
      on: !!entry.state,
      summary: entry.state ? stateSummary(entry.state) : '',
      turn: (v) => setKey('state', v ? ({ check: '', interval: 60 } as never) : undefined),
      loses: entry.state?.check ? 'Remove the on / off state? Its check is lost.' : undefined,
      body: () => <StateEditor value={entry.state!} label={entry.label} hasOffAction={!!entry.offAction} onChange={(s) => setKey('state', s as never)} />,
      testId: 'card-state',
      switchId: 'toggle-state',
    },
    !!entry.state && {
      key: 'off',
      title: 'Turn off',
      chip: 'Turn off',
      icon: <Power size={16} />,
      desc: 'Runs on click while ON',
      on: entry.offAction !== undefined,
      summary: actionSummary(entry.offAction),
      turn: (v) => setKey('offAction', v ? ({ run: '' } as never) : undefined),
      loses: hasScript(entry.offAction) ? 'Remove the turn-off action? Its script and options are lost.' : undefined,
      body: () => <ActionEditor value={entry.offAction!} onChange={(v) => setKey('offAction', v as never)} testId="off-action" scope={scope} />,
      testId: 'card-off',
      switchId: 'toggle-off-action',
    },
    isTray && {
      key: 'right',
      title: 'Right click',
      chip: 'Right click',
      icon: <MousePointer2 size={16} />,
      desc: 'Without an action, right click opens the menu',
      on: tray.rightAction !== undefined,
      summary: actionSummary(tray.rightAction),
      turn: (v) => setKey('rightAction', v ? ({ run: '' } as never) : undefined),
      loses: hasScript(tray.rightAction) ? 'Remove the right click action? Its script and options are lost.' : undefined,
      body: () => <ActionEditor value={tray.rightAction!} onChange={(v) => setKey('rightAction', v as never)} testId="right-action" scope={scope} />,
      testId: 'card-right',
      switchId: 'toggle-right-action',
    },
    {
      key: 'hotkey',
      title: 'Keyboard shortcut',
      chip: 'Shortcut',
      icon: <Keyboard size={16} />,
      desc: entry.action ? 'Works from any application, like a click' : entry.menu?.length ? 'Opens the launcher on this menu' : 'Add an action or a menu first',
      on: !!entry.hotkey || started.hotkey,
      summary: hotkeySummary(entry.hotkey, !!entry.hotkeyConfirm),
      turn: (v) => {
        setStarted({ ...started, hotkey: v });
        if (!v)
          set((e) => {
            delete e.hotkey;
            delete e.hotkeyConfirm; // asked only by the shortcut
          });
      },
      loses: entry.hotkey ? `Remove the shortcut ${entry.hotkey}?` : undefined,
      body: () => (
        <div class="card-body">
          <Field label="Keys" hint="Click the box and press the keys">
            <HotkeyInput
              value={entry.hotkey}
              onChange={(v) =>
                set((e) => {
                  if (v) e.hotkey = v;
                  else {
                    delete e.hotkey;
                    delete e.hotkeyConfirm;
                  }
                })
              }
              statusPath={statusKey(path)}
              testId="entry-hotkey"
            />
          </Field>
          {entry.hotkey && (entry.action || entry.hotkeyConfirm) && <HotkeyConfirmEditor entry={entry} setKey={setKey} />}
        </div>
      ),
      testId: 'card-hotkey',
      switchId: 'toggle-hotkey',
    },
    (!items || !!entry.schedules?.length) && {
      key: 'schedule',
      title: 'Schedule',
      chip: entry.schedules?.length ? `Schedule (${entry.schedules.length})` : 'Schedule',
      icon: <CalendarClock size={16} />,
      desc: when,
      on: !!entry.schedules?.length || started.schedule,
      summary: scheduleSummary(entry.schedules ?? [], when === 'Run automatically' ? undefined : when),
      turn: (v) => {
        setStarted({ ...started, schedule: v });
        setKey('schedules', v ? ([{ cron: '0 9 * * 1-5' }] as never) : undefined);
      },
      loses: entry.schedules?.length ? `Remove ${entry.schedules.length === 1 ? 'the schedule' : `the ${entry.schedules.length} schedules`}?` : undefined,
      body: () => (
        <SchedulesEditor
          value={entry.schedules}
          onChange={(v) => setKey('schedules', v as never)}
          watches={st?.watches}
          entries={otherIds}
          entryLabel={entry.label}
          isToggle={!!entry.state}
          hasOff={entry.offAction !== undefined}
          hasRight={isTray && tray.rightAction !== undefined}
          action={normalizeAction(entry.action)}
        />
      ),
      testId: 'card-schedule',
      switchId: 'toggle-schedule',
    },
    (!items || menuCount > 0) && {
      key: 'menu',
      title: isTray ? 'Menu' : 'Sub menu',
      chip: `${isTray ? 'Menu' : 'Sub menu'} (${menuCount})`,
      icon: <ListTree size={16} />,
      desc: menuSummary(menuCount),
      // always there, to add entries; a chip only with something in it
      on: true,
      chipless: !isTray && menuCount === 0,
      summary: menuSummary(menuCount),
      body: () => <MenuEditor path={path} />,
      testId: 'card-menu',
    },
    {
      key: 'items',
      title: 'Entries from a command',
      chip: 'Entries from a command',
      icon: <ListPlus size={16} />,
      desc: entry.items ? 'Its menu is made of the lines printed by a command' : 'A menu made of the lines printed by a command, instead of an action and a menu of its own',
      on: !!entry.items,
      summary: entry.items ? itemsSummary(entry.items) : '',
      turn: (v) => setKey('items', v ? ({ command: '', action: '' } as never) : undefined),
      loses: entry.items?.command ? 'Remove the entries from a command? The command and its action are lost.' : undefined,
      body: () => (
        <ItemsEditor
          value={entry.items!}
          onChange={(v) => setKey('items', v as never)}
          isTray={isTray}
          inline={!!(entry as MenuEntry).inline}
          onInline={(v) => setKey('inline' as never, (v || undefined) as never)}
        />
      ),
      testId: 'card-items',
      switchId: 'toggle-items',
    },
    {
      key: 'enabledWhen',
      title: 'Enabled when',
      chip: 'Enabled when',
      icon: <Link2 size={16} />,
      desc: 'Clickable only while other toggles are ON or OFF: all of them, any of them, or groups of both',
      on: entry.enabledWhen !== undefined || started.enabledWhen,
      summary: entry.enabledWhen !== undefined ? `while ${describeEnabled(entry.enabledWhen, labelOf)}` : 'no conditions yet',
      turn: (v) => {
        setStarted({ ...started, enabledWhen: v });
        if (!v) setKey('enabledWhen', undefined);
      },
      loses: entry.enabledWhen !== undefined ? 'Remove the conditions?' : undefined,
      body: () => (
        <div class="card-body">
          <EnabledWhenEditor value={entry.enabledWhen} toggles={otherIds} onChange={(v) => setKey('enabledWhen', v as never)} />
        </div>
      ),
      testId: 'card-enabled-when',
      switchId: 'toggle-enabled-when',
    },
  ];
  const sections = all.filter((s): s is Section => !!s);

  // opened at first: the first part in use (the menu of a tray without an action)
  const opened = open ?? Object.fromEntries(sections.filter((s) => s.on && !s.chipless).slice(0, 1).map((s) => [s.key, true]));
  const setOpen = (key: string, v: boolean) => {
    const next = { ...opened, [key]: v };
    openMemory.set(memoryKey, next);
    setOpenState(next);
  };

  const turn = async (s: Section, v: boolean) => {
    if (!v && s.loses && !(await askConfirm({ title: `Remove “${s.title}”`, text: s.loses, button: 'Remove', danger: true }))) return;
    s.turn!(v);
    setOpen(s.key, v);
    if (v) setGoTo(s.key);
  };

  const pills = (
    <>
      {st?.on !== undefined && (
        <span class={`pill ${st.on ? 'on' : 'off'}`}>
          <span class="dot" />
          {st.on ? 'ON' : 'OFF'}
        </span>
      )}
      {st?.busy && <span class="pill busy">running</span>}
    </>
  );
  const buttons = (
    <div class="head-buttons">
      <button class={`btn sm${entry.hidden ? ' primary' : ''}`} onClick={() => setKey('hidden', !entry.hidden || undefined)} title={entry.hidden ? 'Hidden: click to show' : 'Hide without deleting'} data-testid="toggle-hidden">
        {entry.hidden ? <EyeOff size={14} /> : <Eye size={14} />} {entry.hidden ? 'Hidden' : 'Visible'}
      </button>
      <button class={`btn sm${entry.disabled ? ' primary' : ''}`} onClick={() => setKey('disabled', !entry.disabled || undefined)} title="Disabled entries are greyed out and their state checks pause" data-testid="toggle-disabled">
        <Ban size={14} /> {entry.disabled ? 'Disabled' : 'Enabled'}
      </button>
      <button class="btn sm icon" onClick={duplicate} title="Duplicate" data-testid="duplicate-entry">
        <Copy size={14} />
      </button>
      <button class="btn sm icon danger" onClick={remove} title="Delete" data-testid="delete-entry">
        <Trash2 size={14} />
      </button>
    </div>
  );
  const label = <VarField class="title-input" value={entry.label} placeholder={isTray ? 'Tray name' : 'Menu item name'} onInput={(label) => setKey('label', label as never)} testId="entry-label" />;
  const head = (
    <div class="entry-head">
      <IconPicker large value={entry.icon} onChange={(v) => setKey('icon', v)} />
      <div>
        {label}
        <div class="id-line">
          id
          <input
            value={entry.id ?? ''}
            placeholder={isTray ? 'required' : 'optional, needed to reference it'}
            onInput={(e) => setKey('id', ((e.currentTarget as HTMLInputElement).value || undefined) as never)}
            data-testid="entry-id"
          />
          {pills}
        </div>
      </div>
      {buttons}
    </div>
  );
  // one row: the icon (then the menus that hold it), the name, the id, the state, the buttons; the icon and the
  // name bring back the top, where the large head changes them
  const toTop = () => scroller.current?.scrollTo({ top: 0, behavior: 'smooth' });
  const row = [
    <button class="tray-icon bar-icon" onClick={toTop} title="Back to the top">
      <EntryIcon path={entry.icon} fallback={isTray ? <Terminal size={15} /> : entry.state ? <ToggleRight size={15} /> : entry.menu ? <ChevronRight size={15} /> : <span class="dot" style={{ width: 5, height: 5 }} />} />
    </button>,
    <button class="bar-name" onClick={toTop} title="Back to the top, to change it" data-testid="bar-name">
      {entry.label || '(no label)'}
    </button>,
    entry.id ? <span class="bar-id">{entry.id}</span> : null,
    pills,
    <span class="spacer" />,
    buttons,
  ];

  return (
    <>
      <EntryBar
        path={path}
        sections={sections}
        active={active ?? sections.find((s) => s.on)?.key}
        onChip={(key) => {
          setOpen(key, true);
          setGoTo(key);
        }}
        compact={compact}
        head={head}
        row={row}
      />
      <EditorScroll
        scroller={scroller}
        goTo={goTo}
        onGone={() => setGoTo(undefined)}
        onActive={setActive}
        onTop={(top, room) => {
          // only when there is room to scroll after shrinking (the one row is about 70 px lower than the head):
          // otherwise the top would come back at once and the head would grow again
          if (!compact && top > 48 && room > 100) setCompact(true);
          else if (compact && top <= 4) setCompact(false);
        }}
      >
        <div class="editor-inner" data-testid="entry-editor">
          {issues.length > 0 && (
            <div class="issues">
              <b>Fix before saving</b>
              <ul>
                {issues.map((i) => (
                  <li>
                    <code>{i.path}</code>: {i.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {sections.map((s) => (
            <Card
              title={s.title}
              icon={s.icon}
              desc={s.desc}
              summary={s.summary}
              section={s.key}
              open={s.on && !!opened[s.key]}
              onToggle={s.on ? () => setOpen(s.key, !opened[s.key]) : undefined}
              actions={s.turn && <Switch checked={s.on} onChange={(v) => void turn(s, v)} testId={s.switchId} />}
              testId={s.testId}
            >
              {s.on && s.body()}
            </Card>
          ))}
        </div>
      </EditorScroll>
    </>
  );
}

/**
 * The part of the editor that scrolls, under the fixed bar: tells which card is at the top (its chip lights up)
 * and brings a card to the top when its chip is clicked.
 */
function EditorScroll(props: {
  scroller: { current: HTMLDivElement | null };
  goTo?: string;
  onGone: () => void;
  onActive: (key: string | undefined) => void;
  onTop: (top: number, room: number) => void;
  children: ComponentChildren;
}) {
  const spy = () => {
    const box = props.scroller.current;
    if (!box) return;
    props.onTop(box.scrollTop, box.scrollHeight - box.clientHeight);
    const top = box.getBoundingClientRect().top;
    const cards = Array.from(box.querySelectorAll<HTMLElement>('[data-section]')).filter((c) => !c.classList.contains('collapsed') || c.dataset.open !== undefined);
    // at the bottom: the last card, even when it cannot reach the top
    if (box.scrollTop + box.clientHeight >= box.scrollHeight - 2 && box.scrollTop > 0) {
      const last = cards.filter((c) => c.dataset.open !== undefined).at(-1);
      if (last) return props.onActive(last.dataset.section);
    }
    let current: string | undefined;
    for (const c of cards) if (c.dataset.open !== undefined && c.getBoundingClientRect().top - top <= 40) current = c.dataset.section;
    props.onActive(current);
  };
  useEffect(() => {
    if (!props.goTo) return;
    const box = props.scroller.current;
    const card = box?.querySelector<HTMLElement>(`[data-section="${props.goTo}"]`);
    if (box && card) box.scrollTo({ top: card.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 16, behavior: 'smooth' });
    props.onGone();
  }, [props.goTo]);
  return (
    <div class="editor-scroll" ref={props.scroller} onScroll={spy}>
      {props.children}
    </div>
  );
}

export type { MenuEntry };
