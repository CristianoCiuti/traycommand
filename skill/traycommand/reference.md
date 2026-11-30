# TrayCommand configuration reference (format version 2)

JSON Schema: https://cristianociuti.github.io/traycommand/schema/v2/config.schema.json

```json
{
  "$schema": "https://cristianociuti.github.io/traycommand/schema/v2/config.schema.json",
  "version": 2,
  "settings": {},
  "variables": {},
  "trays": []
}
```

Optional: `"secrets": ["NAME", …]` (see below).

`version` must be `2`. Unknown properties anywhere are errors. JSON comments are not allowed.

## settings

| Name | Type | Default | Meaning |
| --- | --- | --- | --- |
| `shell` | shell | `powershell` on Windows, `$SHELL` (or bash) elsewhere | Default shell for actions and checks. |
| `theme` | `"system"` \| `"light"` \| `"dark"` | `"system"` | Light or dark, for the editor and the launcher. |
| `style` | `"aurora"` \| `"terminal"` \| `"brutal"` \| `"neon"` | `"aurora"` | Look of the editor, the launcher and the app icon (Aurora, Phosphor, Brutal, Neon HUD). Change it only when the user asks. |
| `appMenu` | string | `"own"` | `"own"` = TrayCommand has its own icon; otherwise the `id` of a tray whose menu gets the TrayCommand sub menu. |
| `notifyOnStartup` | boolean | `false` | Notification when TrayCommand starts hidden. |
| `checkUpdates` | boolean | `true` | Check for new versions. |
| `autostart` | boolean | `false` | Start at login. |
| `allowAdminCommands` | boolean | `false` | Required for actions with `"admin": true`. |
| `launcherHotkey` | string | `"Ctrl+Alt+Space"` | Global shortcut of the launcher (search and run any entry). `""` = none. |
| `busyBadge` | boolean | `true` | Orange dot on the icon of a tray / menu entry while it runs (whole before/parallel/after chain); drawn automatically, no icon to configure. |
| `skillUpdates` | `"auto"` \| `"ask"` | `"auto"` | Update this AI skill automatically or ask first. |

Do not change settings unless the user explicitly asks. In particular never turn on `allowAdminCommands` on your own: tell the user to do it.

## variables

`{ "NAME": "value" }`, names with letters, digits, `_`. Use `${NAME}` in scripts, labels, icon paths, `cwd`, `env` values, `confirm` and `notify` texts. Values may use other variables. Built in: `${env:NAME}` (environment variable, empty if unset) and `${configDir}` (folder of the configuration file). Unknown `${…}` are left untouched, so `${HOME}` still reaches bash (`--validate` lists them as warnings: check they are meant for the shell). Also usable in `state.check`, state notifications, `hotkeyConfirm` texts, input `label` / `optionsCommand`, `watch.path`, schedule `if`, alert `title` / `text` / button labels. Variables are global (every tray); inside an action its `inputs` and, for runs started by a folder watch, `TC_FILE`… take precedence.

## secrets

`["NAME", …]`: names of secret variables (passwords, tokens). Used as `${NAME}` like variables, but the **values are never in the file**: the user types them on the Variables page of the editor and they are kept encrypted on that PC. Never write a password or token into `variables` or a script: add its name to `secrets` and tell the user to set the value in TrayCommand → Variables. A name cannot be in both `variables` and `secrets`. To hand a secret to a script safely, map it in the action `env` (`"env": { "API_TOKEN": "${API_TOKEN}" }`) and read `$env:API_TOKEN` / `"$API_TOKEN"` in the script, rather than writing `${API_TOKEN}` in `run`.

## trays (array, display order)

