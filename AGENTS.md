# AGENTS.md

Guidance for AI coding agents working on this repo.

## What this is

`session-board` is a Claude Code mod (a function-hook plugin) that shows every running Claude Code session in one place: who is waiting for you, what each one is doing and how far its task list (or, without one, its phase) has got. It shows no percentage or time estimate, by design. Clicking a session jumps to it. The target is the desktop Code tab (a Pane, a band above the prompt, toasts and a status-line summary).

Status: version 0.2.0, refreshed for Claude Code 2.1.353 and verified there on Windows. The user-facing description is in `README.md` and `README.zh-TW.md`.

## Layout

```
.claude-plugin/marketplace.json   marketplace listing (repo = marketplace)
plugins/session-board/
  .claude-plugin/plugin.json      manifest: userConfig, types contract
  .claude-plugin/icon.png         listing icon (1024 px square PNG)
  hooks/hooks.json                points at the hooks module
  hooks/register.tsx              the hooks module: register(on, options); every $ call lives here
  hooks/core.ts                   pure logic: file parsing, turn bookkeeping, board merge, states
  hooks/i18n.ts                   en / zh-TW strings
  types/index.d.ts                record shapes and the $.state contract
  tests/                          core.test.ts (pure logic), layout.test.ts (line cutting, nesting), plugin.test.ts (hooks against a mocked engine)
```

Each session writes its own record to `~/.claude/session-board/<sessionId>.json` and polls the files every 4 s and the desktop app every 30 s, merging three sources:

1. The desktop app's session list (`$.mcp.call('ccd_session_mgmt', 'list_sessions')`, plus `get_session` with `self` for the asking session). It decides who is on the board and gives each session's sidebar state (`needs_input`, `failed`, `working`, `unread`, `idle`), its parent, and the link that switches to it. One answer serves every session: the session that finds `~/.claude/session-board/_app.json` missing or older than 30 s asks the app and writes the list there with its own row added (the app leaves the asker out), and the others read that file instead of asking. Each waits a few seconds of its own past the 30 s, so they do not all ask at once.
2. The mod's records, which add what only the session itself knows: its task list, how its turn closed, its subagents, the phase, the latest action, a stuck turn, what it waits on. A record carries its session's app id (`appId`) and joins its app row on it; a record written before that field joins through the sessions file whose `hostSessionId` is the app id.
3. Claude Code's own `~/.claude/sessions/<pid>.json` (undocumented), for sessions the app does not list (a terminal's) and for every session when the app cannot be asked. The board falls back to the records alone when these can't be read either.

What a session records about itself, and where it comes from:

