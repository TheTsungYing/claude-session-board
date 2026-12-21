# claude-session-board

[繁體中文](README.zh-TW.md)

A Claude Code mod for people who run several sessions or worktrees at once. It lists every session on one board: which ones are waiting for you, what each one is doing and how far its task list got, and what has finished. Click a session to switch to it.

## Install

```
/plugin marketplace add TheTsungYing/claude-session-board
/plugin install session-board@claude-session-board
```

Type these at the prompt of a terminal session. In the desktop app, where `/plugin` does not run: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `TheTsungYing/claude-session-board`, then add **session-board**.

Install it once at user scope and the sessions of every project report to the board. Open a new session afterwards. To update, from a shell:

```
claude plugin marketplace update claude-session-board
claude plugin update session-board@claude-session-board
```

Then open a new session.

## Requirements

- Claude Code 2.1.353 or later. The mod is a function-hook plugin (an early-access API) and uses calls first measured on that build: the desktop app's session tools, the agent list and the `session.state` event.
- The desktop app's Code tab. The board, the band and the go-to action are drawn there. A terminal session shows the status line and the board, and reports its own state to the desktop board.
- Verified on Claude Code 2.1.353 on Windows only. macOS and Linux are expected to work but have not been tried.

## What you get

**The board** (`/board`, or **Board** on the band): a pane beside the chat that lists the other sessions in three sections, each headed by its name and how many it holds (`In progress 3`). The headings carry the only state colors besides a row's own reason: red for Needs you, amber for In progress, none for Finished.

<img src="docs/images/board-en.svg" alt="The board: one session that needs you with its reason, a parent heading two working sessions with their task-list progress, another working session, and one unread finished session" width="495">

<sub>Illustration with sample data, not a screenshot.</sub>

- **Needs you**: sessions waiting on an approval, a question or your input, sessions that stopped on an error, and sessions whose turn closed on a question they cannot go on without. Each shows why, in red, on a line of its own (`waiting for approval: Bash`).
- **In progress**: running sessions, with how long they have been at it and their progress. A session that shows a task-list step takes two lines; one without a task list, or stuck, adds its latest action on a third (`Edit core.ts (just now)`). A session with no new tool call for 10 minutes shows as stuck, in yellow. One whose mod stopped sending a heartbeat for 2 minutes shows as offline.
- **Finished**: each session is one line: its title, its project where the group has not named it already, and when it finished. Folded, the section lists the sessions you have not looked at yet that finished within the last 60 minutes, marked by a dot and an undimmed title. The heading's toggle (`Finished 5 · 4 unread ▸`) opens it to every finished session as one list, the group with the latest finish first: the ones you have looked at, and unread ones older than that, which keep their dot and still count as unread. Pressing **Go** on an unread one clears it there at once, and the app is asked a few seconds later whether it agrees. A finished session stays for 30 minutes, or until you look at it when the desktop app still marks it unread, and leaves when it starts again. A turn that used no tools (a quick question, a slash command) is not listed. **× Clear** removes the finished rows for every session. A turn that ended on a question that does not block shows the question on hover; on the terminal, which has no hover, on a second line.

Child sessions sit under the session that started them, indented two cells a level and led by a dim `└`, two levels at most. When the parent is not in the same section, because it is idle and off the board or listed in another section, its title stands as one dim line above its children, which sit together under it. A group names its project once, in the project's color: on that line after the title when its rows share one project, otherwise on the group's first row (on its second line while it works, after its title once it has finished). A row under it repeats the project only when it is in a different one. A parent is drawn once per section: as that dim line, or as its own row with its children under it.

Progress is the session's task list when it keeps one: `2/5` and the current step, with a bar of one step per item (up to five; a longer list is one bar lit by its share). A session without a task list shows a four-step phase instead: Explore › Build › Verify › Wrap up, read from its tool calls. There is no percentage and no time estimate.