| Property | Type | Meaning |
| --- | --- | --- |
| `id` | string | **Required.** Unique in the whole file. Letters, digits, `_`, `-`, `.`. |
| `label` | string | **Required.** Tooltip. |
| `icon` | string | Image file (png, ico, jpg), relative to the config folder. Default: TrayCommand logo. |
| `hidden` | boolean | Not shown, kept in the file. Checks paused. |
| `disabled` | boolean | Not clickable (click opens the menu). Checks paused. |
| `enabledWhen` | string or object | Clickable only while entry `id` is ON (`"id"`) or OFF (`"!id"`); `{ "all": [c, ...] }` = all conditions (and), `{ "any": [c, ...] }` = at least one (or); conditions are `"id"`, `"!id"` or nested groups, e.g. `{ "all": ["vpn", { "any": ["proxy", "!office"] }] }`. |
| `action` | action | Left click (click while OFF for toggles). Without it left click opens the menu. |
| `offAction` | action | Toggles only: click while ON. |
| `rightAction` | action | Right click. Without it right click opens the menu. |
| `state` | state | Makes it a toggle. |
| `hotkey` | shortcut | Global keyboard shortcut = click. Without `action`: opens the launcher on the menu. |
| `hotkeyConfirm` | `true` \| `{ "text"?, "button"? }` | Shortcut only: ask first (Enter runs, Esc cancels). Defaults: "Run “<label>”?" / "Run" ("Turn on/off" for toggles); `text` allows `${VAR}`. Default: no confirmation. Clicks, launcher, schedules never ask it. |
| `schedules` | array of schedule | Automatic runs. |
| `menu` | array of entries / separators | The menu. |
| `items` | object | The menu made of the lines of a command instead (see *items* below). |

## menu entries

Same properties as a tray except: `id` optional (needed only when referenced), no `rightAction`, `label` is the menu text, `menu` makes a sub menu (any depth). An entry with neither `action` nor `menu` is a greyed-out title. An entry with both `action` and `menu` gets **Run** / **Turn off** at the top of its sub menu. A toggle entry without an icon shows a check mark.

Separator: `{ "separator": true }` (leading, trailing and repeated separators are dropped).

## action

A string (the script) or an object:

| Property | Type | Default | Meaning |
| --- | --- | --- | --- |
| `run` | string | — | **Required.** The script; multi-line with `\n`. |
| `shell` | shell | `settings.shell` | Shell for this action. |
| `cwd` | string | config folder | Working directory (relative to the config folder). |
| `env` | object | — | Extra environment variables. |
| `timeout` | integer | none | Kill after N seconds (reported as an error). |
| `notify` | boolean \| string \| `{ "text"?, "click"? }` | `false` | Notification on success (`true` = "Done"). With `click`, clicking the notification runs that entry: `"id"` = what a click on it does, `"id:on"` / `"id:off"` / `"id:right"` forces one (checked like `before`). Errors are always notified. |
| `notifyError` | `{ "text"?, "click"? }` | — | Failure notification: `text` replaces "Failed: <reason>" (the last 3 output lines follow, so print the reason last); `click` runs an entry (default: opens the activity log). |
| `confirm` | string \| `{ "text", "button"? }` | — | Ask first in a TrayCommand window (Enter runs, Esc cancels). String = the question with a "Run" button; the object sets the button text too (e.g. `{ "text": "Restart the VDI?", "button": "Restart" }`). `${VAR}` and input values allowed. Scheduled runs skip it. |
| `terminal` | boolean | `false` | Run in a visible terminal that stays open. |
| `admin` | boolean | `false` | Run elevated (UAC prompt each time). Needs `settings.allowAdminCommands`. |
| `before` | refs | — | Actions of other entries to run first, in order. |
| `parallel` | refs | — | Actions of other entries to run at the same time. |
| `after` | refs or `{ "run", "when"? }` / `{ "run", "exitCodes" }` | — | Actions of other entries to run afterwards, in order. A plain ref always runs. `{ "run": "id", "when": "success" }` only if the script succeeds (exit 0, not timed out or stopped), `"failed"` only if it fails, `"always"` = default; `{ "run": "id", "exitCodes": [3] }` only with those exit codes (not together with `when`); an exit code listed there is a way on, not an error: no error notification, no `notifyError`, no success `notify`, *Exit 3 ↪* in the Activity (`when: "failed"` keeps failures errors). Each item looks at the script's result on its own. Items not run appear as *Skipped* in the Activity. The entry stays busy (running, second click refused) until the last item ends. |
| `inputs` | array of input | — | Values asked in a form before running (see below). |

A ref is `"id"` (same kind: on→on, off→off, right→on), `"id:on"`, `"id:off"` or `"id:right"`. Unknown ids are errors. Success = exit code 0 within the timeout. While an action runs the entry is busy and cannot be clicked again.

## state

