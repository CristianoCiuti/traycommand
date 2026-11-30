import { describe, expect, it } from 'vitest';
import { actionSummary, durationText, firstLine, hotkeySummary, itemsSummary, menuSummary, scheduleSummary, stateSummary } from '../../src/shared/summary';

describe('summaries of a closed card', () => {
  it('takes the first line with text and cuts it', () => {
    expect(firstLine('\n  echo one\necho two')).toBe('echo one');
    expect(firstLine('')).toBe('');
    expect(firstLine('abcdefghij', 5)).toBe('abcd…');
  });

  it('writes durations in words', () => {
    expect(durationText(45)).toBe('45 s');
    expect(durationText(300)).toBe('5 min');
    expect(durationText(3600)).toBe('1 h');
    expect(durationText(5400)).toBe('1 h 30 min');
  });

  it('sums up an action', () => {
    expect(actionSummary(undefined)).toBe('');
    expect(actionSummary('echo hi')).toBe('echo hi');
    expect(actionSummary({ run: '' })).toBe('(no script yet)');
    expect(
      actionSummary({ run: 'run ${A}', inputs: [{ name: 'A' }], confirm: 'Sure?', before: ['x'], parallel: ['y', 'z'], after: ['w'], admin: true, terminal: true }),
    ).toBe('run ${A}  ·  1 value asked  ·  asks first  ·  runs others: before 1, together 2, after 1  ·  as administrator  ·  in a terminal');
    expect(actionSummary({ run: 'x', inputs: [{ name: 'A' }, { name: 'B' }], after: ['w'] })).toBe('x  ·  2 values asked  ·  runs others: after 1');
  });

  it('sums up a state, schedules, a shortcut, a menu and entries from a command', () => {
    expect(stateSummary({ check: 'Get-Process x', interval: 30 })).toBe('Get-Process x  ·  checked every 30 s');
    expect(stateSummary({ check: '', interval: 60 })).toBe('(no check yet)  ·  checked every 1 min');
    expect(scheduleSummary([{ startup: true }])).toBe('1 schedule');
    expect(scheduleSummary([{ startup: true }, { every: '1h', disabled: true }], 'Next run Mon 09:00')).toBe('2 schedules (1 paused)  ·  Next run Mon 09:00');
    expect(hotkeySummary(undefined, false)).toBe('no keys yet');
    expect(hotkeySummary('Ctrl+Alt+F9', false)).toBe('Ctrl+Alt+F9');
    expect(hotkeySummary('Ctrl+Alt+F9', true)).toBe('Ctrl+Alt+F9  ·  asks first');
    expect(menuSummary(0)).toBe('empty');
    expect(menuSummary(1)).toBe('1 entry');
    expect(menuSummary(3)).toBe('3 entries');
    expect(itemsSummary({ command: 'list', action: 'x' })).toBe('list');
    expect(itemsSummary({ command: '', action: 'x', refresh: 300, refreshOnOpen: { olderThan: 5 } })).toBe('(no command yet)  ·  every 5 min  ·  on open');
  });
});
