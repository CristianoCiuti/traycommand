import { ArrowDown, ArrowUp, Ban, ChevronRight, Copy, Eye, EyeOff, FolderPlus, GripVertical, Minus, Plus, Trash2, ToggleRight } from 'lucide-preact';
import { type MenuEntry, type MenuNode, isSeparator } from '../../shared/config';
import { draft, entryAt, mutate, selection, status, statusKey, uniqueId } from '../store';
import { EntryIcon, useReorder } from '../components/ui';

function describe(e: MenuEntry): string {
  const parts: string[] = [];
  const run = typeof e.action === 'string' ? e.action : e.action?.run;
  if (e.menu?.length) parts.push(`${e.menu.length} ${e.menu.length === 1 ? 'item' : 'items'}`);
  if (e.items) parts.push(e.inline ? 'entries from a command, in this menu' : 'entries from a command');
  if (e.hotkey) parts.push(`⌨ ${e.hotkey}`);
  if (e.schedules?.some((x) => !x.disabled)) parts.push('⏱ scheduled');
  if (run) parts.push(run.split('\n')[0]!);
  return parts.join(' · ');
}

const toggleHidden = (path: number[]) =>
  mutate((c) => {
    const e = entryAt(c, path)!;
    if (e.hidden) delete e.hidden;
    else e.hidden = true;
  });

function Rows(props: { path: number[]; nodes: MenuNode[] }) {
  const move = (i: number, delta: number) =>
    mutate((c) => {
      const list = entryAt(c, props.path)!.menu!;
      const j = i + delta;
      if (j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j]!, list[i]!];
    });
  const remove = (i: number) => mutate((c) => entryAt(c, props.path)!.menu!.splice(i, 1));
  // dragging a row moves it among the rows of the same menu
  const reorder = useReorder((from, to) =>
    mutate((c) => {
      const list = entryAt(c, props.path)!.menu!;
      const [moved] = list.splice(from, 1);
      list.splice(to, 0, moved!);
    }),
  );
  const grip = (i: number) => (
    <span class="handle grab" {...reorder.grip(i)} data-testid="menu-grip">
      <GripVertical size={14} />
    </span>
  );
  const over = (i: number) => (reorder.over === i ? ' drag-over' : '');
  const duplicate = (i: number) =>
    mutate((c) => {
      const list = entryAt(c, props.path)!.menu!;
      const copy = structuredClone(list[i]!) as MenuEntry;
      const strip = (n: MenuNode) => {
        if (isSeparator(n)) return;
        if (n.id) n.id = uniqueId(c, n.id);
        delete n.hotkey; // a shortcut can belong to one entry only
        delete n.hotkeyConfirm;
        n.menu?.forEach(strip);
      };
      strip(copy);
      if (!isSeparator(copy)) copy.label = `${copy.label} (copy)`;
      list.splice(i + 1, 0, copy);
    });

  return (
    <div class="menu-tree">
      {props.nodes.map((node, i) => {
        const childPath = [...props.path, i];
        const acts = (
          <div class="acts">
            <button class="btn ghost sm icon" onClick={() => move(i, -1)} disabled={i === 0} title="Move up">
              <ArrowUp size={14} />
            </button>
            <button class="btn ghost sm icon" onClick={() => move(i, 1)} disabled={i === props.nodes.length - 1} title="Move down">
              <ArrowDown size={14} />
            </button>
            {!isSeparator(node) && (
              <>
                {!node.hidden && (
                  <button class="btn ghost sm icon" onClick={() => toggleHidden(childPath)} title="Hide from the menu" data-testid="menu-hide">
                    <Eye size={14} />
                  </button>
                )}
                <button class="btn ghost sm icon" onClick={() => duplicate(i)} title="Duplicate">
                  <Copy size={14} />
                </button>
              </>
            )}
            <button class="btn ghost sm icon danger" onClick={() => remove(i)} title="Delete">
              <Trash2 size={14} />
            </button>
          </div>
        );
        if (isSeparator(node))
          return (
            <div class={`menu-sep-row${over(i)}`} {...reorder.slot(i)} data-testid="menu-sep-row">
              {grip(i)}
              <div class="menu-sep" />
              {acts}
            </div>
          );
        const st = status.value.get(statusKey(childPath));
        return (
          <>
            <div class={`menu-row${over(i)}`} {...reorder.slot(i)} data-dimmed={node.hidden || node.disabled ? '' : undefined} data-testid="menu-row">
              {grip(i)}
              <span class="ico">
                <EntryIcon path={node.icon} size={16} fallback={node.state ? <ToggleRight size={15} /> : node.menu ? <ChevronRight size={15} /> : <span class="dot" style={{ width: 5, height: 5 }} />} />
              </span>
              <span class="name" onClick={() => (selection.value = childPath)} title="Edit">
                <span class="t">{node.label || '(no label)'}</span>
                {st?.on !== undefined && <span class={`pill ${st.on ? 'on' : 'off'}`}>{st.on ? 'ON' : 'OFF'}</span>}
                {node.disabled && (
                  <span class="badge-icon flag" title="Disabled: greyed out, not clickable" data-testid="menu-disabled">
                    <Ban size={13} />
                  </span>
                )}
                {node.hidden && (
                  <button
                    class="btn ghost sm icon flag"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleHidden(childPath);
                    }}
                    title="Hidden: click to show it in the menu"
                    data-testid="menu-show"
                  >
                    <EyeOff size={14} />
                  </button>
                )}
                <span class="meta">{describe(node)}</span>
              </span>
              {acts}
            </div>
            {node.menu && node.menu.length > 0 && (
              <div class="menu-children">
                <Rows path={childPath} nodes={node.menu} />
              </div>
            )}
          </>
        );
      })}
    </div>
  );
}

export function MenuEditor(props: { path: number[] }) {
  const entry = entryAt(draft.value, props.path);
  const nodes = entry?.menu ?? [];
  const add = (node: MenuNode, open: boolean) => {
    mutate((c) => {
      const e = entryAt(c, props.path)!;
      e.menu = [...(e.menu ?? []), node];
    });
    if (open) selection.value = [...props.path, nodes.length];
  };
  return (
    <div class="card-body">
      {nodes.length ? <Rows path={props.path} nodes={nodes} /> : <div class="hint">No entries yet.</div>}
      <div style={{ display: 'flex', gap: 6 }}>
        <button class="btn sm" onClick={() => add({ label: 'New item', action: { run: '' } }, true)} data-testid="add-item">
          <Plus size={14} /> Item
        </button>
        <button class="btn sm" onClick={() => add({ label: 'New sub menu', menu: [] }, true)}>
          <FolderPlus size={14} /> Sub menu
        </button>
        <button class="btn sm" onClick={() => add({ separator: true }, false)}>
          <Minus size={14} /> Separator
        </button>
      </div>
    </div>
  );
}