| Property | Type | Default | Meaning |
| --- | --- | --- | --- |
| `check` | string | — | **Required.** Script that reports the state. |
| `shell` | shell | `settings.shell` | Shell for the check. |
| `on` | string | — | Regex: output matching means ON. |
| `off` | string | — | Regex: output matching means OFF (tested first). |
| `interval` | integer ≥ 2 | `60` | Seconds between checks. |
| `iconOff` | string | — | Icon while OFF (`icon` is used while ON). |
| `labelOff` | string | — | Text instead of `label` while OFF (menu, tray tooltip, launcher). An entry with `state` and no `action` = a greyed, non-clickable title that tells the state, e.g. `"label": "VDI running"`, `"state": { …, "labelOff": "VDI not started" }`. |
| `recheckDelay` | integer ms 0–60000 | `700` | Wait after an action of the entry before checking again; `0` = at once. |
| `optimistic` | boolean | `false` | Show ON after `action` / OFF after `offAction` as soon as it exits 0, then the check corrects it if wrong. Needs `action` and `offAction`. |
| `notify` | `{ "on"?, "off"? }` | — | Notification when it turns ON / OFF (`true` or a text). |

Evaluation: exit code ≠ 0 → OFF; output matches `off` → OFF; `on` set → ON if output matches, else OFF; otherwise ON. Regexes are JavaScript, multi-line (`^`/`$` per line). A check is killed after `max(interval, 30)` s. The state is re-checked after the entry's action (after `recheckDelay`, default 700 ms). For fast, reliable actions (a flag file, a setting) use `"optimistic": true, "recheckDelay": 0` so the check mark changes on click; when the real state takes a moment to follow (a service, an agent writing a value), keep `optimistic` off and set `recheckDelay` to about that time. No `admin` for checks.

## inputs (of an action)

Asked in a small keyboard-driven form before the action runs (from a click, the launcher, a shortcut, `--run`). Each value is `${NAME}` in `run` / `cwd` / `env` / `confirm` / `notify` **and** an environment variable `NAME` (prefer `$env:NAME` / `"$NAME"` in scripts for free text: quotes or spaces in the value cannot break the script). Inputs of composed actions (`before` / `parallel` / `after`) are asked together, once per name.

| Property | Type | Default | Meaning |
| --- | --- | --- | --- |
| `name` | string | — | **Required.** `[A-Za-z_][A-Za-z0-9_]*`, unique in the action. |
| `label` | string | name | Field label. |
| `type` | `"text"` \| `"password"` \| `"number"` \| `"select"` \| `"checkbox"` \| `"file"` \| `"folder"` | `"text"` | `checkbox` gives `"true"`/`"false"`; `password` is never stored and masked in logs. |
| `default` | string \| number \| boolean | — | Proposed the first time. |
| `placeholder` | string | — | Hint in the empty field. |
| `options` | array of string or `{ "value", "label"? }` | — | Choices of a `select`. |
| `optionsCommand` | string | — | Script whose output lines are the `select` choices (e.g. `git branch --format=%(refname:short)`); `value<TAB>text`, `---`, `# group title` allowed. |
| `folders` | string | — | With `optionsCommand`: folder separator in the text (choices grouped by folder). |
| `search` | boolean | > 10 choices | The select filters as you type (looks like a normal select until typed in or opened). |
| `optional` | boolean | `false` | Allow empty. |
| `pattern` | string | — | Regex the whole value must match. |
| `remember` | boolean | `true` | Propose the last value used. |

A `select` needs `options` or `optionsCommand`.

### items (entries made by a command)

On a menu entry or a tray, instead of `menu`: `"items": { "command", "action", "shell"?, "timeout"? (30), "refresh"? (s ≥ 5, background), "refreshOnOpen"? { "olderThan"? s, "wait"? ms }, "folders"?, "icon"? }`. Each output line is an entry: `value`, `value<TAB>text`, `---` separator, `# text` greyed title. `action` runs with `${TC_ITEM}` (value), `${TC_ITEM_LABEL}` (text), `${TC_ITEM_FOLDER}` (folders), also env vars. `folders: "\\"` → sub menus per folder. `icon` = path template, e.g. `"icons/apps/${TC_ITEM_LABEL}.png"` (missing → no icon). `"inline": true` on the entry puts the entries in the parent menu in its place (not on trays). The command runs at start-up, on save, every `refresh` s; opening the menu never waits unless `refreshOnOpen.wait` (ms). Failure: logged, sub menu says *list not available* (last list kept). An entry with `items` has no `menu`, `action`, `offAction`, `state`. Generated entries appear in the launcher and get the busy badge.

## schedules (of a tray or entry)

Timers and folder watches inside TrayCommand (no Task Scheduler / cron / file watcher services). Exactly one of `cron`, `every`, `startup`, `watch` per schedule.

