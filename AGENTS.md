# AGENTS.md

Guidance for AI coding agents working on this repo.

## What this is

`session-board` is a Claude Code mod (a function-hook plugin) that shows every running Claude Code session in one place: who is waiting for you, what each one is doing, how far along it is and roughly how long is left. Clicking a session jumps to it. The target is the desktop Code tab (a Pane and a status-line summary).

Status: the design is settled; work proceeds in batches, starting with the MVP.

## Layout

```
.claude-plugin/marketplace.json   marketplace listing (repo = marketplace)
plugins/session-board/
  .claude-plugin/plugin.json      manifest: userConfig, types contract
  hooks/hooks.json                points at the hooks module
  hooks/register.tsx              the hooks module: register(on, options); every $ call lives here
  hooks/core.ts                   pure logic: file parsing, turn bookkeeping, board merge, states
  hooks/i18n.ts                   en / zh-TW strings
  types/index.d.ts                record shapes and the $.state contract
  tests/                          core.test.ts (pure logic), plugin.test.ts (hooks against a mocked engine)
```

Each session writes its own record to `~/.claude/session-board/<sessionId>.json` and polls the files every 4 s and the desktop app every 30 s, merging three sources:

1. The desktop app's session list (`$.mcp.call('ccd_session_mgmt', 'list_sessions')`, plus `get_session` with `self` for the asking session). It decides who is on the board and gives each session's sidebar state (`needs_input`, `failed`, `working`, `unread`, `idle`), its parent, and the link that switches to it. One answer serves every session: the session that finds `~/.claude/session-board/_app.json` missing or older than 30 s asks the app and writes the list there with its own row added (the app leaves the asker out), and the others read that file instead of asking. Each waits a few seconds of its own past the 30 s, so they do not all ask at once.
2. The mod's records, which add what only the session itself knows: the phase, the latest action, a stuck turn, a dialog the moment it opens. A record carries its session's app id (`appId`) and joins its app row on it; a record written before that field joins through the sessions file whose `hostSessionId` is the app id.
3. Claude Code's own `~/.claude/sessions/<pid>.json` (undocumented), for sessions the app does not list (a terminal's) and for every session when the app cannot be asked. The board falls back to the records alone when these can't be read either.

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
- `$.ui.toast` shows bottom right on desktop, and toast and status lines are already titled with the plugin name, so don't prefix the text.
- `$.audio.play` reports success on Windows but makes no sound, and `$.audio.speak` fails. Don't rely on audio.
- `$.model.fork({ prompt })` re-sends the main thread's last request on the main model. Too expensive for periodic estimates; use `$.model.complete` with `haiku` instead.
- `$.mcp.call('ccd_session_mgmt', tool, args)` reaches the desktop app's own session tools with no permission prompt. The result has no `structuredContent`: parse `content[0].text` as JSON. `list_sessions` defaults to 20 rows and leaves out the calling session; ask `get_session` with `{ session_id: 'self' }` for it (no `pid`, no `live`).
- `list_sessions` is slow and the app answers one call at a time: 50 rows took a median 566 ms (worst 1550 ms, 20 rows about 300 ms, `get_session` about 370 ms, five calls at once 2.6 s). Share one answer between sessions through a file and ask rarely, never on the 4 s poll.
- The app's `sessionId` (`local_<uuid>`) is not `$.session.id()`. It equals `hostSessionId` in `~/.claude/sessions/<pid>.json`; a session learns its own from `get_session` `self`.
- Outside the desktop app there is no `ccd_session_mgmt` server and the call throws. Treat a throw, `isError` and unparsable text alike as "cannot say", fall back silently, and ask less often after repeated failures.
- In a test, an `mcp.call` hook sees `{ server, tool, args }` and answers `{ value: { isError, content } }`; `{ deny }` makes the plugin's call throw.
- In `claude plugin test`, a test's hooks stand for the engine: every `$` call the plugin makes needs one. Hooks for `$` methods answer `{ value }` (or `{ deny }`); event hooks answer the event's result. `mock.clock` drives `$.clock.every`.
