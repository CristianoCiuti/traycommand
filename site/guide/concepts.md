# Concepts

## Trays

A **tray** is one icon in the system tray. Each tray has an `id` (required), a `label` (the tooltip) and an `icon`. A tray can:

- run an **action** when clicked,
- run a different **right click** action (`rightAction`),
- open a **menu**,
- be a **toggle** with an ON/OFF state.

```json
{ "id": "terminal", "label": "Terminal", "icon": "icons/terminal.png", "action": "Start-Process wt" }
```

## Menu entries, sub menus and separators

A tray's `menu` is a list of entries. An entry has a `label` and usually an `action`; it can have its own `menu` (a sub menu, any depth) and its own `state`. A separator is `{ "separator": true }`.

```json
{
  "id": "tools",
  "label": "Tools",
  "icon": "icons/tools.png",
  "menu": [
    { "label": "Notepad", "action": "Start-Process notepad" },
    { "label": "Calculator", "action": "Start-Process calc" },
    { "separator": true },
    {
      "label": "Folders",
      "menu": [
        { "label": "Downloads", "action": "Start-Process \"$env:USERPROFILE\\Downloads\"" },
        { "label": "Temp", "action": "Start-Process $env:TEMP" }
      ]
    }
  ]
}
```

Menu entries need an `id` only when something else refers to them (composed actions, `enabledWhen`). If an entry has both a sub menu and an action, the sub menu starts with a **Run** (or **Turn off**) item.


### Entries made by a command

A sub menu can be made of the lines a command prints, instead of being written in the file: `items`. Every line is an entry, and they all run `items.action`, which gets the line as `${TC_ITEM}` (also the environment variable `TC_ITEM`).

```json
{
  "id": "apps",
  "label": "Apps",
  "items": {
    "command": "type \"%LOCALAPPDATA%\\Portal\\apps.txt\"",
    "shell": "cmd",
    "folders": "\\",
    "icon": "icons/apps/${TC_ITEM_LABEL}.png",
    "refresh": 300,
    "refreshOnOpen": { "olderThan": 10, "wait": 100 },
    "action": { "run": "Open-App.ps1 -App \"$env:TC_ITEM\"", "notify": "${TC_ITEM_LABEL}: opening" }
  }
}
```

| Line | Becomes |
| --- | --- |
| `value` | An entry: the text shown is the value. |
| `value<TAB>text` | An entry showing *text*, whose action gets *value* (to keep a ★ or a code out of the text). |
| `---` | A separator. |
| `# text` | A title, greyed out. |

- **`folders`**: with `"\\"`, the text `PRODUCTION\TOOLS\5250` is the entry *5250* in the sub menus PRODUCTION › TOOLS. The action gets `${TC_ITEM_LABEL}` (*5250*) and `${TC_ITEM_FOLDER}` (*PRODUCTION\TOOLS*).
- **`icon`**: the icon of each entry, a path with `${TC_ITEM_LABEL}`; an entry whose file is missing has no icon.
- **`inline: true`** (on the entry): the entries are shown in the menu around it, in its place, instead of in a sub menu. For example the favourite apps at the top of the tray menu.
- **When the command runs**: at start-up, when the configuration is saved, and every `refresh` seconds, always in the background. Opening the menu never waits for it: it shows the last list. With `refreshOnOpen`, opening the menu from the tray also runs it again (only if the list is older than `olderThan` seconds), and the menu waits for the new list at most `wait` milliseconds (less if the command ends sooner), then opens with the last list anyway. Without `wait`, it never waits.
- A command that fails is written in the **Activity**; the sub menu shows *list not available* until a run works (the last good list is kept).
- The entries are also in the **launcher** (*Apps › PRODUCTION › TOOLS › 5250*), and while one runs it shows *…* and the orange badge, like the others.

In the editor: the **Entries from a command** card, with **Test command** to see the list as it will be.

## Actions

An action is a script run by a shell. The short form is just the script:

```json
"action": "Start-Process notepad"
```

The long form adds options:

```json
"action": {
  "run": "npm run build",
  "shell": "cmd",
  "cwd": "projects/web",
  "env": { "NODE_ENV": "production" },
  "timeout": 300,
  "notify": "Build finished",
  "confirm": "Rebuild the site?",
  "terminal": false
}
```

The shell is PowerShell on Windows and your login shell (`$SHELL`, otherwise bash) elsewhere, unless you change `settings.shell` or set `shell` on the action. Errors (exit code ≠ 0, timeout) are always notified; success only when `notify` is set. Every run is recorded on the [Activity page](./editor#activity).

### Clicking a notification

A notification can run another entry when it is clicked. Give `notify` a `click` with the id of the entry (`"id"` does what a click on it does, `"id:on"`, `"id:off"` or `"id:right"` choose), and `notifyError` for failures:

```json
"action": {
  "run": "logon.cmd",
  "shell": "cmd",
  "notify": { "text": "VDI ready: click to show it", "click": "vdi:on" },
  "notifyError": { "click": "vdi_logs" }
}
```

A failure notification shows `Failed: <reason>` (or `notifyError.text`) and the last 3 lines of the output, so a script that prints the reason last is explained in the notification itself. Without `notifyError.click`, clicking a failure opens the activity log. In the editor: **Options** of the action, **Clicking the notification runs** and **Clicking an error notification runs**.

All options are listed in the [reference](../reference/#actions).

## Toggles (state)

Adding a `state` turns an entry into a **toggle**. TrayCommand runs the `check` script every `interval` seconds and decides ON or OFF:

1. Exit code ≠ 0 → **OFF**.
2. Output matches the `off` regular expression → **OFF** (tested first).
3. `on` is set → **ON** only if the output matches it, otherwise **OFF**.
4. No patterns → **ON**.

A toggle runs `action` when clicked while OFF and `offAction` when clicked while ON. After an action, the state is checked again (700 ms later by default).

### Faster check marks

By default the check mark (or the ON/OFF icon) changes only when the check after the action has run. Two options of `state` make it quicker:

- `"optimistic": true` shows the new state as soon as the action succeeds: ON after `action`, OFF after `offAction`. The check still runs and corrects it if the action did not really change anything. Use it when the actions are fast and reliable (a flag file, a setting); it needs both `action` and `offAction`.
- `"recheckDelay"` is how many milliseconds to wait before that check: `0` checks at once, a few hundred when the real state takes a moment to follow (a service starting, an agent that writes a value).

```json
"state": { "check": "if exist \"%TEMP%\\quiet.flag\" (echo yes) else (echo no)", "shell": "cmd", "on": "^yes$", "optimistic": true, "recheckDelay": 0 }
```

In the editor: **Show the new state at once** and **Check after an action (ms)**.

```json
{
  "id": "vpn",
  "label": "VPN",
  "icon": "icons/vpn_on.png",
  "state": {
    "check": "(Get-VpnConnection -Name Office).ConnectionStatus",
    "on": "^Connected",
    "interval": 10,
    "iconOff": "icons/vpn_off.png",
    "notify": { "on": "VPN connected", "off": "VPN disconnected" }
  },
  "action": "rasdial Office",
  "offAction": "rasdial Office /disconnect"
}
```

The tray icon switches between `icon` (ON) and `state.iconOff` (OFF). In menus, a toggle without an icon is shown with a check mark.

The text can follow the state too: `state.labelOff` is shown instead of `label` while OFF, in the menu, the tooltip of the tray and the launcher. An entry with a `state` and no `action` is a **title** that tells the state, greyed out and not clickable:

```json
{
  "label": "VDI started and running",
  "icon": "icons/status_on.png",
  "state": { "check": "...", "on": "visible|hidden", "interval": 2, "iconOff": "icons/status_off.png", "labelOff": "VDI not started" }
}
```

::: tip
Use the **Test** button of the state check in the editor: it shows the output and the ON/OFF result computed with your patterns.
:::

## Right click

`rightAction` (trays only) runs on right click. Without it, right click opens the menu. On Linux it appears as an extra menu item, see [platforms](./platforms).

## Hidden vs disabled

| | `hidden: true` | `disabled: true` |
| --- | --- | --- |
| Shown | No | Yes, greyed out |
| Clickable | — | No |
| State checks | Paused | Paused |
| Applies to children | Yes | Yes |

Both keep the entry in the file, so you can bring it back later. Hidden trays can also be shown again from **Show trays** in the TrayCommand menu.

## Enabled when

`enabledWhen` makes an entry clickable only while another toggle is ON (`"id"`) or OFF (`"!id"`):

```json
{ "label": "Stop server", "enabledWhen": "server", "action": "nginx -s stop" }
```

To depend on several toggles, combine them: `{ "all": [...] }` while all of them hold (and), `{ "any": [...] }` while at least one does (or). A group can hold other groups:

```json
{ "label": "Deploy", "enabledWhen": { "all": ["vpn", { "any": ["proxy", "!office"] }] }, "action": "./deploy.ps1" }
```

Here **Deploy** is clickable while the VPN is ON and either the proxy is ON or the office network is OFF. In the editor, the **Enabled when** card builds the same thing: choose **All (and)** or **Any (or)**, add toggles (each **is ON** or **is OFF**) and groups, and read the result in words underneath. Entries that are not clickable say why in the launcher, in the same words.

An entry is also not clickable while its own action is still running, together with everything it runs (`before`, `parallel`, `after`): it shows *running* until the last one ends. Meanwhile its icon, in the tray and in the menu, carries an **orange dot** in the bottom-right corner, over the icon of ON or of OFF; the tooltip says *running…* and the menu entry ends with *…*. The dot can be turned off in **Settings → General → Badge while running** (`settings.busyBadge`).

## Composing actions

Every action can run the actions of other entries with `before`, `parallel` and `after`. Each item is a reference:

| Reference | Runs |
| --- | --- |
| `"id"` | The same kind of action of entry `id`: from an `action`, its `action`; from an `offAction`, its `offAction`. From a `rightAction` it runs `action`. |
| `"id:on"` | The `action` of `id`. |
| `"id:off"` | The `offAction` of `id`. |
| `"id:right"` | The `rightAction` of `id`. |

Order: `before` (one after the other) → own script together with all `parallel` → `after` (one after the other). Loops are detected and skipped.

Example: a **Proxy** toggle that also switches the Git and npm proxy toggles in its menu, at the same time:

```json
{
  "id": "proxy",
  "label": "Proxy",
  "state": { "check": "...", "on": "1" },
  "action": { "run": "...turn on...", "parallel": ["git_proxy", "npm_proxy"] },
  "offAction": { "run": "...turn off...", "parallel": ["git_proxy", "npm_proxy"] },
  "menu": [
    { "id": "git_proxy", "label": "Git proxy", "state": { "check": "..." }, "action": "...", "offAction": "..." },
    { "id": "npm_proxy", "label": "npm proxy", "state": { "check": "..." }, "action": "...", "offAction": "..." }
  ]
}
```

Turning **Proxy** on runs the `action` of both children; turning it off runs their `offAction`. The complete version is in the [recipes](../recipes/#system-proxy-with-git-and-npm).

### Run after only on some results

An item of `after` can depend on how the script ended. Write it as an object:

| Item | Runs the entry |
| --- | --- |
| `"id"` or `{ "run": "id" }` | Always, as before. |
| `{ "run": "id", "when": "success" }` | Only if the script succeeds: exit code 0, not timed out, not stopped. |
| `{ "run": "id", "when": "failed" }` | Only if it fails. |
| `{ "run": "id", "exitCodes": [3, 4] }` | Only if it ends with one of these exit codes (instead of `when`). |

`run` takes the same references as above (`"id:on"`…). An item not run is listed in the **Activity** as *Skipped*, with the reason (*Not run: "Open VDI" ended with exit code 1*). The entry clicked shows *running* until the whole chain ends, and a second click meanwhile is refused.

An exit code listed in `exitCodes` is a **way on, not an error**: the script can exit 3 to say "not open yet, go on with the portal" without an error notification (nor `notifyError`, nor the success `notify`, which is for exit code 0). The **Activity** shows it green, *Exit 3 ↪*, with where it went (*Exit code 3: goes on with "Open from the portal"*). Exit codes not listed, a time-out or a stop are still errors, and so is a failure handled by `"when": "failed"`. The entry run after a click still asks its own `confirm`; after a schedule it does not.

```json
{
  "id": "vdi_open",
  "label": "Open the VDI",
  "action": {
    "run": "...open it from the portal, exit 0 when it worked...",
    "after": [
      { "run": "vdi_ready", "when": "success" },
      { "run": "vdi_cleanup", "when": "failed" }
    ]
  }
}
```

In the editor: **Options** of the action → **Run after**. Each row has the entry, which of its actions, and when it runs: *always*, *only if the script succeeds*, *only if the script fails* or *only with exit codes…*.

## Variables

Define values once in `variables` and use them as `${NAME}` in scripts, labels, icons, paths, `env`, `confirm` and `notify` texts:

```json
"variables": { "WS": "C:/work/workspaces", "EDITOR": "code" }
```

```json
{ "label": "Web app", "action": "${EDITOR} \"${WS}/web.code-workspace\"" }
```

Built in:

| Variable | Value |
| --- | --- |
| `${env:NAME}` | The environment variable `NAME` (empty if not set). |
| `${configDir}` | The folder of the configuration file. |

Variables can use other variables. Unknown names are left as they are, so shell syntax like `${HOME}` in a bash script still works.

Every tray sees the same variables; the values an action asks (and the file of a folder watch) come first inside that action. Passwords and tokens go in **secrets**: used the same way, but kept encrypted on this PC instead of in the file. The **Variables** page of the editor lists them, shows where each one is used and renames it there too; while you edit a text, the variables it can use are offered as chips. See [variables and secrets](./variables).

## Values asked before running

An action can ask for values in a small form before it runs (`inputs`): text, choices (also produced by a script), yes/no, files, folders, passwords. They are used as `${NAME}` and as environment variables. See [asking for values](./inputs).

## Shortcuts, launcher and schedules

- Any entry can have a global keyboard **shortcut** (`hotkey`), and the **launcher** (<kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Space</kbd>) runs any entry by typing part of its name. See [launcher and shortcuts](./launcher).
- **Schedules** run an entry at set times, at an interval, when TrayCommand starts or when files appear in a folder, optionally only in a time window. See [schedules](./schedules).

Hidden entries can still be run from the launcher, their shortcut and their schedules; disabled entries cannot.

## Relative paths

`icon`, `state.iconOff` and `cwd` can be relative: they are resolved from the **folder of the configuration file**. Scripts run in that folder too, unless `cwd` says otherwise. Keep icons next to the configuration file and the whole folder can move or sync between PCs.

## How a click is decided

| Entry has | Left click | Right click (trays) |
| --- | --- | --- |
| `action`, no `state` | Runs `action` | `rightAction`, else opens the menu |
| `state` and is OFF | Runs `action` | `rightAction`, else opens the menu |
| `state` and is ON, with `offAction` | Runs `offAction` | `rightAction`, else opens the menu |
| `state` and is ON, no `offAction` | Runs `action` | `rightAction`, else opens the menu |
| No `action` | Opens the menu | `rightAction`, else opens the menu |
| Disabled, `enabledWhen` not met, or still running | Tray: opens the menu. Menu entry: greyed out | Opens the menu |

Clicking an entry whose action is still running shows a "still running" notification instead of starting it twice.