- Task list (`plan`): the `tool.call` hook applies each `mcp__ccd_turn__update_plan` call (and `TodoWrite`, for terminal sessions) the engine ran to the kept list. The list outlives the turn, since a later call may only move it on, but shows as progress (`2/5`, the step's text, one bar step per item) only while the running turn has written or moved it; any other row keeps the four-step phase.
- Wrap-up (`turn.wrap`): the `mcp__ccd_turn__wrap_up` call's recap, question, answer labels and `blocked`. A finished turn that is `blocked` shows under "needs you" with the question as its reason; a question that does not block stays with the finished rows. Both go when the next turn starts.
- Subagents (`turn.agents`): read from `$.agent.list()` on every poll, with id, parent, status and label. Agents listed before the turn began are an earlier turn's and are left out. A workflow's agents are in no list.
- Waiting (`waiting`) and `state`: `session.state` alone turns waiting on and off and names what the session waits on; `classic.PermissionRequest` only adds the tool a permission dialog asks about.

Who decides a row's waiting: the app's mark, the sessions file and the record all repeat the engine's state, so whichever changed last wins. A record that carries `state` is believed over a sessions file unless the file changed after it; the app's mark counts only while neither changed since the app was asked. A record without `state` (an earlier version's) falls back to the sessions file. The app's `needs_input` is wider than a wait (see the API rules), so a session whose record carries `state` follows that record alone, a dialog open now or a turn closed `blocked`; only a session without the mod, or with an earlier version's record, takes the mark as waiting.

How the pane draws a section: `sectionsOf` orders a child after its parent, and `groupsOf` gives each row its depth and splits the section into groups. A group is a row at the left edge with the rows under it, or a header with the rows under it: a parent that has no row in the section (it is idle and off the board, or in another section) but whose title the app lists (`parentTitle`) stands as one dim line, and all its children in the section sit together under it. The header counts as a level, shows Go on hover on desktop, and reads `title · here` with no Go when the parent is the pane's own session (`isParentSelf`). A child whose parent's title is unknown stays at the left edge with no header. A group's rows sit with no gap, groups a line apart. A row under a parent or a header is indented two cells a level, two levels at most, its title led by a dim `└`. Every line of a row is cut by a pure helper in `hooks/core.ts` (`headerLine`, `placeOf`, `workingLine`, `urgentLine`, `doneLine`, `hoverLine`, `agentLines`) to the pane's cells less the row's indent. What gives way, in order: the step text or the finished row's question, then the branch (cut, then left out), then the project name; the count and the bar never. A row that needs you has its reason on a line of its own. The session the pane belongs to is never listed or counted as needing you. The bar picture draws a step per item up to five; a longer task list is one bar lit by its share.

Every field added to a record after the first version is optional, and none changes the meaning of an older one: sessions on different versions read each other's records.

## Workflow

- Load the `plugin-authoring` skill before writing hooks code. Its `types/claude-code.d.ts` is the API reference for the running build.
- Validate after every change: `claude plugin validate plugins/session-board`.
- Test: `claude plugin test plugins/session-board` runs `plugins/session-board/tests/*.test.ts`. Keep pure logic in `hooks/core.ts` so tests call it directly.
- Commit messages follow Conventional Commits (`type(scope): summary`). Don't add `Co-Authored-By` or other attribution trailers.

## API rules learned on desktop (from claude-cache-bar, Claude Code 2.1.286)

- Never pass `$` into your own helper functions; `claude plugin validate` rejects it. Write every `$.noun.method()` call inside a hook or a closure in one. Keep shared logic in pure functions over plain data.
- Redraw through `$.state`: write a value with `update($, atom, fn)` that the render hook `read`s. `$.ui.invalidate('ui.render')` called from a `$.clock.every` timer did not redraw the band.
- Hooks that fire in bursts must not `update` one shared value: every retry loses to another writer and `update` throws after its bound. Key such data by a `StateFamily` member per id, or write with a plain `$.state.set`.
- `$.command.run` skips the calling plugin's own `command.run` hooks. A Button must run its action in `onPress`, not by running the plugin's own slash command.
- Desktop draws `Svg` (and `Box`, `Text`, `Button`, `Input`, `Select`, `Link`, `Code`, `Markdown`, `Client`), but not `Raster` or `Image`.
- `isInteractive` draws the `Svg` in a frame that paints white behind a light-scheme document. Put `:root{color-scheme:light dark}` and a transparent background in the SVG's `<style>`. Give the root `<svg>` `width="100%"` and a fixed pixel height, lay out across in percentages, keep text in pixels.
- Box offsets are whole character cells and a Pane hook only gets its width in cells (`e.props.bodyColumns`), so Boxes can't line up with an Svg's pixels.
- Indent with a Box's `paddingLeft` or a fixed `width`, in whole cells: leading spaces in a Text are narrower than a cell in the desktop's proportional font. Padding a row's own column Box leaves what a `flexGrow` spacer pushes right at the pane's edge.
- A hover applies under the nearest keyed Box, which must be visible: a keyed Box drawn `display="none"` is refused (`Box hover is scoped to a keyed Box drawn display "none"`), and the whole tree with it. Hide an unkeyed Box inside a visible keyed one. A keyed Box inside the hidden one is accepted.
- `$.ui.toast` shows bottom right on desktop, and toast and status lines are already titled with the plugin name, so don't prefix the text.
- `$.audio.play` reports success on Windows but makes no sound, and `$.audio.speak` fails. Don't rely on audio.
- `$.model.fork({ prompt })` re-sends the main thread's last request on the main model. Too expensive for periodic estimates; use `$.model.complete` with `haiku` instead.
- `$.mcp.call('ccd_session_mgmt', tool, args)` reaches the desktop app's own session tools with no permission prompt. The result has no `structuredContent`: parse `content[0].text` as JSON. `list_sessions` defaults to 20 rows and leaves out the calling session; ask `get_session` with `{ session_id: 'self' }` for it (no `pid`, no `live`).
- `list_sessions` is slow and the app answers one call at a time: 50 rows took a median 566 ms (worst 1550 ms, 20 rows about 300 ms, `get_session` about 370 ms, five calls at once 2.6 s). Share one answer between sessions through a file and ask rarely, never on the 4 s poll.
- The app's `state` is the sidebar row's mark, not the engine's state. `needs_input` is set for an approval or any question left for the user, in the session or its side chat, even while the session runs, so a turn that ended on a plain question carries it with no dialog open.
- The app's `sessionId` (`local_<uuid>`) is not `$.session.id()`. It equals `hostSessionId` in `~/.claude/sessions/<pid>.json`; a session learns its own from `get_session` `self`.
- Outside the desktop app there is no `ccd_session_mgmt` server and the call throws. Treat a throw, `isError` and unparsable text alike as "cannot say", fall back silently, and ask less often after repeated failures.
- An MCP tool's arguments are spread on the `tool.call` event (`e.items`, `e.advance`), and its answer's text is `ran.text`. `update_plan` sends the whole list as `items` (`{ content, status }`) or an increment with none: `{ advance: true }`, or `{ done: [1], start: 2 }` counted from 1. Its answer (`Plan updated: step 2 of 3 is in progress.`) is a check, not a source.
- After a turn that closed with `wrap_up`, `session.state` is `idle`, not `waiting`: only the call's `ask` and `blocked` say a finished turn asks something.
- `session.state` is raised only on a change, and again at load when busy or waiting; `$.session.info().state` reads it at any time. `waitingFor` is one of `permission prompt`, `input needed`, `dialog open`, `goal proposal`, `sandbox request`, `worker request`. `busy`, `idle` and `waiting` (with `input needed`, from `AskUserQuestion`) have been seen live.
- `$.agent.list()` shows a subagent within 3 s of its start and keeps it, `completed`, after it ends. One the main loop started has no `parentId`. A subagent's run raises `turn.start`, `turn.complete` and `tool.call` with `agentId`.
- In a test, raise `session.state` with `$.session.state({ status })` and a permission dialog with `$.classic.PermissionRequest({ tool_name })`; the test's hooks answer `agent.list` and `session.info` with `{ value }`, `session.state` with `{ status }` and `turn.complete` with `{ text }`.
- In a test, an `mcp.call` hook sees `{ server, tool, args }` and answers `{ value: { isError, content } }`; `{ deny }` makes the plugin's call throw.
- In a test, `ui.find` describes the element it found with `key`, `props` and `text`, but the elements in its `children` are plain data: `{ type, props?, hover?, children? }`, the key at `props.key`, `hover` beside `props`, no `text`.
- In `claude plugin test`, a test's hooks stand for the engine: every `$` call the plugin makes needs one. Hooks for `$` methods answer `{ value }` (or `{ deny }`); event hooks answer the event's result. `mock.clock` drives `$.clock.every`.
