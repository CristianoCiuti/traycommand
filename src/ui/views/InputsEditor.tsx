import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, GripVertical, Plus, Trash2 } from 'lucide-preact';
import type { Input } from '../../shared/config';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Field, Switch, moveItem, useReorder } from '../components/ui';
import { VarField } from '../components/VarField';

type Option = NonNullable<Input['options']>[number];
const optionValue = (o: Option) => (typeof o === 'string' ? o : o.value);
const optionLabel = (o: Option) => (typeof o === 'string' ? '' : o.label && o.label !== o.value ? o.label : '');
/** The shortest form of a choice: the value alone when the text shown is the same. */
const makeOption = (value: string, label: string): Option => (label && label !== value ? { value, label } : value);

/** The choices of a select, one row each: value, text shown, handle to reorder, remove. Enter adds the next one. */
function OptionsList(props: { options: Option[]; onChange: (options: Option[]) => void; testId: string }) {
  const list = props.options;
  const [focus, setFocus] = useState<number>();
  const root = useRef<HTMLDivElement>(null);
  const reorder = useReorder((from, to) => props.onChange(moveItem(list, from, to)));
  useLayoutEffect(() => {
    if (focus === undefined) return;
    root.current?.querySelector<HTMLInputElement>(`[data-testid="${props.testId}-${focus}-value"]`)?.focus();
    setFocus(undefined);
  }, [focus, list.length]);
  const set = (j: number, value: string, label: string) => props.onChange(list.map((o, k) => (k === j ? makeOption(value, label) : o)));
  const add = (at: number) => {
    props.onChange([...list.slice(0, at), '', ...list.slice(at)]);
    setFocus(at);
  };
  const onKey = (e: KeyboardEvent, j: number) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    add(j + 1);
  };
  return (
    <div class="options-list" ref={root} data-testid={props.testId}>
      {list.map((o, j) => (
        <div class={`option-row sortable${reorder.over === j ? ' drag-over' : ''}`} {...reorder.slot(j)}>
          <span class="handle grab" {...reorder.grip(j)}>
            <GripVertical size={14} />
          </span>
          <input
            class={`input mono${optionValue(o) ? '' : ' invalid'}`}
            value={optionValue(o)}
            placeholder="value"
            aria-label="Value"
            onInput={(e) => set(j, (e.currentTarget as HTMLInputElement).value, optionLabel(o))}
            onKeyDown={(e) => onKey(e, j)}
            data-testid={`${props.testId}-${j}-value`}
          />
          <input
            class="input"
            value={optionLabel(o)}
            placeholder={optionValue(o) || 'text shown'}
            aria-label="Text shown"
            onInput={(e) => set(j, optionValue(o), (e.currentTarget as HTMLInputElement).value)}
            onKeyDown={(e) => onKey(e, j)}
            data-testid={`${props.testId}-${j}-label`}
          />
          <button class="btn ghost sm icon danger" onClick={() => props.onChange(list.filter((_, k) => k !== j))} aria-label="Remove choice" data-testid={`${props.testId}-${j}-remove`}>
            <Trash2 size={13} />
          </button>
        </div>
      ))}
      <div>
        <button class="btn sm" onClick={() => add(list.length)} data-testid={`${props.testId}-add`}>
          <Plus size={14} /> Add choice
        </button>
      </div>
    </div>
  );
}

const TYPES: { value: NonNullable<Input['type']>; label: string }[] = [
  { value: 'text', label: 'Text' },
  { value: 'password', label: 'Password' },
  { value: 'number', label: 'Number' },
  { value: 'select', label: 'Choice' },
  { value: 'checkbox', label: 'Yes / no' },
  { value: 'file', label: 'File' },
  { value: 'folder', label: 'Folder' },
];

function nextName(inputs: Input[]): string {
  for (let n = 1; ; n++) {
    const name = n === 1 ? 'VALUE' : `VALUE${n}`;
    if (!inputs.some((i) => i.name === name)) return name;
  }
}