| Property | Type | Default | Meaning |
| --- | --- | --- | --- |
| `cron` | string | — | 5 fields `minute hour day month weekday`, local time; `*`, `1-5`, `1,3`, `*/15`, names `MON-FRI`, macros `@daily` `@hourly` `@weekly` `@monthly` `@yearly` `@weekdays`. |
| `every` | string | — | `"30s"`, `"15m"`, `"2h"`, `"1d"`, `"1h30m"`; minimum 5 s; counted from app start. |
| `startup` | `true` | — | Once when TrayCommand starts. |
| `watch` | object | — | Folder watch, see below. |
| `between` | string | — | Time window `"HH:MM-HH:MM"` local (`"22:00-06:00"` crosses midnight; `24:00` = end of day). Outside it runs and file events are skipped. Works with every kind. |
| `days` | string | — | Days of the window, cron weekday syntax: `"mon-fri"`, `"sat,sun"`. Alone = whole days. |
| `if` | string \| `{check, on?, off?, shell?, timeout?}` | — | Check run first; the schedule goes on only if it passes (exit 0, output matches `on`, not `off`). Gets the run values (TC_FILE…) as env and `${}`. Negative = silent; a check that cannot start is logged. |
| `alert` | object | — | Ask before running, see below. |
| `run` | `"click"` \| `"on"` \| `"off"` \| `"right"` | `"click"` | `"on"`/`"off"` turn a toggle on/off only when needed (`"off"` needs `offAction`, `"right"` needs `rightAction`). |
| `values` | object | — | Values for the action inputs. Scheduled runs never ask and skip `confirm`: required inputs need a value here or a `default`. |
| `disabled` | boolean | `false` | Keep without running. |

Schedules do not run while the entry (or a parent) is `disabled`; `hidden` entries still run. A run is skipped while the previous one is going (file watch runs queue instead). Missed runs (PC off/asleep) are not recovered.

`alert` object (instead of running directly, show a message with buttons):

| Property | Type | Default | Meaning |
| --- | --- | --- | --- |
| `style` | `"window"` \| `"notification"` | `"window"` | Window over all others (keyboard: ←→, 1-4, Enter, Esc) or OS notification whose click shows the window. |
| `title` / `text` | string | entry label / — | `${VALUES}` allowed (`${TC_FILE_NAME}`). |
| `choices` | array (max 4) | — | `{ "label": "...", "run": "self" }` (what the schedule runs), `{ "label", "run": "<id>[:on|off|right]" }` or `{ "label", "action": <action> }`. Exactly one of run/action; unique labels. No choices = information only (OK). |
| `timeout` | string | — | `"5s"`…`"1d"`: close if unanswered. |
| `default` | string | — | Label of the choice run at timeout (unattended: never asks). |
| `click` | string | — | `style: "notification"` only: label of the choice run directly by a click on the notification (no window with the buttons). |

A chosen action gets the event values and, being chosen by a person, can ask its `inputs` and `confirm`; it waits for a run of the entry still going. `"self"` is decided at answer time (hidden when there is nothing to run). Timed schedules: while a window alert is open, new runs are skipped; a newer notification replaces the older one. Folder watches: one alert per file, queued, never blocking the next files. With alert, the entry's own action is needed only if a choice uses `"self"`. Buttons pointing to an action the target lacks get a warning.

`watch` object:

| Property | Type | Default | Meaning |
| --- | --- | --- | --- |
| `path` | string | — | Folder (`${VAR}` ok, relative = from the config folder). Missing folders are retried every few seconds. |
| `files` | string \| string[] | every file | Globs `*.txt`, `*.{csv,xlsx}`, `report-??.pdf`, `[!~]*.docx`; comma separated or a list; with `/` matches the path inside the folder (`in/**/*.log`). Case-insensitive on Windows/macOS. |
| `events` | (`"add"` \| `"change"` \| `"remove"`)[] | `["add"]` | add = appears (created/copied/moved in), change = modified, remove = disappears. |
| `subfolders` | boolean | `false` | Watch sub folders. |
| `existing` | boolean | `false` | Also run for matching files already there when the watch starts (app start, schedule saved, time window opens). |
| `batch` | boolean | `false` | One run per burst (all files in `TC_FILES`) instead of one per file. |
| `settle` | string | `"2s"` | Quiet time before running (files fully written). |

