import type { ComponentChildren, Ref } from 'preact';
import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import { ChevronDown, ChevronRight, X } from 'lucide-preact';
import { api } from '../store';

export function Switch(props: { checked: boolean; onChange: (v: boolean) => void; label?: ComponentChildren; hint?: ComponentChildren; disabled?: boolean; testId?: string }) {
  return (
    <label class="switch" style={props.disabled ? { opacity: 0.5, pointerEvents: 'none' } : undefined} data-testid={props.testId}>
      <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange((e.currentTarget as HTMLInputElement).checked)} />
      <span class="track" />
      {(props.label || props.hint) && (
        <span class="text">
          {props.label}
          {props.hint && <small>{props.hint}</small>}
        </span>
      )}
    </label>
  );
}

export function Field(props: { label: ComponentChildren; hint?: ComponentChildren; children: ComponentChildren; style?: Record<string, string | number> }) {
  return (
    <div class="field" style={props.style}>
      <label>{props.label}</label>
      {props.children}
      {props.hint && <span class="hint">{props.hint}</span>}
    </div>
  );
}

/**
 * A card of the editor. With `onToggle` it opens and closes from its head: closed, it shows `summary` (what it
 * holds, in one line) in place of `desc` (what it is for).
 */
export function Card(props: {
  title: ComponentChildren;
  desc?: ComponentChildren;
  icon?: ComponentChildren;
  actions?: ComponentChildren;
  children?: ComponentChildren;
  testId?: string;
  open?: boolean;
  onToggle?: () => void;
  summary?: string;
  section?: string;
}) {
  const closable = !!props.onToggle;
  const shown = props.children && (!closable || props.open);
  // a click on the head opens or closes the card, except on what it holds (a switch, a button)
  const onHead = (e: MouseEvent) => {
    if (!closable || (e.target as HTMLElement).closest('button:not(.card-chev), input, select, label, a, textarea')) return;
    props.onToggle!();
  };
  return (
    <section class={`card${shown ? '' : ' collapsed'}${closable ? ' closable' : ''}`} data-testid={props.testId} data-section={props.section} data-open={closable ? String(!!props.open) : undefined}>
      <div class="card-head" onClick={onHead}>
        {closable && (
          <button class="card-chev" aria-expanded={!!props.open} aria-label={props.open ? 'Close' : 'Open'} data-testid={props.testId ? `${props.testId}-chev` : undefined}>
            {props.open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </button>
        )}
        <h3>
          {props.icon}
          {props.title}
        </h3>
        {closable && !props.open && props.summary ? <span class="card-sum">{props.summary}</span> : props.desc && <span class="desc">{props.desc}</span>}
        <span class="spacer" />
        {props.actions}
      </div>
      {shown && props.children}
    </section>
  );
}

export function Dialog(props: { title: ComponentChildren; icon?: ComponentChildren; children: ComponentChildren; footer: ComponentChildren; onClose: () => void; testId?: string; wide?: boolean }) {
  // before the dialog is painted: Esc works from the moment it can be seen
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [props.onClose]);
  return (
    <div class="backdrop" onClick={(e) => e.target === e.currentTarget && props.onClose()}>
      <div class={`dialog ${props.wide ? 'wide' : ''}`} role="dialog" aria-modal="true" data-testid={props.testId}>
        <div class="dialog-head">
          {props.icon}
          <span style={{ flex: 1 }}>{props.title}</span>
          <button class="btn ghost sm icon" onClick={props.onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div class="dialog-body">{props.children}</div>
        <div class="dialog-foot">{props.footer}</div>
      </div>
    </div>
  );
}

const iconCache = new Map<string, Promise<string | undefined>>();
export function clearIconCache() {
  iconCache.clear();
}

/** Shows an icon file (path relative to the config folder) through the main process. */
export function EntryIcon(props: { path?: string; size?: number; fallback?: ComponentChildren }) {
  const [src, setSrc] = useState<string | undefined>();
  useEffect(() => {
    let alive = true;
    setSrc(undefined);
    if (!props.path) return;
    if (!iconCache.has(props.path)) iconCache.set(props.path, api.iconData(props.path));
    void iconCache.get(props.path)!.then((s) => alive && setSrc(s));
    return () => {
      alive = false;
    };
  }, [props.path]);
  if (!src) return <>{props.fallback ?? null}</>;
  return <img src={src} width={props.size ?? 20} height={props.size ?? 20} alt="" />;
}

export function TextArea(props: {
  value: string;
  onInput: (v: string) => void;
  rows?: number;
  placeholder?: string;
  invalid?: boolean;
  code?: boolean;
  testId?: string;
  autoFocus?: boolean;
  inputRef?: Ref<HTMLTextAreaElement>;
  onFocus?: () => void;
  onBlur?: () => void;
  ariaLabel?: string;
}) {
  return (
    <textarea
      ref={props.inputRef}
      onFocus={props.onFocus}
      onBlur={props.onBlur}
      aria-label={props.ariaLabel}
      class={`textarea${props.invalid ? ' invalid' : ''}${props.code ? ' code' : ''}`}
      rows={props.rows ?? Math.min(12, Math.max(2, props.value.split('\n').length + 1))}
      value={props.value}
      placeholder={props.placeholder}
      spellcheck={false}
      data-testid={props.testId}
      autoFocus={props.autoFocus}
      onInput={(e) => props.onInput((e.currentTarget as HTMLTextAreaElement).value)}
      onKeyDown={(e) => {
        if (e.key === 'Tab' && !e.shiftKey) {
          e.preventDefault();
          const t = e.currentTarget as HTMLTextAreaElement;
          const { selectionStart: s, selectionEnd: end, value } = t;
          t.value = `${value.slice(0, s)}  ${value.slice(end)}`;
          t.selectionStart = t.selectionEnd = s + 2;
          props.onInput(t.value);
        }
      }}
    />
  );
}

export function formatDuration(ms: number) {
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`;
}

export function timeAgo(t: number) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(t).toLocaleString();
}

/** The list with the item at `from` moved to `to`. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}

/**
 * Reordering a list by dragging: `grip(i)` goes on what is dragged (the whole item, or a handle
 * inside it), `slot(i)` on the item that takes the drop. `over` is the item under the pointer.
 */
export function useReorder(onMove: (from: number, to: number) => void) {
  const [from, setFrom] = useState<number>();
  const [over, setOver] = useState<number>();
  const end = () => {
    setFrom(undefined);
    setOver(undefined);
  };
  return {
    over: from !== undefined && over !== from ? over : undefined,
    grip: (i: number) => ({
      draggable: true,
      title: 'Drag to change the order',
      onDragStart: (e: DragEvent) => {
        e.stopPropagation();
        setFrom(i);
        if (!e.dataTransfer) return;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(i));
        const item = (e.currentTarget as HTMLElement).closest('[data-reorder]');
        if (item && item !== e.currentTarget) e.dataTransfer.setDragImage(item, 12, 12);
      },
      onDragEnd: end,
    }),
    slot: (i: number) => ({
      'data-reorder': '',
      onDragOver: (e: DragEvent) => {
        if (from === undefined) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        setOver(i);
      },
      onDrop: (e: DragEvent) => {
        if (from === undefined) return;
        e.preventDefault();
        e.stopPropagation();
        if (from !== i) onMove(from, i);
        end();
      },
    }),
  };
}