/** Values asked before the action runs. Each one is ${NAME} in the script and an environment variable. */
export function InputsEditor(props: { value: Input[] | undefined; onChange: (v: Input[] | undefined) => void; script: string; onInsert: (text: string) => void; testId?: string }) {
  const inputs = props.value ?? [];
  const set = (next: Input[]) => props.onChange(next.length ? next : undefined);
  const update = (i: number, patch: Partial<Input>) => {
    const next = [...inputs];
    const merged = { ...next[i]!, ...patch } as Input;
    for (const k of Object.keys(merged) as (keyof Input)[]) if (merged[k] === undefined || merged[k] === '') delete merged[k];
    next[i] = merged;
    set(next);
  };
  // each value is a row, opened to change it: closed at first, open when just added
  const [opened, setOpened] = useState<boolean[]>([]);
  const isOpen = (i: number) => !!opened[i];
  const flip = (i: number) => setOpened(inputs.map((_, j) => (j === i ? !isOpen(j) : isOpen(j))));
  const moveTo = (from: number, to: number) => {
    set(moveItem(inputs, from, to));
    setOpened(moveItem(inputs.map((_, j) => isOpen(j)), from, to));
  };
  const move = (i: number, d: -1 | 1) => moveTo(i, i + d);
  const reorder = useReorder(moveTo);

  return (
    <div class="inputs-editor" data-testid={props.testId}>
      {inputs.map((input, i) => {
        const used = props.script.includes(`\${${input.name}}`);
        const type = input.type ?? 'text';
        return (
          <div class={`input-def sortable${isOpen(i) ? '' : ' closed'}${reorder.over === i ? ' drag-over' : ''}`} {...reorder.slot(i)} data-testid={`input-def-${i}`}>
            <div class="input-def-head">
              <span class="handle grab" {...reorder.grip(i)} data-testid={`input-grip-${i}`}>
                <GripVertical size={14} />
              </span>
              <button class="input-chev" onClick={() => flip(i)} aria-expanded={isOpen(i)} aria-label={isOpen(i) ? 'Close' : 'Open'} data-testid={`input-open-${i}`}>
                {isOpen(i) ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              </button>
              <input
                class="input mono name"
                value={input.name}
                aria-label="Name"
                onInput={(e) => update(i, { name: (e.currentTarget as HTMLInputElement).value.replace(/[^A-Za-z0-9_]/g, '_') })}
                data-testid={`input-name-${i}`}
              />
              <VarField value={input.label ?? ''} placeholder={`Label (default: ${input.name})`} ariaLabel="Label" onInput={(label) => update(i, { label: label || undefined })} style={{ flex: 1, minWidth: 0 }} />
              <select class="select type" value={type} aria-label="Type" onChange={(e) => update(i, { type: ((e.currentTarget as HTMLSelectElement).value as Input['type']) === 'text' ? undefined : ((e.currentTarget as HTMLSelectElement).value as Input['type']) })} data-testid={`input-type-${i}`}>
                {TYPES.map((t) => (
                  <option value={t.value}>{t.label}</option>
                ))}
              </select>
              <span class="input-def-acts">
                <button class={`chip-btn${used ? ' used' : ''}`} title={used ? 'Used in the script. Click to insert it again' : 'Not used in the script yet: click to insert it'} onClick={() => props.onInsert(`\${${input.name}}`)}>
                  {'${'}
                  {input.name}
                  {'}'}
                </button>
                <button class="btn ghost sm icon" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">
                  <ArrowUp size={13} />
                </button>
                <button class="btn ghost sm icon" disabled={i === inputs.length - 1} onClick={() => move(i, 1)} aria-label="Move down">
                  <ArrowDown size={13} />
                </button>
                <button
                  class="btn ghost sm icon danger"
                  onClick={() => {
                    set(inputs.filter((_, j) => j !== i));
                    setOpened(inputs.map((_, j) => isOpen(j)).filter((_, j) => j !== i));
                  }}
                  aria-label="Remove input"
                >
                  <Trash2 size={13} />
                </button>
              </span>
            </div>
            {isOpen(i) && (
            <>
            {type === 'checkbox' ? null : type === 'select' ? (
              <>
                <Field label="Choices" hint="The value given to the script, and the text shown (empty = the value). Enter adds the next one; drag the handle to change the order.">
                  <OptionsList options={input.options ?? []} onChange={(options) => update(i, { options: options.length ? options : undefined })} testId={`input-options-${i}`} />
                </Field>
                <Field label="…or choices from a script" hint="Each output line is a choice; value<TAB>text to show a different text, --- a line, # text a group title">
                  <VarField multiline code rows={2} value={input.optionsCommand ?? ''} placeholder="(none)" onInput={(v) => update(i, { optionsCommand: v || undefined })} testId={`input-options-command-${i}`} />
                </Field>
                <div class={input.optionsCommand ? 'grid3' : 'grid2'}>
                  <Field label="Default">
                    {input.optionsCommand ? (
                      // the choices of a script are known only when the form opens: the value is written
                      <input class="input" value={input.default === undefined ? '' : String(input.default)} placeholder="(the first choice)" onInput={(e) => update(i, { default: (e.currentTarget as HTMLInputElement).value || undefined })} />
                    ) : (
                      <select class="select" value={input.default === undefined ? '' : String(input.default)} onChange={(e) => update(i, { default: (e.currentTarget as HTMLSelectElement).value || undefined })} data-testid={`input-default-${i}`}>
                        <option value="">The first choice</option>
                        {(input.options ?? []).filter((o) => optionValue(o)).map((o) => (
                          <option value={optionValue(o)}>{optionLabel(o) || optionValue(o)}</option>
                        ))}
                      </select>
                    )}
                  </Field>
                  <Field label="Filter as you type" hint="The select filters its choices when you type in it">
                    <select
                      class="select"
                      value={input.search === undefined ? 'auto' : input.search ? 'on' : 'off'}
                      onChange={(e) => {
                        const v = (e.currentTarget as HTMLSelectElement).value;
                        update(i, { search: v === 'auto' ? undefined : v === 'on' });
                      }}
                      data-testid={`input-search-${i}`}
                    >
                      <option value="auto">With more than 10 choices</option>
                      <option value="on">Always</option>
                      <option value="off">Never</option>
                    </select>
                  </Field>
                  {input.optionsCommand && (
                    <Field label="Folder separator" hint="In the lines of the script, e.g. a backslash">
                      <input class="input mono" value={input.folders ?? ''} placeholder="(no folders)" onInput={(e) => update(i, { folders: (e.currentTarget as HTMLInputElement).value || undefined })} data-testid={`input-folders-${i}`} />
                    </Field>
                  )}
                </div>
              </>
            ) : (
              <div class={type === 'password' ? 'grid2' : 'grid3'}>
                {type !== 'password' && (
                  <Field label="Default">
                    <input class="input" value={input.default === undefined ? '' : String(input.default)} placeholder="(empty)" onInput={(e) => update(i, { default: (e.currentTarget as HTMLInputElement).value || undefined })} />
                  </Field>
                )}
                <Field label="Placeholder">
                  <input class="input" value={input.placeholder ?? ''} placeholder="(none)" onInput={(e) => update(i, { placeholder: (e.currentTarget as HTMLInputElement).value || undefined })} />
                </Field>
                <Field label="Format" hint="Regular expression, optional">
                  <input class="input mono" value={input.pattern ?? ''} placeholder="any" onInput={(e) => update(i, { pattern: (e.currentTarget as HTMLInputElement).value || undefined })} />
                </Field>
              </div>
            )}
            <div class="row" style={{ gap: 20 }}>
              {type === 'checkbox' && <Switch checked={input.default === true || input.default === 'true'} onChange={(v) => update(i, { default: v || undefined })} label="On by default" />}
              {type !== 'checkbox' && <Switch checked={!!input.optional} onChange={(v) => update(i, { optional: v || undefined })} label="Can be empty" />}
              {type !== 'password' && <Switch checked={input.remember !== false} onChange={(v) => update(i, { remember: v ? undefined : false })} label="Propose the last value" />}
              {type === 'password' && <span class="hint">Never remembered, hidden in the activity log</span>}
            </div>
            </>
            )}
          </div>
        );
      })}
      <div class="row" style={{ alignItems: 'center' }}>
        <button
          class="btn sm"
          onClick={() => {
            set([...inputs, { name: nextName(inputs) }]);
            setOpened([...inputs.map((_, j) => isOpen(j)), true]);
          }} data-testid={props.testId ? `${props.testId}-add` : undefined}>
          <Plus size={14} /> Ask for a value
        </button>
        <span class="hint">
          {inputs.length
            ? 'Asked in a small form before running. Use ${NAME} in the script, or the environment variable with the same name.'
            : 'Turn the action into a small form: e.g. a branch name, an environment, a file.'}
        </span>
      </div>
    </div>
  );
}
