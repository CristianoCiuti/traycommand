import { useState } from 'preact/hooks';
import { CirclePlay } from 'lucide-preact';
import type { Items } from '../../shared/config';
import type { TestResult } from '../../shared/api';
import { itemTree, parseItems, type ItemNode } from '../../shared/items';
import { Field, Switch } from '../components/ui';
import { VarField } from '../components/VarField';
import { ActionEditor, ShellSelect, TestOutput } from './ActionEditor';

const number = (text: string) => (text.trim() === '' || !Number.isFinite(Number(text)) ? undefined : Number(text));

/** The entries the command printed, as they will be in the menu (folders indented). */
function Preview(props: { nodes: ItemNode<{ label: string; folder: string[] }>[]; depth?: number }) {
  return (
    <>
      {props.nodes.map((n) =>
        n.type === 'separator' ? (
          <div class="items-preview-sep" />
        ) : n.type === 'title' ? (
          <div class="items-preview-title" style={{ paddingLeft: (props.depth ?? 0) * 16 }}>
            {n.label}
          </div>
        ) : n.type === 'folder' ? (
          <>
            <div class="items-preview-folder" style={{ paddingLeft: (props.depth ?? 0) * 16 }}>
              {n.name} ›
            </div>
            <Preview nodes={n.children} depth={(props.depth ?? 0) + 1} />
          </>
        ) : (
          <div class="items-preview-item" style={{ paddingLeft: (props.depth ?? 0) * 16 }}>
            {n.item.label}
          </div>
        ),
      )}
    </>
  );
}

/** "Entries from a command": the command, when it runs again, folders and icons, and what each entry runs. */
export function ItemsEditor(props: { value: Items; onChange: (v: Items) => void; isTray: boolean; inline: boolean; onInline: (v: boolean) => void }) {
  const it = props.value;
  const [result, setResult] = useState<TestResult>();
  const [running, setRunning] = useState(false);
  const change = (patch: Partial<Items>) => {
    const next = { ...it, ...patch } as Items;
    for (const k of Object.keys(next) as (keyof Items)[]) if (next[k] === undefined) delete next[k];
    props.onChange(next);
  };
  const test = async () => {
    setRunning(true);
    try {
      setResult(await window.traycommand.test({ run: it.command, shell: it.shell, timeout: it.timeout ?? 30 }));
    } finally {
      setRunning(false);
    }
  };
  const lines = result && result.code === 0 ? parseItems(result.stdout, it.folders) : undefined;
  const count = lines?.filter((l) => l.type === 'item').length ?? 0;
  const roo = it.refreshOnOpen;

  return (
    <div class="card-body">
      <Field label="Command" hint='Prints the entries, one per line: "value", or "value<TAB>text shown"; --- a separator, # text a title'>
        <VarField multiline code value={it.command} onInput={(command) => change({ command })} placeholder='e.g. type "%LOCALAPPDATA%\Apps\apps.txt"' testId="items-command" />
      </Field>
      <div class="row" style={{ alignItems: 'center' }}>
        <button class="btn sm" onClick={test} disabled={!it.command || running} data-testid="items-test">
          <CirclePlay size={14} /> Test command
        </button>
        {lines && (
          <span class="hint" data-testid="items-count">
            {count} {count === 1 ? 'entry' : 'entries'}
          </span>
        )}
      </div>
      {lines ? (
        <div class="items-preview" data-testid="items-preview">
          <Preview nodes={itemTree(lines)} />
        </div>
      ) : (
        <TestOutput result={result} running={running} />
      )}
      <div class="grid3">
        <Field label="Shell">
          <ShellSelect value={it.shell} onChange={(shell) => change({ shell })} />
        </Field>
        <Field label="Timeout (seconds)" hint="Empty = 30">
          <input class="input" type="number" min={1} max={600} value={it.timeout ?? ''} placeholder="30" onInput={(e) => change({ timeout: number((e.currentTarget as HTMLInputElement).value) })} />
        </Field>
        <Field label="Run again every (seconds)" hint="In the background. Empty = only at start and when saved">
          <input class="input" type="number" min={5} value={it.refresh ?? ''} placeholder="(never)" onInput={(e) => change({ refresh: number((e.currentTarget as HTMLInputElement).value) })} data-testid="items-refresh" />
        </Field>
      </div>
      <Switch
        checked={!!roo}
        onChange={(v) => change({ refreshOnOpen: v ? {} : undefined })}
        label="Run again when the menu opens"
        hint="In the background, from the tray: the menu opens with the last list, or waits for the new one at most the time below"
        testId="items-refresh-on-open"
      />
      {roo && (
        <div class="grid2">
          <Field label="Only if older than (seconds)" hint="Empty = every time">
            <input class="input" type="number" min={0} value={roo.olderThan ?? ''} placeholder="0" onInput={(e) => change({ refreshOnOpen: { ...roo, olderThan: number((e.currentTarget as HTMLInputElement).value) } })} data-testid="items-older-than" />
          </Field>
          <Field label="Wait for it at most (ms)" hint="Less if the command ends sooner. Empty = never wait">
            <input class="input" type="number" min={0} max={5000} value={roo.wait ?? ''} placeholder="0" onInput={(e) => change({ refreshOnOpen: { ...roo, wait: number((e.currentTarget as HTMLInputElement).value) } })} data-testid="items-wait" />
          </Field>
        </div>
      )}
      <div class="grid2">
        <Field label="Folder separator" hint="In the text, e.g. \: each entry in sub menus of its folders">
          <input class="input mono" value={it.folders ?? ''} placeholder="(no folders)" onInput={(e) => change({ folders: (e.currentTarget as HTMLInputElement).value || undefined })} data-testid="items-folders" />
        </Field>
        <Field label="Icon of each entry" hint="A path with ${TC_ITEM_LABEL}: missing files, no icon">
          <VarField value={it.icon ?? ''} scope={{ items: true }} placeholder="e.g. icons/apps/${TC_ITEM_LABEL}.png" onInput={(icon) => change({ icon: icon || undefined })} testId="items-icon" />
        </Field>
      </div>
      {!props.isTray && (
        <Switch checked={props.inline} onChange={props.onInline} label="In the menu around it" hint="The entries take the place of this entry, instead of a sub menu" testId="items-inline" />
      )}
      <Field label="Each entry runs">
        <div class="hint" style={{ marginBottom: 6 }}>
          {'${TC_ITEM}'} is the value of the entry clicked, {'${TC_ITEM_LABEL}'} its text, {'${TC_ITEM_FOLDER}'} its folders (also environment variables)
        </div>
        <ActionEditor value={it.action} onChange={(action) => change({ action: action ?? '' })} testId="items-action" scope={{ items: true }} />
      </Field>
    </div>
  );
}
