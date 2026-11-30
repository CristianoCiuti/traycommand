/**
 * One-line summaries of the parts of an entry, shown on a closed card of the editor so that a long entry can be
 * read at a glance.
 */
import { normalizeAction, type ActionInput, type Items, type Schedule, type State } from './config';

/** The first non-empty line of a script, cut to `max` characters. */
export function firstLine(script: string, max = 60): string {
  const line = script.split('\n').find((l) => l.trim()) ?? '';
  const t = line.trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/** 45 → "45 s", 300 → "5 min", 3600 → "1 h", 5400 → "1 h 30 min". */
export function durationText(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The script and what goes with it: values asked, confirmation, other entries run before, together, after. */
export function actionSummary(input: ActionInput | undefined): string {
  const action = normalizeAction(input);
  if (!action) return '';
  const parts = [firstLine(action.run) || '(no script yet)'];
  if (action.inputs?.length) parts.push(count(action.inputs.length, 'value asked', 'values asked'));
  if (action.confirm) parts.push('asks first');
  const chain = [action.before?.length && `before ${action.before.length}`, action.parallel?.length && `together ${action.parallel.length}`, action.after?.length && `after ${action.after.length}`].filter(Boolean);
  if (chain.length) parts.push(`runs others: ${chain.join(', ')}`);
  if (action.admin) parts.push('as administrator');
  if (action.terminal) parts.push('in a terminal');
  return parts.join('  ·  ');
}

export function stateSummary(state: State): string {
  return `${firstLine(state.check) || '(no check yet)'}  ·  checked every ${durationText(state.interval)}`;
}

/** "3 schedules (1 paused)  ·  Next run …" */
export function scheduleSummary(list: Schedule[], when?: string): string {
  const paused = list.filter((s) => s.disabled).length;
  const head = `${count(list.length, 'schedule', 'schedules')}${paused ? ` (${paused} paused)` : ''}`;
  return when ? `${head}  ·  ${when}` : head;
}

export function hotkeySummary(hotkey: string | undefined, asks: boolean): string {
  if (!hotkey) return 'no keys yet';
  return asks ? `${hotkey}  ·  asks first` : hotkey;
}

export function menuSummary(entries: number): string {
  return entries ? count(entries, 'entry', 'entries') : 'empty';
}

export function itemsSummary(items: Items): string {
  const parts = [firstLine(items.command) || '(no command yet)'];
  if (items.refresh) parts.push(`every ${durationText(items.refresh)}`);
  if (items.refreshOnOpen) parts.push('on open');
  return parts.join('  ·  ');
}