Every project keeps one color, shared by all sessions. The branch shows on a row only when sessions of the same project on the board are on different branches; otherwise it is on the hover line. The session the pane belongs to has no row of its own, whatever it is doing: it is the one on screen. When it started sessions that are on the board, its title stands above them as their dim header, marked `here`. Terminal sessions are marked `terminal`.

Hover a session for **Go**, its latest action where the row does not already show it, the branch, lines changed, time taken, the phase steps, its running subagents and, for a finished one, its project, its question and the first line of its summary. The terminal has no hover: every working row keeps its latest action there.

**Go** switches the desktop app to that session.

**The band**: a line above the prompt about the other sessions, so you notice one needs you without opening the board. Its counts never include the session you are in.

![The band above the prompt: the session that needs you with its reason and Go, the counts of the other sessions, and Board](docs/images/band-en.svg)

<sub>Illustration with sample data, not a screenshot. The counts show in the standard and detailed settings.</sub>

- By default it shows only when another session needs you (waiting, failed or stuck), with **Go**. Two or more read `2 sessions need you`, with **Board**.
- It can show always (with a count, or `No other session is working`) or never. It can also show more: the counts, or up to four rows with their progress.

**Toasts**: when another session starts waiting for you, stops on an error, or finishes. Each session watches the others and shows its own toasts, because only the session on screen can show one.

**Status line**: one line of counts, on every surface.

```
🔴1 ❌1 🟡2 ⚠️1 🟢1 ⚪1
```

🔴 needs you · ❌ failed · 🟡 running · ⚠️ stuck · 🟢 finished · ⚪ offline. The session you are in is counted while it runs, is stuck or has finished, though the board does not list it, and is not counted as needing you or failed.

## Commands

| Command | What it does |
|---|---|
| `/board` | Opens the board |
| `/board lang [en\|zh-TW]` | Switches the language; with no language, to the other one |

## Settings

The desktop app does not show a plugin's settings rows, so the board has its own: **⚙ Settings ▸** at the bottom of the pane. A change there is stored once and reaches every session within seconds. The `userConfig` values (set at install, or in `/config` where it shows them) are the defaults; a pick on the board wins over them.

| Setting | Values | Default | |
|---|---|---|---|
| Language (`language`) | `en`, `zh-TW` | `en` | Display language |
| Show the band (`band`) | `auto` (when needed), `always`, `off` | `auto` | When the band above the prompt shows |
| Band detail (`bandDetail`) | `compact`, `standard`, `detailed` | `compact` | Who needs you; and the counts; and up to four rows with progress |
| Open the board when a session starts (`autoOpen`) | on, off | off | Opens the board in each new desktop session |
| Toast when a session finishes (`toastOnDone`) | on, off | on | Toasts for waiting and failed sessions always show |
| Stuck after (`stuckMinutes`) | 1–1440 minutes; the board offers 5, 10, 20, 30 | 10 | No new tool call for this long counts as stuck |

## How it works

The board merges three sources.

1. **The desktop app's session list.** It decides which sessions are on the board and gives each one's sidebar state, its parent and the link that switches to it. Asking the app is slow and it answers one call at a time, so one session asks every 30 seconds and shares the answer with the others through `~/.claude/session-board/_app.json`.
2. **The mod's own records.** Every session running the mod writes a small record to `~/.claude/session-board/<session id>.json`: its task list, how its last turn closed, its subagents, the phase, the latest action, whether it is waiting and on what, and a heartbeat every 30 seconds. Every 4 seconds each session reads the others' records.
3. **Claude Code's own session files** in `~/.claude/sessions/`, for sessions the app does not list (a terminal's) and for every session when the app cannot be asked. When these cannot be read either, the board shows only sessions running the mod, and says so.

The task list comes from the session's own `update_plan` calls (or `TodoWrite` in a terminal), the closing question from its `wrap_up` call. The phase comes from the main loop's tool calls: reading and searching is Explore, editing is Build, running tests, builds or linters is Verify, committing, pushing or opening a PR is Wrap up. It only moves forward within a turn.