The run gets env vars (and `${...}`): `TC_FILE` (full path), `TC_FILE_NAME`, `TC_FILE_DIR`, `TC_EVENT` (`add`/`change`/`remove`/`mixed`), `TC_FILES` (newline separated), `TC_WATCH_DIR`. Prefer `"$env:TC_FILE"` (PowerShell) / `"$TC_FILE"` (bash) over `${TC_FILE}` for paths with spaces. Runs of one entry are sequential.

## shortcuts (`hotkey`, `settings.launcherHotkey`)

Keys joined by `+`: modifiers `Ctrl`, `Alt`, `Shift`, `Win` (`Super`/`Meta`/`Cmd`), `CommandOrControl`; one key `A`-`Z`, `0`-`9`, `F1`-`F24`, `Space`, `Enter`, `Tab`, `Up`/`Down`/`Left`/`Right`, `Home`, `End`, `PageUp`, `PageDown`, `Insert`, `Delete`, `Esc`, `Plus`, punctuation, `num0`-`num9`. Needs `Ctrl`, `Alt` or `Win` unless the key is `F1`-`F24`. Each shortcut once in the file (launcher included). Avoid common system/app shortcuts (`Ctrl+C`, `Win+E`, `Alt+Tab`, `Ctrl+Alt+Del`…); prefer `Ctrl+Alt+<letter>` or `Ctrl+Alt+Shift+<letter>`.

## shell

`"powershell"` (Windows PowerShell 5.1, `-NoProfile -NonInteractive -ExecutionPolicy Bypass`, UTF-8), `"pwsh"` (PowerShell 7), `"cmd"` (`cmd.exe /d /s /c "<script>"`, script passed as written, so quoted paths with spaces work; much faster to start than PowerShell), `"bash"` / `"zsh"` (login shell, `-lc`), `"sh"` (`sh -c`), or `{ "command": "exe", "args": ["-c"] }`.

## Checks done by the validator

Unique ids; `items` not together with `menu` / `action` / `offAction` / `state`, `inline` only with `items` and not on trays; every ref in `before` / `parallel` / `after` (also `after[].run`, also in `items.action`) / `enabledWhen` (every id of its groups) exists, and no group of `enabledWhen` is empty; an `after` item has `when` or `exitCodes`, not both, and `exitCodes` has at least one integer; `on` / `off` / `pattern` are valid regexes; `settings.appMenu` is `"own"` or a tray id; shortcuts valid and unique (also against `settings.launcherHotkey`); input names unique per action, `select` with `options` or `optionsCommand`; schedules with exactly one of `cron`/`every`/`startup`/`watch`, valid expression / interval (≥ 5 s) / folder / patterns / settle (≤ 1 h) / time window, something to run; `if` with a check command and valid `on`/`off` regexes; `alert` with a text or choices, at most 4 choices with unique labels, each with exactly one of `run`/`action`, `run` = `"self"` or an existing id (`:on`/`:off`/`:right` allowed), `timeout` between 5 s and 1 day, `default` and `click` = a choice label (`click` with a window style or `hotkeyConfirm` without `hotkey`: warning).

Warnings (the file is valid, but check them): `offAction` without `state`; schedule `values` for unknown inputs; `run: "on"`/`"off"` on an entry without `state`; an alert `default` without `timeout` (never used); a button whose target has no such action (`"b:off"` on an entry without `offAction`); admin actions while `settings.allowAdminCommands` is off; icon files that do not exist.

## Command line

All print JSON and exit (they work while TrayCommand runs too; in PowerShell pipe to `| Out-String`):

| Option | Does |
| --- | --- |
| `--info` | Paths and version (see SKILL.md). |
| `--validate[=<file>]` | Validates the configuration; exit 1 when invalid. |
| `--export=<file.zip\|file.json> [--entries=id,id]` | Writes an export like **Export…**: everything, or those entries with their menus, schedules and what they need. A `.json` cannot carry icons. Output: `file`, `kind`, `trays`, `schedules`, `variables`, `settings`, `icons`. |
| `--import=<file>` | Dry run: what importing would do with the proposed choices (`entries[].status` new / identical / conflict, `decision` add / skip / replace / merge / rename with `newId`, `variables`, `settings`, `issues`). Nothing changes. |
| `--import=<file> --apply` | Imports with those choices and saves (backup kept; a running TrayCommand reloads the file). |
| `--update` | `{ current, latest, available, url, notes }`. |
| `--update=install` | Downloads, verifies and installs the new version, then TrayCommand starts (a running TrayCommand does it itself and restarts). |