The desktop app's session tools, the `update_plan` and `wrap_up` tools, the files in `~/.claude/sessions/` and `claude://` links have no public documentation. An update to Claude Code or the desktop app may change them. Each has a fallback: without the app's list the board reads the session files; without those it reads the records alone; without a task list it shows the phase.

## Limits

- **Alerts are toasts only.** Native notifications do not work on desktop, so you see an alert only in the session on screen, and not at all when the side panel is too narrow to show a toast. There is no sound.
- **The pane stays in the side panel.** It cannot be shown as a small floating card on this build.
- **Sessions without the mod show less.** They show only what the desktop app says about them: no progress, latest action or subagents, and a finished entry only while the app marks them unread. The app marks a session as needing input for any question left for you, even one you have already seen, so such a session may sit under Needs you when it is not waiting.
- **Terminal sessions cannot be jumped to.** They report their state and appear on the desktop board, but **Go** is not offered. `claude -p` runs do not show.
- **Some changes show up late.** Waiting and running follow within about 4 seconds. Unread, failed and the parent–child nesting come from the app's list and can lag by 30 to 38 seconds. The exception is an unread session you go to with **Go**: it clears in that pane at once and in the other sessions' panes about ten seconds later.
- **A workflow's agents are not shown.** Only subagents from the agent list count.
- **No percentage, no time left.** Estimates tried during development were too far off to be useful.
- **Undocumented internals.** See the end of How it works: an update may degrade the board to its fallbacks.

## Other plugins above the prompt

The band above the prompt is one slot shared by every plugin. session-board draws its line and stacks whatever the next plugin draws below it, so a plugin such as [cache-bar](https://github.com/TheTsungYing/claude-cache-bar) still shows. A plugin that draws there without passing the slot on, and runs first, hides this band. Set **Show the band** to **Never** if you want the slot for the other plugin alone; the board and the toasts still work.

## Uninstall

```
/plugin uninstall session-board@claude-session-board
```

Uninstalling leaves behind a few KB: the `~/.claude/session-board/` folder (one record per session, `_app.json` and `_dismissed.json`) and the mod's keys in the plugin store, `session-board_*.json` in `~/.claude/plugins/store/` (settings and project colors). Records older than a day are deleted when a session starts, but only while the mod is installed.

Windows (PowerShell):

```powershell
Remove-Item -Recurse -Force "$env:USERPROFILE\.claude\session-board"
Remove-Item -Force "$env:USERPROFILE\.claude\plugins\store\session-board_*.json"
```

macOS and Linux:

```sh
rm -rf ~/.claude/session-board
rm -f ~/.claude/plugins/store/session-board_*.json
```

## Development

Load the plugin straight from disk:

```
claude --plugin-dir ./plugins/session-board
```

The desktop app takes no flag: set `CLAUDE_CODE_PLUGIN_DIRS` to the absolute path of `plugins/session-board` (and `CLAUDE_CODE_PLUGIN_DIR_WATCH=1`) in the `env` block of `~/.claude/settings.json`, then open a new session. To see the board work, open at least two sessions.

Check and test it:

```
claude plugin validate ./plugins/session-board
claude plugin test ./plugins/session-board
```

For editor type-checking, run `/plugin-types plugins/session-board/.claude/types` inside Claude Code, then open `plugins/session-board` in your editor.

```
.claude-plugin/marketplace.json   marketplace listing
docs/images/                      README illustrations (sample data)
plugins/session-board/
  .claude-plugin/plugin.json      manifest and userConfig
  .claude-plugin/icon.png         listing icon
  hooks/register.tsx              the hooks module
  hooks/core.ts                   pure logic: records, task lists, states, the board, layout and the band
  hooks/i18n.ts                   English and Traditional Chinese strings
  types/index.d.ts                record shapes and the $.state contract
  tests/                          claude plugin test
```

See [AGENTS.md](AGENTS.md) for how the sources are merged and how the pane is laid out.

## License

[MIT](LICENSE)
