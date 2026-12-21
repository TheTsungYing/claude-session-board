import type {
  AgentRecord,
  AppSession,
  AppState,
  BandDetail,
  BandMode,
  BoardRow,
  Language,
  ModRecord,
  Phase,
  PlanRecord,
  PlanStep,
  RowState,
  SessionEntry,
  Settings,
  TurnRecord,
  WaitingFor,
  WrapRecord,
} from '../types'
import type { Strings } from './i18n'

export const SECOND = 1000
export const MINUTE = 60 * SECOND
export const HOUR = 60 * MINUTE

/** How often each session reads the others' files. */
export const POLL_MS = 4 * SECOND
/** How often a session writes its heartbeat. */
export const HEARTBEAT_MS = 30 * SECOND
/** No heartbeat for this long: the mod in that session stopped. */
export const OFFLINE_MS = 2 * MINUTE
/** A finished session leaves the board after this. */
export const DONE_SHOWN_MS = 30 * MINUTE
/** Files older than this are deleted at session start. */
export const STALE_FILE_MS = 24 * HOUR
/** How often the poll asks the system which processes are alive. */
export const PID_CHECK_MS = 15 * SECOND

/** The desktop app's MCP server that lists its sessions. */
export const APP_SERVER = 'ccd_session_mgmt'
/**
 * Sessions asked of the app at once, most recent first; its own default is
 * 20. A live session past the list's end still shows, from its sessions file.
 */
export const APP_LIMIT = 30
/**
 * How long an answer from the app stands before it is asked again. The app
 * answers one ask at a time and takes about half a second for 50 rows
 * (measured on 2.1.353: median 566 ms, worst 1550 ms, five at once 2.6 s),
 * so one answer is kept in APP_FILE and shared by every session rather than
 * read each poll. Records and sessions files, read each poll, override it
 * where they changed since.
 */
export const APP_POLL_MS = 30 * SECOND
/** How often a session asks the app about itself again once it knows its id there: its own record says the rest. */
export const SELF_POLL_MS = 5 * MINUTE
/**
 * Failed asks in a row up to which the app is asked again on the next poll;
 * after them only every APP_POLL_MS: no desktop app hosts the session.
 */
export const APP_FAILURES = 3
/** A source may trail an event by this much before its word counts against a newer one. */
export const LAG_MS = 10 * SECOND

/** Actions a turn keeps for the details. */
export const MAX_RECENT = 6
/** Characters of the prompt a turn keeps. */
export const MAX_TEXT = 120
/** Steps of a task list a record keeps, and characters of each. */
export const MAX_STEPS = 30
export const MAX_STEP_TEXT = 100
/** Characters a record keeps of a wrap-up's recap, its question and each answer's label. */
export const MAX_RECAP = 300
export const MAX_ASK = 160
export const MAX_LABEL = 40
/** Characters a record keeps of what a subagent says it is doing. */
export const MAX_AGENT_LABEL = 80

/** The desktop app's task-list tool, its closing tool, and the built-in list a terminal session keeps. */
export const PLAN_TOOL = 'mcp__ccd_turn__update_plan'
export const WRAP_TOOL = 'mcp__ccd_turn__wrap_up'
export const TODO_TOOL = 'TodoWrite'

/**
 * Tools that only report on the turn: they move no phase, are no action
 * worth showing, and do not make a plain answer into work.
 */
export const isReportTool = (tool: string): boolean => tool === PLAN_TOOL || tool === WRAP_TOOL || tool === TODO_TOOL

export const LANGUAGES: readonly Language[] = ['en', 'zh-TW']

/**
 * The file in the board folder that holds the app's session list as the last
 * session to ask read it, for every session to use until it is due again.
 * Like DISMISSED_FILE its name starts with `_`, so it is never read as a
 * record. The stale-file sweep may take it once it is a day old: the next
 * ask writes it anew.
 */
export const APP_FILE = '_app.json'
/** The shape APP_FILE is written in; a file of another version reads as absent. */
export const APP_FILE_VERSION = 1

/** The file in the board folder that holds when × was last pressed. */
export const DISMISSED_FILE = '_dismissed.json'
/**
 * Appended to a board file's name for the copy written before it is renamed
 * over the file. Not ending in `.json`, it is never read as a record.
 */
export const TEMP_SUFFIX = '.tmp'

/** The temporary sibling a board file is written to before the rename. */
export const tempPathOf = (path: string): string => `${path}${TEMP_SUFFIX}`

// ---- Settings

const clamp = (value: unknown, fallback: number, min: number, max: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback

/** A language as written in settings or after `/board lang`; null when it is neither. */
export const parseLanguage = (value: unknown): Language | null => {
  if (typeof value !== 'string') return null
  const v = value.trim().toLowerCase()
  if (v === 'en' || v.startsWith('eng')) return 'en'
  if (v === 'tw' || v.startsWith('zh')) return 'zh-TW'
  return null
}

export const BAND_MODES: readonly BandMode[] = ['auto', 'always', 'off']

const parseBandMode = (value: unknown): BandMode | null =>
  BAND_MODES.find(m => m === value) ?? null

export const BAND_DETAILS: readonly BandDetail[] = ['compact', 'standard', 'detailed']

const parseBandDetail = (value: unknown): BandDetail | null =>
  BAND_DETAILS.find(d => d === value) ?? null

/** The stuck thresholds the settings section offers, in minutes. */
export const STUCK_CHOICES: readonly number[] = [5, 10, 20, 30]

const bool = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback)

/** The settings `userConfig` gives: the defaults until the board's settings section changes one. */
export const readConfig = (options: Readonly<Record<string, unknown>>): Settings => ({
  language: parseLanguage(options.language) ?? 'en',
  band: parseBandMode(options.band) ?? 'auto',
  bandDetail: parseBandDetail(options.bandDetail) ?? 'compact',
  autoOpen: bool(options.autoOpen, false),
  toastOnDone: bool(options.toastOnDone, true),
  stuckMinutes: clamp(options.stuckMinutes, 10, 1, 24 * 60),
})

/**
 * The settings in effect: what the settings section stored over the
 * defaults, field by field. A language picked with `/board lang` before the
 * settings section existed is `legacyLanguage`.
 */
export const parseSettings = (stored: unknown, defaults: Settings, legacyLanguage: unknown = null): Settings => {
  const o = typeof stored === 'object' && stored !== null ? (stored as Record<string, unknown>) : {}
  return {
    language: parseLanguage(o.language) ?? parseLanguage(legacyLanguage) ?? defaults.language,
    band: parseBandMode(o.band) ?? defaults.band,
    bandDetail: parseBandDetail(o.bandDetail) ?? defaults.bandDetail,
    autoOpen: bool(o.autoOpen, defaults.autoOpen),
    toastOnDone: bool(o.toastOnDone, defaults.toastOnDone),
    stuckMinutes: clamp(o.stuckMinutes, defaults.stuckMinutes, 1, 24 * 60),
  }
}

/** A pick in the settings section, as its Select hands it over; null when it does not fit the field. */
export const withSetting = (settings: Settings, field: keyof Settings, value: string): Settings | null => {
  switch (field) {
    case 'language': {
      const language = parseLanguage(value)
      return language === null ? null : { ...settings, language }
    }
    case 'band': {
      const band = parseBandMode(value)
      return band === null ? null : { ...settings, band }
    }
    case 'bandDetail': {
      const bandDetail = parseBandDetail(value)
      return bandDetail === null ? null : { ...settings, bandDetail }
    }
    case 'autoOpen':
    case 'toastOnDone':
      return value === 'on' || value === 'off' ? { ...settings, [field]: value === 'on' } : null
    case 'stuckMinutes': {
      const n = Number(value)
      return Number.isInteger(n) && n >= 1 && n <= 24 * 60 ? { ...settings, stuckMinutes: n } : null
    }
  }
}

/** The stuck thresholds to offer: the usual ones and the one in effect. */
export const stuckChoices = (current: number): number[] =>
  [...new Set([...STUCK_CHOICES, current])].sort((a, b) => a - b)

/** `/board` arguments: nothing opens the pane; `lang [en|zh-TW]` switches the language. */
export type BoardArgs = { kind: 'open' } | { kind: 'language'; language: Language } | { kind: 'unknown' }

export const parseBoardArgs = (args: string, current: Language): BoardArgs => {
  const words = args.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return { kind: 'open' }
  if (words[0] !== 'lang' && words[0] !== 'language') return { kind: 'unknown' }
  if (words.length === 1) return { kind: 'language', language: current === 'en' ? 'zh-TW' : 'en' }
  const picked = parseLanguage(words[1])
  return picked === null ? { kind: 'unknown' } : { kind: 'language', language: picked }
}

// ---- Paths

/** Joins with `/`, which `$.fs` takes on every platform. */
export const joinPath = (...parts: string[]): string =>
  parts
    .map((p, i) => (i === 0 ? p.replace(/[\\/]+$/, '') : p.replace(/^[\\/]+|[\\/]+$/g, '')))
    .filter(Boolean)
    .join('/')

const segments = (path: string): string[] => path.split(/[\\/]+/).filter(Boolean)

export const baseName = (path: string): string => segments(path).at(-1) ?? path

/**
 * The project a cwd belongs to: the repository folder for a worktree under
 * `.claude/worktrees` (or any `worktrees` folder inside a repo), else the
 * cwd's own folder name.
 */
export const projectOf = (cwd: string): string => {
  const parts = segments(cwd)
  const at = parts.findIndex((p, i) => p === 'worktrees' && parts[i - 1] === '.claude')
  if (at > 1) return parts[at - 2] ?? baseName(cwd)
  return parts.at(-1) ?? cwd
}

/** The project from `git rev-parse --git-common-dir` (absolute): the folder holding `.git`. */
export const projectFromGitDir = (commonDir: string, cwd: string): string => {
  const parts = segments(commonDir.trim())
  if (parts.at(-1) === '.git' && parts.length > 1) return parts.at(-2) ?? projectOf(cwd)
  return projectOf(cwd)
}

// ---- Reading files

const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

const parseJson = (text: string): Record<string, unknown> | null => {
  try {
    const raw: unknown = JSON.parse(text)
    return raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** One of Claude Code's sessions files, or null when it lacks what the board needs. */
export const parseSessionEntry = (text: string): SessionEntry | null => {
  const raw = parseJson(text)
  if (raw === null) return null
  const pid = num(raw.pid)
  const sessionId = str(raw.sessionId)
  const status = str(raw.status)
  if (pid === null || sessionId === null || status === null) return null
  return {
    pid,
    sessionId,
    cwd: str(raw.cwd) ?? '',
    name: str(raw.name),
    status,
    statusUpdatedAt: num(raw.statusUpdatedAt),
    waitingFor: str(raw.waitingFor),
    entrypoint: str(raw.entrypoint),
    hostSessionId: str(raw.hostSessionId),
  }
}

/** A mod record, or null when it is not one this version writes. */
export const parseModRecord = (text: string): ModRecord | null => {
  const raw = parseJson(text)
  if (raw === null || raw.v !== 1 || str(raw.sessionId) === null || num(raw.heartbeatAt) === null) return null
  return raw as unknown as ModRecord
}

export const parseDismissed = (text: string): number => num(parseJson(text)?.at) ?? 0

// ---- The desktop app's session list

/**
 * The text of an MCP tool result as `$.mcp.call` hands it over: its first
 * text block. Null for a failed call, or one with no text.
 */
export const appText = (result: unknown): string | null => {
  if (result === null || typeof result !== 'object') return null
  const { isError, content } = result as { isError?: unknown; content?: unknown }
  if (isError === true || !Array.isArray(content)) return null
  for (const block of content as unknown[]) {
    if (block === null || typeof block !== 'object') continue
    const { type, text } = block as { type?: unknown; text?: unknown }
    if (type === 'text' && typeof text === 'string' && text.trim() !== '') return text
  }
  return null
}

const APP_STATES: readonly AppState[] = ['needs_input', 'failed', 'working', 'unread', 'idle']

type Raw = Record<string, unknown>

/**
 * One session from the fields the app's answer and the shared file have in
 * common; `lastActivityAt` and `parentId`, which the two spell differently,
 * are handed in.
 */
const appSessionFrom = (
  raw: unknown,
  lastActivityAt: (o: Raw) => number | null,
  parentId: (o: Raw) => string | null,
): AppSession | null => {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Raw
  const sessionId = str(o.sessionId)
  if (sessionId === null) return null
  const link = str(o.link)
  return {
    sessionId,
    title: str(o.title),
    cwd: str(o.cwd) ?? '',
    pid: num(o.pid),
    live: typeof o.live === 'boolean' ? o.live : null,
    isArchived: o.isArchived === true,
    state: APP_STATES.find(state => state === o.state) ?? null,
    lastActivityAt: lastActivityAt(o),
    // Handed to the system to open: nothing but the app's own scheme goes through.
    link: link !== null && /^claude:\/\//i.test(link) ? link : null,
    name: str(o.name),
    parentId: parentId(o),
  }
}

/** A session as the app answers it: the time an ISO string, the parent under `nestedUnder` or `startedBy`. */
const appSessionOf = (raw: unknown): AppSession | null =>
  appSessionFrom(
    raw,
    o => {
      const at = Date.parse(str(o.lastActivityAt) ?? '')
      return Number.isFinite(at) ? at : null
    },
    o => str(o.nestedUnder) ?? str(o.startedBy),
  )

/** The app's answer about one session (`get_session`), or null when it is not one. */
export const parseAppSession = (text: string | null): AppSession | null => {
  if (text === null) return null
  try {
    return appSessionOf(JSON.parse(text))
  } catch {
    return null
  }
}

/**
 * The app's session list (`list_sessions`), or null when the text is not one:
 * no JSON array, or rows of which none has a session id.
 */
export const parseAppSessions = (text: string | null): AppSession[] | null => {
  if (text === null) return null
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (!Array.isArray(raw)) return null
  const rows = (raw as unknown[]).flatMap(one => appSessionOf(one) ?? [])
  return raw.length > 0 && rows.length === 0 ? null : rows
}

/**
 * The app's sessions with the asking one, which its list leaves out, added.
 * Null when the list could not be read, or when the app named no session at
 * all: it cannot say, and the sessions files decide.
 */
export const appSessionsOf = (listed: AppSession[] | null, self: AppSession | null): AppSession[] | null => {
  if (listed === null) return null
  // A list another session asked for holds this one already, and newer.
  const all = self === null || listed.some(a => a.sessionId === self.sessionId) ? listed : [...listed, self]
  return all.length === 0 ? null : all
}

/** The app's sessions as one session read them at `at`, for all to share. */
export type SharedApp = { at: number; sessions: AppSession[] }

/**
 * What APP_FILE holds: the list with the session that asked for it added, so
 * it is whole for every reader, and when it was read.
 */
export const sharedAppText = (shared: SharedApp): string => JSON.stringify({ v: APP_FILE_VERSION, ...shared })

/** APP_FILE's content, or null when it is not one this version writes. */
export const parseSharedApp = (text: string): SharedApp | null => {
  const raw = parseJson(text)
  const at = num(raw?.at)
  if (raw === null || raw.v !== APP_FILE_VERSION || at === null || !Array.isArray(raw.sessions)) return null
  const sessions = (raw.sessions as unknown[]).flatMap(
    one =>
      appSessionFrom(
        one,
        o => num(o.lastActivityAt),
        o => str(o.parentId),
      ) ?? [],
  )
  return sessions.length === 0 ? null : { at, sessions }
}

/** Whether a shared list still stands at `now`: read less than APP_POLL_MS ago, and not in the future. */
export const isSharedFresh = (shared: SharedApp | null, now: number): shared is SharedApp =>
  shared !== null && shared.at <= now + LAG_MS && now - shared.at < APP_POLL_MS

/** The most a session waits past APP_POLL_MS before it asks the app itself. */
export const APP_JITTER_MS = 2 * POLL_MS

/**
 * How long past APP_POLL_MS this session waits before it asks: a fixed part
 * of APP_JITTER_MS drawn from its id. Sessions that find the shared list
 * stale in the same few seconds then ask one after another, and all but the
 * first find the list the first one wrote.
 */
export const jitterOf = (sessionId: string): number => {
  let hash = 0
  for (const ch of sessionId) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) % 9973
  return Math.round((hash / 9973) * APP_JITTER_MS)
}

/** How long after Go is pressed on an unread row the app is asked whether it now counts as read. */
export const READ_ASK_MS = POLL_MS
/** An answer the app gave this long after the press, or later, is believed over the press. */
export const READ_SETTLE_MS = 2 * SECOND

/** Unread sessions the person went to from this pane: the app's id, and when Go was pressed. */
export type Seen = ReadonlyMap<string, number>

/** Whether a press still stands against an answer the app gave at `appAt`: the app may not have heard of it yet. */
const standsAt = (pressedAt: number, appAt: number): boolean => appAt < pressedAt + READ_SETTLE_MS

/**
 * The app's list as the board reads it after Go was pressed on unread rows:
 * each such session counts as looked at until an answer the app gave after
 * the press says otherwise. The list itself, shared with the other
 * sessions, is never rewritten from this.
 */
export const withSeen = (app: AppSession[] | null, seen: Seen, appAt: number): AppSession[] | null =>
  app === null || seen.size === 0
    ? app
    : app.map(one => {
        const pressedAt = seen.get(one.sessionId)
        return one.state === 'unread' && pressedAt !== undefined && standsAt(pressedAt, appAt) ? { ...one, state: 'idle' } : one
      })

/** The presses an answer given at `appAt` has not yet settled; the rest are forgotten. */
export const pendingSeen = (seen: Seen, appAt: number): Map<string, number> =>
  new Map([...seen].filter(([, pressedAt]) => standsAt(pressedAt, appAt)))

/**
 * When to ask the app about the presses still standing, or null when none
 * stands: READ_ASK_MS after the latest of them, so one ask serves them all.
 */
export const readAskAt = (seen: Seen, appAt: number): number | null => {
  const pending = [...pendingSeen(seen, appAt).values()]
  return pending.length === 0 ? null : Math.max(...pending) + READ_ASK_MS
}

/**
 * The sessions files of sessions the app's list does not hold: terminal
 * sessions, and desktop ones past the list's end. Only these need the
 * process check; the app says itself whether the ones it lists are live.
 */
export const unlistedEntries = (sessions: readonly SessionEntry[], app: readonly AppSession[]): SessionEntry[] => {
  const listed = new Set(app.map(a => a.sessionId))
  return sessions.filter(entry => entry.hostSessionId === null || !listed.has(entry.hostSessionId))
}

/** PIDs from `tasklist /FO CSV /NH` (Windows) or `ps -A -o pid=`. */
export const parsePids = (stdout: string): Set<number> => {
  const pids = new Set<number>()
  for (const line of stdout.split(/\r?\n/)) {
    const csv = /^"[^"]*","(\d+)"/.exec(line)
    const plain = /^\s*(\d+)\s*$/.exec(line)
    const pid = Number((csv ?? plain)?.[1])
    if (Number.isInteger(pid) && pid > 0) pids.add(pid)
  }
  return pids
}

// ---- Turns

export const newRecord = (sessionId: string, cwd: string, project: string, now: number): ModRecord => ({
  v: 1,
  sessionId,
  cwd,
  project,
  branch: null,
  startedAt: now,
  heartbeatAt: now,
  endedAt: null,
  waiting: null,
  turn: null,
})

export const newTurn = (id: string, text: string, now: number): TurnRecord => ({
  id,
  text: oneLine(text, MAX_TEXT),
  startedAt: now,
  endedAt: null,
  isAborted: false,
  lastActivityAt: now,
  toolCount: 0,
  phase: null,
  recent: [],
  agents: [],
  added: 0,
  removed: 0,
})

export const oneLine = (text: string, max: number): string => {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

// A verify step is a test, build or lint program at a command's start, maybe
// behind a runner (`npx`, `npm run`, `cargo`, `claude plugin`): a word like
// `test` in a path says nothing.
const VERIFY =
  /^\s*(?:\S*claude(?:\.exe)?["']?\s+plugin\s+|(?:npx|bunx|pnpm|yarn|npm(?:\s+run)?|bun(?:\s+run)?|deno|uv\s+run|poetry\s+run|python3?\s+-m|cargo|go|dotnet|mix|swift)\s+)?(?:test|tests|spec|pytest|jest|vitest|mocha|tsc|lint|eslint|prettier|ruff|mypy|pyright|build|validate|check|typecheck|clippy|vet|make|gradle|gradlew|mvn|phpunit|rspec)\b/i
const WRAPUP = /\bgit\s+(commit|push|tag|merge)\b|\bgh\s+pr\s+(create|merge)\b/i
const LOOK = /^\s*(ls|dir|cat|head|tail|less|grep|rg|find|tree|pwd|wc|stat|file|which|where|echo|sed\s+-n|awk|jq|git\s+(status|log|diff|show|branch|blame|rev-parse|ls-files)|Get-ChildItem|Get-Content|Select-String|Get-Item|Test-Path)\b/i

const EXPLORE_TOOLS = new Set(['Read', 'Grep', 'Glob', 'LSP', 'WebFetch', 'WebSearch', 'Agent', 'Task', 'NotebookRead', 'ToolSearch'])
const IMPLEMENT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
const SHELL_TOOLS = new Set(['Bash', 'PowerShell'])

const field = (input: unknown, name: string): string | null =>
  input !== null && typeof input === 'object' ? str((input as Record<string, unknown>)[name]) : null

/** The phases in order: the bar lights one step per phase reached. */
export const PHASES: readonly Phase[] = ['explore', 'implement', 'verify', 'wrapup']

/** The further on of two phases: a turn's phase only moves forward, so reading after an edit stays implementing. */
export const laterPhase = (a: Phase | null, b: Phase | null): Phase | null =>
  a === null ? b : b === null ? a : PHASES.indexOf(b) > PHASES.indexOf(a) ? b : a

/** The phase a tool call points to, or null when it says nothing new. */
export const phaseOf = (tool: string, input: unknown): Phase | null => {
  if (IMPLEMENT_TOOLS.has(tool)) return 'implement'
  if (EXPLORE_TOOLS.has(tool)) return 'explore'
  if (!SHELL_TOOLS.has(tool)) return null
  const command = field(input, 'command') ?? ''
  if (WRAPUP.test(command)) return 'wrapup'
  // `cd x && npm test`: each command of a chain counts.
  if (command.split(/&&|\|\||;|\|/).some(step => VERIFY.test(step))) return 'verify'
  if (LOOK.test(command)) return 'explore'
  return null
}

/** A short line for a tool call: `Edit core.ts`, `Bash: Run the tests`. */
export const actionOf = (tool: string, input: unknown): string => {
  const name = tool.startsWith('mcp__') ? (tool.split('__').at(-1) ?? tool) : tool
  const path = field(input, 'file_path') ?? field(input, 'notebook_path')
  if (path !== null) return `${name} ${baseName(path)}`
  if (SHELL_TOOLS.has(tool)) {
    return `${name}: ${oneLine(field(input, 'description') ?? field(input, 'command') ?? '', 60)}`
  }
  const detail = field(input, 'description') ?? field(input, 'pattern') ?? field(input, 'query') ?? field(input, 'url')
  return detail === null ? name : `${name}: ${oneLine(detail, 60)}`
}

const lines = (text: string): string[] => (text === '' ? [] : text.replace(/\r?\n$/, '').split(/\r?\n/))

/** Lines an edit adds and removes, leaving out what it keeps at either end. */
export const lineDelta = (tool: string, input: unknown): { added: number; removed: number } => {
  if (tool === 'Write') return { added: lines(field(input, 'content') ?? '').length, removed: 0 }
  if (tool !== 'Edit') return { added: 0, removed: 0 }
  const before = lines(field(input, 'old_string') ?? '')
  const after = lines(field(input, 'new_string') ?? '')
  let head = 0
  while (head < before.length && head < after.length && before[head] === after[head]) head++
  let tail = 0
  while (
    tail < before.length - head &&
    tail < after.length - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  )
    tail++
  return { added: after.length - head - tail, removed: before.length - head - tail }
}

/** The turn after a main-loop tool call starts. */
export const withToolStart = (turn: TurnRecord, tool: string, input: unknown, now: number): TurnRecord => ({
  ...turn,
  toolCount: turn.toolCount + 1,
  lastActivityAt: now,
  phase: laterPhase(turn.phase, phaseOf(tool, input)),
  recent: [...turn.recent, { at: now, label: actionOf(tool, input) }].slice(-MAX_RECENT),
})

export const withLines = (turn: TurnRecord, delta: { added: number; removed: number }): TurnRecord =>
  delta.added === 0 && delta.removed === 0
    ? turn
    : { ...turn, added: turn.added + delta.added, removed: turn.removed + delta.removed }

// ---- The task list

const STEP_STATUSES: readonly PlanStep['status'][] = ['pending', 'in_progress', 'completed']

const stepsOf = (raw: unknown): PlanStep[] | null => {
  if (!Array.isArray(raw)) return null
  const steps = (raw as unknown[]).flatMap((one): PlanStep[] => {
    const content = field(one, 'content')
    const status = STEP_STATUSES.find(st => st === field(one, 'status'))
    return content === null || status === undefined ? [] : [{ content: oneLine(content, MAX_STEP_TEXT), status }]
  })
  return steps.length === 0 ? null : steps.slice(0, MAX_STEPS)
}

/**
 * What a task-list call asks for: the whole list anew, the step in progress
 * done and the next begun, or steps (counted from 1) marked done and one
 * begun.
 */
export type PlanChange =
  | { kind: 'replace'; steps: PlanStep[] }
  | { kind: 'advance' }
  | { kind: 'mark'; done: number[]; start: number | null }

/**
 * The change a tool call makes to the task list, or null when it makes none:
 * another tool, or arguments in no form known. `update_plan` carries `items`
 * for the whole list, else `advance` or `done`/`start`; `TodoWrite` always
 * carries the whole list as `todos`.
 */
export const planChangeOf = (tool: string, input: unknown): PlanChange | null => {
  if (input === null || typeof input !== 'object') return null
  const o = input as Record<string, unknown>
  if (tool === TODO_TOOL) {
    const steps = stepsOf(o.todos)
    return steps === null ? null : { kind: 'replace', steps }
  }
  if (tool !== PLAN_TOOL) return null
  const steps = stepsOf(o.items)
  if (steps !== null) return { kind: 'replace', steps }
  if (o.advance === true) return { kind: 'advance' }
  const done = Array.isArray(o.done) ? (o.done as unknown[]).filter((n): n is number => Number.isInteger(n)) : []
  const start = Number.isInteger(o.start) ? (o.start as number) : null
  return done.length === 0 && start === null ? null : { kind: 'mark', done, start }
}

/** The steps after a change; an increment with no list kept leaves none. */
export const applyPlanChange = (steps: readonly PlanStep[] | null, change: PlanChange): PlanStep[] | null => {
  if (change.kind === 'replace') return change.steps
  if (steps === null) return null
  if (change.kind === 'advance') {
    const current = steps.findIndex(st => st.status === 'in_progress')
    const closed = steps.map((st, i): PlanStep => (i === current ? { ...st, status: 'completed' } : st))
    const next = closed.findIndex(st => st.status === 'pending')
    return closed.map((st, i): PlanStep => (i === next ? { ...st, status: 'in_progress' } : st))
  }
  return steps.map((st, i): PlanStep =>
    change.done.includes(i + 1)
      ? { ...st, status: 'completed' }
      : change.start === i + 1
        ? { ...st, status: 'in_progress' }
        : st,
  )
}

/**
 * The steps checked against the tool's own answer (`Plan updated: step 2 of 3
 * is in progress.`). The answer is never the source, only a check: steps
 * that already agree, or an answer in other words, come back as they are.
 * Where the step in progress drifted, the steps are set to what the answer
 * says; where the count itself differs the list is not the app's any more
 * and is dropped, so the row falls back to its phase.
 */
export const checkedPlan = (steps: readonly PlanStep[] | null, resultText: string | null): PlanStep[] | null => {
  if (steps === null) return null
  const said = /\bstep\s+(\d+)\s+of\s+(\d+)\b/i.exec(resultText ?? '')
  if (said === null) return [...steps]
  const at = Number(said[1])
  const total = Number(said[2])
  if (total !== steps.length || at < 1 || at > total) return null
  if (steps.findIndex(st => st.status === 'in_progress') === at - 1) return [...steps]
  return steps.map((st, i): PlanStep =>
    i < at - 1
      ? { ...st, status: 'completed' }
      : i === at - 1
        ? { ...st, status: 'in_progress' }
        : st.status === 'in_progress'
          ? { ...st, status: 'pending' }
          : st,
  )
}

/**
 * The record after a task-list call the engine ran: the change applied to
 * the kept list, checked against the tool's answer, and the list marked as
 * the running turn's. Unchanged outside a turn.
 */
export const withPlanChange = (record: ModRecord, change: PlanChange, resultText: string | null): ModRecord => {
  if (record.turn === null) return record
  const steps = checkedPlan(applyPlanChange(record.plan?.steps ?? null, change), resultText)
  return { ...record, plan: steps === null ? null : { steps, turnId: record.turn.id } }
}

/** The task list a turn shows as its progress: the kept one, if a call of this turn wrote or moved it. */
export const livePlan = (record: ModRecord | null): PlanRecord | null => {
  const plan = record?.plan ?? null
  return plan !== null && record?.turn != null && plan.turnId === record.turn.id && plan.steps.length > 0 ? plan : null
}

/**
 * Where a list stands: the step in progress counted from 1, or how many are
 * completed when none is; how many there are; and the text of the step in
 * progress, else of the next one pending.
 */
export const planProgress = (steps: readonly PlanStep[]): { at: number; total: number; step: string | null } => {
  const current = steps.findIndex(st => st.status === 'in_progress')
  const completed = steps.filter(st => st.status === 'completed').length
  const shown = current >= 0 ? steps[current] : steps.find(st => st.status === 'pending')
  return { at: current >= 0 ? current + 1 : completed, total: steps.length, step: shown?.content ?? null }
}

// ---- The wrap-up

/** What a `wrap_up` call says of its turn, or null for another tool or a call with no recap. */
export const wrapOf = (tool: string, input: unknown, now: number): WrapRecord | null => {
  if (tool !== WRAP_TOOL || input === null || typeof input !== 'object') return null
  const o = input as Record<string, unknown>
  const recap = str(o.recap)
  if (recap === null) return null
  const ask = str(o.ask)
  const actions = Array.isArray(o.actions) ? (o.actions as unknown[]).flatMap(a => field(a, 'label') ?? []) : []
  return {
    recap: oneLine(recap, MAX_RECAP),
    ask: ask === null ? null : oneLine(ask, MAX_ASK),
    actions: actions.slice(0, 4).map(label => oneLine(label, MAX_LABEL)),
    isBlocked: o.blocked === true,
    at: now,
  }
}

/**
 * The record after its turn's `wrap_up` ran: the wrap-up kept on the turn,
 * and the turn's task list checked off, as the app does.
 */
export const withWrap = (record: ModRecord, wrap: WrapRecord): ModRecord => {
  if (record.turn === null) return record
  const plan = livePlan(record)
  return {
    ...record,
    turn: { ...record.turn, wrap },
    ...(plan === null ? {} : { plan: { ...plan, steps: plan.steps.map(st => ({ ...st, status: 'completed' as const })) } }),
  }
}

/** A recap's first sentence, which is the session's status line. */
export const firstSentence = (text: string): string => {
  const end = /[.!?](?=\s)|[。！？]/.exec(text)
  return end === null ? text : text.slice(0, end.index + 1)
}

/** A finished turn that closed on a question its session cannot go on without. */
export const isBlockedTurn = (turn: TurnRecord | null): boolean =>
  turn !== null && turn.endedAt !== null && !turn.isAborted && turn.wrap?.isBlocked === true

// ---- Subagents

/** One agent of the session as `$.agent.list()` gave it, the fields used. */
export type ListedAgent = { id: string; parentId: string | null; status: string; label: string; description: string }

/** The agents of `$.agent.list()`'s answer; entries without an id or a status are left out. */
export const parseAgents = (raw: unknown): ListedAgent[] => {
  if (!Array.isArray(raw)) return []
  return (raw as unknown[]).flatMap((one): ListedAgent[] => {
    const id = field(one, 'id')
    const status = field(one, 'status')
    if (id === null || status === null) return []
    const description = field(one, 'description') ?? ''
    return [{ id, parentId: field(one, 'parentId'), status, description, label: field(one, 'label') ?? description }]
  })
}

/** Whether an agent's loop no longer runs: anything but pending, running, or waiting on the user. */
export const isAgentDone = (status: string): boolean => status !== 'pending' && status !== 'running' && status !== 'waiting'

/** The id an agent record is known by in the agent list: a record written before the list was read keeps it apart. */
const agentKey = (agent: AgentRecord): string => agent.agentId ?? agent.id

/** The agent ids a turn's record holds. */
export const agentIdsOf = (turn: TurnRecord | null): string[] => turn?.agents.map(agentKey) ?? []

/**
 * The turn with its subagents as the agent list now has them. An agent in
 * `ignored` (listed before the turn began: an earlier turn's) is left out;
 * one the turn holds that the list no longer has is done. Any change counts
 * as activity, so a turn whose subagents move is not stuck. The same turn
 * comes back when nothing changed.
 */
export const withAgents = (
  turn: TurnRecord,
  listed: readonly ListedAgent[],
  ignored: ReadonlySet<string>,
  now: number,
): TurnRecord => {
  const byId = new Map(listed.map(a => [a.id, a]))
  const held = new Set(turn.agents.map(agentKey))
  const recordOf = (a: ListedAgent): AgentRecord => ({
    id: a.id,
    description: oneLine(a.description, 60),
    agentId: a.id,
    isDone: isAgentDone(a.status),
    parentId: a.parentId,
    status: a.status,
    label: oneLine(a.label, MAX_AGENT_LABEL),
  })
  const agents = [
    ...turn.agents.map((known): AgentRecord => {
      const current = byId.get(agentKey(known))
      return current !== undefined ? recordOf(current) : known.isDone ? known : { ...known, isDone: true }
    }),
    ...listed.filter(a => !held.has(a.id) && !ignored.has(a.id)).map(recordOf),
  ]
  return JSON.stringify(agents) === JSON.stringify(turn.agents) ? turn : { ...turn, agents, lastActivityAt: now }
}

// ---- The session's own state

/**
 * The record after `session.state` said what the session is doing. It alone
 * turns the record's waiting on and off: on with what the session waits on
 * and, for a permission dialog, the tool `classic.PermissionRequest` named
 * just before (`tool`, null when none did).
 */
export const withEngineState = (
  record: ModRecord,
  status: 'busy' | 'waiting' | 'idle',
  waitingFor: WaitingFor | string | null,
  tool: string | null,
  now: number,
): ModRecord => ({
  ...record,
  state: { status, since: now },
  waiting:
    status === 'waiting'
      ? { since: record.waiting?.since ?? now, tool: tool ?? record.waiting?.tool ?? null, reason: waitingFor }
      : null,
})

/**
 * Whether the session waits on a dialog, by its record and its sessions
 * file. Both repeat the engine's own state, the record first, so where the
 * record carries that state its waiting is the answer; the sessions file
 * counts only when it changed after the record's state did (the mod missed
 * a change). A record from before `session.state` was hooked knows a dialog
 * from `classic.PermissionRequest` alone: there the sessions file says, and
 * a status later than the dialog (auto mode approved it) overrides it.
 */
const isWaiting = (entry: SessionEntry | null, record: ModRecord | null, isFresh: boolean): boolean => {
  const own = isFresh ? (record?.state ?? null) : null
  if (own !== null) {
    return record?.waiting != null || (entry?.status === 'waiting' && (entry.statusUpdatedAt ?? 0) > own.since)
  }
  const isModWaiting =
    record?.waiting != null && isFresh && (entry === null || (entry.statusUpdatedAt ?? 0) <= record.waiting.since)
  return entry?.status === 'waiting' || isModWaiting
}

/**
 * Whether work goes on behind a turn the main loop has left: a subagent
 * still runs, or the engine still calls the session busy (a workflow's
 * agents are in no list). Either stops counting once the turn's activity
 * goes quiet for the stuck threshold: its end went unseen.
 */
const worksBehind = (record: ModRecord, turn: TurnRecord, now: number, stuckMs: number): boolean =>
  (turn.agents.some(a => !a.isDone) || (turn.endedAt !== null && record.state?.status === 'busy')) &&
  now - turn.lastActivityAt <= stuckMs

/** The session's own state idle well after its running turn's last activity: the mod missed the turn's end. */
const isIdleSince = (record: ModRecord, turn: TurnRecord): boolean =>
  record.state?.status === 'idle' && record.state.since > turn.lastActivityAt + LAG_MS

// ---- The board

export type BoardInput = {
  /**
   * The desktop app's sessions, this one included, or null when the app
   * could not say: the sessions files alone then decide who is on the board.
   */
  app: AppSession[] | null
  /** When `app` was read. A record or sessions file that changed since knows better than it. */
  appAt: number
  /** This session's id in the app, or null when unknown. */
  selfAppId: string | null
  /** Claude Code's sessions files, or null when they could not be read. */
  sessions: SessionEntry[] | null
  records: ModRecord[]
  /** Live process ids, or null when unknown (every pid counts as alive). */
  alive: ReadonlySet<number> | null
  selfId: string
  now: number
  stuckMs: number
  /** Done rows that finished at or before this were dismissed with ×. */
  dismissedAt: number
}

const minutes = (ms: number): number => Math.max(0, Math.floor(ms / MINUTE))

const isRunning = (turn: TurnRecord | null): turn is TurnRecord => turn !== null && turn.endedAt === null

/** The state a session shows in, or null when it stays off the board. */
export const stateOf = (
  entry: SessionEntry | null,
  record: ModRecord | null,
  now: number,
  stuckMs: number,
  dismissedAt: number,
): RowState | null => {
  const isFresh = record !== null && now - record.heartbeatAt <= OFFLINE_MS

  // A dialog open now, or a turn that closed on a question it cannot go on without.
  if (isWaiting(entry, record, isFresh) || (isFresh && isBlockedTurn(record.turn))) return 'waiting'

  if (record !== null && !isFresh) {
    return isRunning(record.turn) || entry?.status === 'busy' ? 'offline' : null
  }

  const turn = record?.turn ?? null
  // The mod knows a turn's start and end first; a sessions file idle well
  // after the turn's last activity means the mod missed the end.
  const isMissedEnd =
    isRunning(turn) &&
    ((entry?.status === 'idle' && (entry.statusUpdatedAt ?? 0) > turn.lastActivityAt + LAG_MS) ||
      (record !== null && isIdleSince(record, turn)))
  // Background subagents keep working after the main loop's turn ends.
  const hasPendingAgents = record !== null && turn !== null && worksBehind(record, turn, now, stuckMs)
  const isBusy = record !== null ? (isRunning(turn) && !isMissedEnd) || hasPendingAgents : entry?.status === 'busy'

  if (isBusy) {
    return isRunning(turn) && now - turn.lastActivityAt > stuckMs ? 'stuck' : 'running'
  }

  if (
    turn !== null &&
    turn.endedAt !== null &&
    !turn.isAborted &&
    turn.toolCount > 0 &&
    now - turn.endedAt < DONE_SHOWN_MS &&
    turn.endedAt > dismissedAt
  ) {
    return 'done'
  }

  return null
}

/** A row's state, and whether the app marks a finished one unread. */
export type Shown = { state: RowState; isUnread: boolean }

const shown = (state: RowState | null, isUnread = false): Shown | null => (state === null ? null : { state, isUnread })

/**
 * The state of a session the desktop app lists, or null when it stays off
 * the board. The app's mark decides where the mod has nothing better: the
 * mod's record still tells a stuck turn from a running one, knows a dialog
 * the moment it opens, and knows a plain answer from finished work. A record
 * or sessions file that changed after the app was asked overrides its mark.
 *
 * The app's `needs_input` is its sidebar mark, wider than a wait: it is set
 * for any question left for the user, in the session or its side chat, even
 * while the session runs, and stays until looked at. So a session whose
 * record carries the engine's own state follows that record (a dialog open
 * now, or a turn closed blocked) and the mark is not asked; only a session
 * without the mod, or with an earlier version's record, takes it as waiting.
 */
export const appStateOf = (
  app: AppSession,
  entry: SessionEntry | null,
  record: ModRecord | null,
  input: Pick<BoardInput, 'now' | 'stuckMs' | 'dismissedAt' | 'appAt'>,
): Shown | null => {
  const { now, stuckMs, dismissedAt, appAt } = input
  const isFresh = record !== null && now - record.heartbeatAt <= OFFLINE_MS
  const turn = record?.turn ?? null
  const newest = Math.max(
    entry?.statusUpdatedAt ?? 0,
    isFresh
      ? Math.max(turn?.startedAt ?? 0, turn?.endedAt ?? 0, record.waiting?.since ?? 0, record.state?.since ?? 0)
      : 0,
  )
  const knowsItself = isFresh && record.state != null
  if (app.state === null || newest > appAt || (app.state === 'needs_input' && knowsItself)) {
    return shown(stateOf(entry, record, now, stuckMs, dismissedAt))
  }

  if (app.state === 'needs_input' || isWaiting(entry, record, isFresh) || (isFresh && isBlockedTurn(turn))) {
    return shown('waiting')
  }
  if (app.state === 'failed') return shown('failed')

  // The mod there stopped writing while the app still sees work.
  if (record !== null && !isFresh && app.state === 'working') return shown('offline')

  const isUnread = app.state === 'unread'
  if (isFresh && turn !== null) {
    // The mod knows a turn's start and end first; the app (or the sessions
    // file) idle well after the turn's last activity means it missed the end.
    const isMissedEnd =
      isRunning(turn) &&
      (appAt > turn.lastActivityAt + LAG_MS ||
        (entry?.status === 'idle' && (entry.statusUpdatedAt ?? 0) > turn.lastActivityAt + LAG_MS) ||
        isIdleSince(record, turn)) &&
      app.state !== 'working'
    const hasPendingAgents = worksBehind(record, turn, now, stuckMs)
    if ((isRunning(turn) && !isMissedEnd) || hasPendingAgents || app.state === 'working') {
      return shown(isRunning(turn) && now - turn.lastActivityAt > stuckMs ? 'stuck' : 'running')
    }
    if (turn.endedAt !== null) {
      // Finished work leaves after a while, unless nobody has looked at it yet.
      const isListed =
        !turn.isAborted &&
        turn.toolCount > 0 &&
        turn.endedAt > dismissedAt &&
        (isUnread || now - turn.endedAt < DONE_SHOWN_MS)
      return isListed ? shown('done', isUnread) : null
    }
  }
  // A session that has run no turn under the mod has nothing finished to show.
  if (isFresh && turn === null && !isUnread) return null

  // Only the app's word is left.
  if (app.state === 'working') return shown('running')
  if (!isUnread || (app.lastActivityAt !== null && app.lastActivityAt <= dismissedAt)) return null
  return shown('done', true)
}

const isPlaceholderName = (name: string | null | undefined): boolean =>
  name === null || name === undefined || /^new session$/i.test(name)

const toRow = (
  app: AppSession | null,
  entry: SessionEntry | null,
  record: ModRecord | null,
  { state, isUnread }: Shown,
  input: BoardInput,
): BoardRow => {
  const { now } = input
  const turn = record?.turn ?? null
  const cwd = record?.cwd ?? app?.cwd ?? entry?.cwd ?? ''
  const name = [app?.title, entry?.name].find(n => !isPlaceholderName(n)) ?? app?.title ?? entry?.name ?? null
  const title = !isPlaceholderName(name)
    ? (name ?? '')
    : turn !== null && turn.text !== ''
      ? oneLine(turn.text, 50)
      : (name ?? projectOf(cwd))
  const busySince = turn?.startedAt ?? (entry?.status === 'busy' ? entry.statusUpdatedAt : null)
  const isFresh = record !== null && now - record.heartbeatAt <= OFFLINE_MS
  const waiting = isFresh ? (record.waiting ?? null) : null
  const isWorking = state === 'running' || state === 'stuck'
  const plan = isWorking && isFresh ? livePlan(record) : null
  const progress = plan === null ? null : planProgress(plan.steps)
  // Kept until the session's next turn starts, like the turn itself.
  const wrap = isFresh && turn !== null && turn.endedAt !== null ? (turn.wrap ?? null) : null
  const top = turn?.agents.filter(a => a.parentId == null) ?? []

  let elapsedMin: number | null = null
  let sinceMin: number | null = null
  if (state === 'running' || state === 'stuck' || state === 'waiting') {
    elapsedMin = busySince === null ? null : minutes(now - busySince)
  }
  if (state === 'stuck' && turn !== null) sinceMin = minutes(now - turn.lastActivityAt)
  if (state === 'done' || state === 'failed') {
    const endedAt = turn?.endedAt ?? app?.lastActivityAt ?? null
    if (state === 'done' && turn?.endedAt != null) elapsedMin = minutes(turn.endedAt - turn.startedAt)
    sinceMin = endedAt === null ? null : minutes(now - endedAt)
  }
  if (state === 'offline' && record !== null) sinceMin = minutes(now - record.heartbeatAt)
  const latest = isWorking ? (turn?.recent.at(-1) ?? null) : null
  // While the main loop only waits for its subagents (its turn over, or its
  // latest action their start), what one of them is doing says more.
  const busyAgent = isWorking ? (turn?.agents.find(a => !a.isDone && (a.label ?? '') !== '') ?? null) : null
  const isAgentAction =
    busyAgent !== null && (turn?.endedAt != null || latest === null || /^(Agent|Task)\b/.test(latest.label))
  const sessionId = record?.sessionId ?? entry?.sessionId ?? app?.sessionId ?? ''
  const hostSessionId = app?.sessionId ?? entry?.hostSessionId ?? record?.appId ?? null

  return {
    // Claude Code's id wherever a file gives it, so a row keeps its id when
    // the app cannot be asked for a poll.
    sessionId,
    title,
    project: record?.project ?? projectOf(cwd),
    branch: record?.branch ?? null,
    state,
    isUnread,
    waitingTool: waiting?.tool ?? null,
    waitingFor: waiting?.reason ?? (entry?.status === 'waiting' ? entry.waitingFor : null),
    isBlocked: state === 'waiting' && isFresh && isBlockedTurn(turn),
    ask: wrap?.ask ?? null,
    recap: wrap === null ? null : firstSentence(wrap.recap),
    phase: turn?.phase ?? null,
    planAt: progress?.at ?? 0,
    planTotal: progress?.total ?? 0,
    planStep: progress?.step ?? null,
    agentsDone: top.filter(a => a.isDone).length,
    agentsTotal: top.length,
    elapsedMin,
    sinceMin,
    added: turn?.added ?? 0,
    removed: turn?.removed ?? 0,
    isSelf: sessionId === input.selfId || (hostSessionId !== null && hostSessionId === input.selfAppId),
    // The app lists none but its own sessions.
    isTerminal: app === null && entry !== null && entry.entrypoint !== 'claude-desktop',
    hostSessionId,
    link: app?.link ?? null,
    parentId: app?.parentId ?? null,
    // The app lists sessions that are not on the board too: an idle parent still has a title.
    parentTitle: input.app?.find(one => one.sessionId === app?.parentId)?.title ?? null,
    isParentSelf: app?.parentId != null && app.parentId === input.selfAppId,
    name: app?.name ?? null,
    hasMod: record !== null,
    recent: turn?.recent.map(r => r.label).reverse() ?? [],
    agents:
      turn?.agents.map((a: AgentRecord) => ({
        id: a.agentId ?? a.id,
        parentId: a.parentId ?? null,
        description: a.description,
        label: a.label ?? a.description,
        status: a.status ?? null,
        isDone: a.isDone,
      })) ?? [],
    isAgentAction,
    action: isAgentAction ? (busyAgent.label ?? null) : (latest?.label ?? null),
    actionMin: isAgentAction || latest === null ? null : minutes(now - latest.at),
  }
}

/** Waiting and failed first, then by project; within a project stuck, running, offline, done. */
const ORDER: Record<RowState, number> = { waiting: 0, failed: 0, stuck: 1, running: 2, offline: 3, done: 4 }

const needsYou = (state: RowState): boolean => state === 'waiting' || state === 'failed'

/**
 * Merges the desktop app's session list, Claude Code's sessions files and
 * the mod's records into the rows the board shows.
 *
 * The app's list decides who is on the board where it can be read: a session
 * it lists is matched to its record by the app id the record carries, else
 * through the sessions file naming that id as its host, and shows only while
 * the app calls it live. Sessions the app does not list (a terminal's) come
 * from their sessions files as before. Without the app's list the sessions
 * files decide alone: a session whose file is gone (or whose process died)
 * has closed and drops off at once. With neither, the mod's records decide.
 */
export const buildBoard = (input: BoardInput): BoardRow[] => {
  const { app, sessions, now, stuckMs, dismissedAt } = input
  const records = new Map(input.records.filter(r => r.endedAt === null).map(r => [r.sessionId, r]))
  const rows: BoardRow[] = []
  // Claude Code session ids already on the board, or known to the app.
  const seen = new Set<string>()
  // App sessions whose record says they ended: closed since the app was asked.
  const ended = new Set(input.records.flatMap(r => (r.endedAt !== null && r.appId != null ? [r.appId] : [])))

  if (app !== null) {
    const entryOf = new Map<string, SessionEntry>()
    for (const entry of sessions ?? []) {
      if (entry.hostSessionId !== null && !entryOf.has(entry.hostSessionId)) entryOf.set(entry.hostSessionId, entry)
    }
    // After a /clear two records name one app session: the one still written wins.
    const recordOf = new Map<string, ModRecord>()
    for (const record of records.values()) {
      if (record.appId == null) continue
      const known = recordOf.get(record.appId)
      if (known === undefined || record.heartbeatAt > known.heartbeatAt) recordOf.set(record.appId, record)
    }
    const listed = new Set<string>()
    for (const one of app) {
      if (listed.has(one.sessionId)) continue
      listed.add(one.sessionId)
      const entry = entryOf.get(one.sessionId) ?? null
      const record = recordOf.get(one.sessionId) ?? (entry === null ? null : (records.get(entry.sessionId) ?? null))
      if (entry !== null) seen.add(entry.sessionId)
      if (record !== null) seen.add(record.sessionId)
      // Closed, or put away: off the board at once, whatever its files say.
      if (one.isArchived || one.live === false) continue
      if (record === null && ended.has(one.sessionId)) continue
      const state = appStateOf(one, entry, record, input)
      if (state !== null) rows.push(toRow(one, entry, record, state, input))
    }
  }

  if (sessions !== null) {
    for (const entry of app === null ? sessions : unlistedEntries(sessions, app)) {
      if (seen.has(entry.sessionId)) continue
      if (input.alive !== null && !input.alive.has(entry.pid)) continue
      seen.add(entry.sessionId)
      const record = records.get(entry.sessionId) ?? null
      const state = stateOf(entry, record, now, stuckMs, dismissedAt)
      if (state !== null) rows.push(toRow(null, entry, record, { state, isUnread: false }, input))
    }
  } else if (app === null) {
    for (const record of records.values()) {
      const state = stateOf(null, record, now, stuckMs, dismissedAt)
      if (state !== null) rows.push(toRow(null, null, record, { state, isUnread: false }, input))
    }
  }

  return rows.sort(
    (a, b) =>
      (needsYou(a.state) ? 0 : 1) - (needsYou(b.state) ? 0 : 1) ||
      (needsYou(a.state) ? 0 : a.project.localeCompare(b.project)) ||
      ORDER[a.state] - ORDER[b.state] ||
      a.title.localeCompare(b.title),
  )
}

const byProject = (a: BoardRow, b: BoardRow): number =>
  a.project.localeCompare(b.project) || a.title.localeCompare(b.title)

/**
 * The rows with each session moved to just after the one it sits under in
 * the app's sidebar, where both are among them; the rest keep their order.
 */
export const nestRows = (rows: readonly BoardRow[]): BoardRow[] => {
  const ids = new Set(rows.flatMap(r => (r.hostSessionId === null ? [] : [r.hostSessionId])))
  const children = new Map<string, BoardRow[]>()
  const roots: BoardRow[] = []
  for (const row of rows) {
    const parent = row.parentId
    if (parent !== null && parent !== row.hostSessionId && ids.has(parent)) {
      children.set(parent, [...(children.get(parent) ?? []), row])
    } else {
      roots.push(row)
    }
  }
  const placed = new Set<BoardRow>()
  const out: BoardRow[] = []
  const place = (row: BoardRow): void => {
    if (placed.has(row)) return
    placed.add(row)
    out.push(row)
    if (row.hostSessionId !== null) (children.get(row.hostSessionId) ?? []).forEach(place)
  }
  roots.forEach(place)
  // Sessions that name each other have no root among them: they keep their order.
  rows.forEach(place)
  return out
}

/** Whole minutes after it finished that an unread row stays in view while the finished section is folded. */
export const UNREAD_SHOWN_MIN = 60

/**
 * The pane's three sections: who needs you (waiting or failed), what is
 * working (stuck and offline included), what finished. A project's sessions
 * sit together, the finished ones latest first, and a session follows the
 * one it sits under when both are in a section. The finished rows come apart
 * too: those nobody has looked at that finished less than UNREAD_SHOWN_MIN
 * ago (`fresh`), which the pane lists while the section is folded, and the
 * rest (`folded`: the read ones, and unread ones left unopened for longer,
 * as a child session's often are). Opened, the section lists `done`, all of
 * them as one list, so a parent has one header or one row there. The session the pane
 * belongs to is in no section, whatever its state: the person is looking at
 * it. It still heads the rows it started (`groupsOf`).
 */
export type Sections = { urgent: BoardRow[]; working: BoardRow[]; done: BoardRow[]; fresh: BoardRow[]; folded: BoardRow[] }

const isFreshUnread = (row: BoardRow): boolean => row.isUnread && row.sinceMin !== null && row.sinceMin < UNREAD_SHOWN_MIN

export const sectionsOf = (rows: readonly BoardRow[]): Sections => {
  const others = rows.filter(r => !r.isSelf)
  const done = others.filter(r => r.state === 'done').sort((a, b) => (a.sinceMin ?? 0) - (b.sinceMin ?? 0) || byProject(a, b))
  return {
    urgent: nestRows(others.filter(r => needsYou(r.state)).sort(byProject)),
    working: nestRows(others.filter(r => r.state === 'running' || r.state === 'stuck' || r.state === 'offline').sort(byProject)),
    done: nestRows(done),
    fresh: nestRows(done.filter(isFreshUnread)),
    folded: nestRows(done.filter(r => !isFreshUnread(r))),
  }
}

/** A section's heading with how many rows it holds: `In progress 3`. */
export const countHeading = (label: string, count: number): string => `${label} ${count}`

/**
 * The finished section's heading: how many finished, how many of them nobody
 * has looked at, and the arrow of the toggle that lists the `folded` ones.
 * With none folded there is nothing to open: no arrow, and `canToggle` false.
 */
export const doneHeading = (
  total: number,
  unread: number,
  isOpen: boolean,
  s: Strings,
  folded = total - unread,
): { text: string; canToggle: boolean } => {
  const canToggle = folded > 0
  const count = unread > 0 ? ` · ${s.unreadCount(unread)}` : ''
  return { text: `${s.finished(total)}${count}${canToggle ? ` ${isOpen ? '▾' : '▸'}` : ''}`, canToggle }
}

/** How many of the rows are finished and not looked at yet. */
export const unreadCount = (rows: readonly BoardRow[]): number => rows.filter(r => r.isUnread).length

/**
 * Projects whose sessions among `rows` are on different branches: only there
 * does a row show its branch at rest, to tell the sessions apart. A session
 * whose branch is not known settles nothing.
 */
export const branchedProjects = (rows: readonly BoardRow[]): Set<string> => {
  const branches = new Map<string, Set<string>>()
  for (const row of rows) {
    if (row.branch === null || row.branch === '') continue
    branches.set(row.project, (branches.get(row.project) ?? new Set<string>()).add(row.branch))
  }
  return new Set([...branches].flatMap(([project, seen]) => (seen.size > 1 ? [project] : [])))
}

/** Project colors: mid tones readable on light and dark, none red, yellow or green, which mean a state. */
export const PROJECT_COLORS: readonly string[] = [
  '#378ADD',
  '#7F77DD',
  '#1D9E75',
  '#D4537E',
  '#85B7EB',
  '#AFA9EC',
  '#5DCAA5',
  '#ED93B1',
]

/** Which color each project got, by index into PROJECT_COLORS; kept in `$.store` and shared by every session. */
export type ColorIndex = Record<string, number>

export const parseColorIndex = (value: unknown): ColorIndex => {
  if (typeof value !== 'object' || value === null) return {}
  const index: ColorIndex = {}
  for (const [project, i] of Object.entries(value)) {
    if (Number.isInteger(i) && (i as number) >= 0 && (i as number) < PROJECT_COLORS.length) index[project] = i as number
  }
  return index
}

/**
 * Gives each project on the board that has no color yet one, and keeps it
 * from then on: a color no project on the board has, the one fewest projects
 * ever got among those (the lowest on a tie). Two projects on the board share
 * a color only once more of them show than there are colors. Null when every
 * project already has one.
 */
export const assignColors = (known: ColorIndex, projects: readonly string[]): ColorIndex | null => {
  const next = { ...known }
  let isChanged = false
  for (const project of projects) {
    if (next[project] !== undefined) continue
    const shown = new Set(projects.flatMap(p => (next[p] === undefined ? [] : [next[p]])))
    const uses = PROJECT_COLORS.map((_, i) => Object.values(next).filter(v => v === i).length)
    const free = PROJECT_COLORS.map((_, i) => i).filter(i => !shown.has(i))
    const pool = free.length > 0 ? free : PROJECT_COLORS.map((_, i) => i)
    next[project] = pool.reduce((best, i) => ((uses[i] ?? 0) < (uses[best] ?? 0) ? i : best))
    isChanged = true
  }
  return isChanged ? next : null
}

/** The colors of the projects on the board, by name. */
export const colorsOf = (index: ColorIndex, projects: readonly string[]): Record<string, string> =>
  Object.fromEntries(
    projects.flatMap((p): [string, string][] => {
      const color = index[p] === undefined ? undefined : PROJECT_COLORS[index[p]]
      return color === undefined ? [] : [[p, color]]
    }),
  )

export const ICONS: Record<RowState, string> = {
  waiting: '🔴',
  failed: '❌',
  running: '🟡',
  stuck: '⚠️',
  done: '🟢',
  offline: '⚪',
}

/**
 * The status line: `🔴1 ❌1 🟡2 ⚠️1 🟢1`; undefined when the board is empty.
 * Finished sessions count once, read or not. It counts this session too,
 * which the pane does not list, while it works or has finished; this session
 * waiting or failed is not counted.
 */
export const statusLine = (rows: readonly BoardRow[]): string | undefined => {
  const states: RowState[] = ['waiting', 'failed', 'running', 'stuck', 'done', 'offline']
  const parts = states.flatMap(s => {
    const n = rows.filter(r => r.state === s && !(needsYou(s) && r.isSelf)).length
    return n === 0 ? [] : [`${ICONS[s]}${n}`]
  })
  return parts.length === 0 ? undefined : parts.join(' ')
}

/**
 * The band above the prompt, over the other sessions: those that need you
 * (waiting, then failed, then stuck), those working, and how many finished. Null when the
 * band is off, or set to show only when needed and nothing is.
 */
export type Band = { urgent: BoardRow[]; working: BoardRow[]; doneCount: number }

export const bandOf = (rows: readonly BoardRow[], mode: BandMode): Band | null => {
  if (mode === 'off') return null
  const others = rows.filter(r => !r.isSelf)
  const urgent = [
    ...others.filter(r => r.state === 'waiting').sort(byProject),
    ...others.filter(r => r.state === 'failed').sort(byProject),
    ...others.filter(r => r.state === 'stuck').sort(byProject),
  ]
  if (mode === 'auto' && urgent.length === 0) return null
  return {
    urgent,
    working: others.filter(r => r.state === 'running').sort(byProject),
    doneCount: others.filter(r => r.state === 'done').length,
  }
}

/** Rows the detailed band lists at most. */
export const BAND_ROWS = 4

/** The detailed band's rows: who needs you, then what is working; and how many did not fit. */
export const bandRows = (band: Band): { rows: BoardRow[]; more: number } => {
  const all = [...band.urgent, ...band.working]
  const rows = all.slice(0, BAND_ROWS)
  return { rows, more: all.length - rows.length }
}

export type Transition = { kind: 'waiting' | 'failed' | 'done'; row: BoardRow }

/**
 * What changed since the last poll that another session should hear about:
 * a session that started waiting, one that failed, or one that finished.
 * Nothing on the first poll (`before` null) and nothing about this session
 * itself.
 */
export const transitions = (before: ReadonlyMap<string, RowState> | null, rows: readonly BoardRow[]): Transition[] => {
  if (before === null) return []
  return rows.flatMap((row): Transition[] => {
    if (row.isSelf) return []
    const was = before.get(row.sessionId)
    if (row.state === 'waiting' && was !== 'waiting') return [{ kind: 'waiting' as const, row }]
    if (row.state === 'failed' && was !== 'failed') return [{ kind: 'failed' as const, row }]
    if (row.state === 'done' && was !== undefined && was !== 'done') return [{ kind: 'done' as const, row }]
    return []
  })
}

export const statesOf = (rows: readonly BoardRow[]): Map<string, RowState> =>
  new Map(rows.map(r => [r.sessionId, r.state]))

/**
 * The board folder's files to delete: records, and temporary copies a crashed
 * write left behind, older than a day by mtime.
 */
export const staleFiles = (entries: readonly { name: string; mtimeMs: number }[], now: number): string[] =>
  entries
    .filter(
      e =>
        (e.name.endsWith('.json') || e.name.endsWith(`.json${TEMP_SUFFIX}`)) &&
        e.mtimeMs > 0 &&
        now - e.mtimeMs > STALE_FILE_MS,
    )
    .map(e => e.name)

// ---- Words

/** Everything `session.state` says a session can wait on. */
export const WAITING_REASONS: readonly WaitingFor[] = [
  'permission prompt',
  'input needed',
  'dialog open',
  'goal proposal',
  'sandbox request',
  'worker request',
]

/** Why a row waits, in words. */
export const waitingText = (row: BoardRow, s: Strings): string => {
  if (row.waitingTool === 'AskUserQuestion') return s.waitAnswer
  if (row.waitingTool !== null) return s.waitApprove(row.waitingTool)
  if (row.waitingFor !== null) {
    const reason = row.waitingFor.toLowerCase()
    const known = WAITING_REASONS.find(r => r === reason)
    return known === undefined ? s.waitFor(row.waitingFor) : s.waitReasons[known]
  }
  // No dialog is open: the turn closed on a question, which is the reason.
  if (row.isBlocked) return row.ask ?? s.waitAnswer
  return s.waitInput
}

/** Why a row needs you: what it waits for, that it failed, or how long it has been stuck. */
export const urgentText = (row: BoardRow, s: Strings): string =>
  row.state === 'stuck' ? s.stuck(s.minutes(row.sinceMin ?? 0)) : row.state === 'failed' ? s.failed : waitingText(row, s)

/** What the detailed band leaves out: rows past its last, and the finished sessions; null when nothing. */
export const restText = (band: Band, more: number, s: Strings): string | null => {
  const parts = [...(more > 0 ? [s.more(more)] : []), ...(band.doneCount > 0 ? [s.doneCount(band.doneCount)] : [])]
  return parts.length === 0 ? null : parts.join(' · ')
}

/** How many other sessions work and finished: `2 in progress · 3 done`; null when none. */
export const countsText = (band: Band, s: Strings): string | null => {
  const parts = [
    ...(band.working.length > 0 ? [s.workingCount(band.working.length)] : []),
    ...(band.doneCount > 0 ? [s.doneCount(band.doneCount)] : []),
  ]
  return parts.length === 0 ? null : parts.join(' · ')
}

const agoText = (minutes: number | null, s: Strings): string =>
  (minutes ?? 0) === 0 ? s.justNow : s.ago(s.minutes(minutes ?? 0))

/** A row's top right: time for work, how long when stuck or offline, when it finished. */
export const metaText = (row: BoardRow, s: Strings): string =>
  row.state === 'stuck'
    ? s.stuck(s.minutes(row.sinceMin ?? 0))
    : row.state === 'offline'
      ? s.offline(s.minutes(row.sinceMin ?? 0))
      : row.state === 'done'
        ? agoText(row.sinceMin, s)
        : row.elapsedMin === null
          ? ''
          : row.elapsedMin === 0
            ? s.justStarted
            : s.minutes(row.elapsedMin)

/** `agents 1/2`, or null for a turn that started none. */
export const agentsText = (row: BoardRow, s: Strings): string | null =>
  row.agentsTotal > 0 ? s.agents(row.agentsDone, row.agentsTotal) : null

// ---- Fitting a line

/** Cells a character takes: two for wide ones (CJK, fullwidth, emoji), one for the rest. */
const charWidth = (ch: string): number => {
  const c = ch.codePointAt(0) ?? 0
  const isWide =
    (c >= 0x1100 && c <= 0x115f) ||
    (c >= 0x2e80 && c <= 0xa4cf) ||
    (c >= 0xac00 && c <= 0xd7a3) ||
    (c >= 0xf900 && c <= 0xfaff) ||
    (c >= 0xfe30 && c <= 0xfe4f) ||
    (c >= 0xff00 && c <= 0xff60) ||
    (c >= 0xffe0 && c <= 0xffe6) ||
    (c >= 0x1f300 && c <= 0x1faff) ||
    (c >= 0x20000 && c <= 0x3fffd)
  return isWide ? 2 : 1
}

/** Cells a string takes. */
export const textWidth = (text: string): number => {
  let w = 0
  for (const ch of text) w += charWidth(ch)
  return w
}

/** The text cut to `cols` cells, an ellipsis where it was cut. */
export const fit = (text: string, cols: number): string => {
  if (textWidth(text) <= cols) return text
  if (cols <= 0) return ''
  let out = ''
  let w = 0
  for (const ch of text) {
    const cw = charWidth(ch)
    if (w + cw > cols - 1) break
    out += ch
    w += cw
  }
  return `${out}…`
}

/**
 * The parts of one line, cut to `cols` cells together: the part at `shrink`
 * gives way first (down to a few cells), then the line is cut at its end, the
 * parts past the cut left empty. The surface then never has to wrap or cut.
 */
export const fitParts = <const T extends readonly string[]>(parts: T, cols: number, shrink = 0): { [K in keyof T]: string } =>
  fitList(parts, cols, shrink) as { [K in keyof T]: string }

const fitList = (parts: readonly string[], cols: number, shrink: number): string[] => {
  const over = parts.reduce((sum, p) => sum + textWidth(p), 0) - cols
  if (over <= 0) return [...parts]
  const out = [...parts]
  const target = out[shrink] ?? ''
  const width = textWidth(target)
  out[shrink] = fit(target, Math.max(width - over, Math.min(width, 6)))
  let budget = cols
  return out.map(p => {
    const kept = fit(p, budget)
    budget -= textWidth(kept)
    return kept
  })
}

/** Cells the hover line gives a branch at most. */
export const HOVER_BRANCH_CELLS = 24

/**
 * What shows when the pointer is on a row: branch, how long a finished turn
 * took, lines changed, and last (the line is cut there) how a finished turn
 * summed itself up.
 */
export const hoverText = (row: BoardRow, s: Strings): string | null => {
  const parts = [
    ...(row.branch === null ? [] : [fit(row.branch, HOVER_BRANCH_CELLS)]),
    ...(row.state === 'done' && row.elapsedMin !== null ? [s.took(s.minutes(row.elapsedMin))] : []),
    ...(row.added > 0 || row.removed > 0 ? [`+${row.added} −${row.removed}`] : []),
    ...(row.state === 'done' && row.recap !== null ? [row.recap] : []),
  ]
  return parts.length === 0 ? null : parts.join(' · ')
}

/**
 * What shows when the pointer is on a finished row, whose one line at rest
 * is its title: where it is, how long the turn took, lines changed, the
 * question the turn left, and last (the line is cut there) its summary.
 */
export const doneHoverText = (row: BoardRow, s: Strings): string =>
  [
    row.project,
    ...(row.branch === null ? [] : [fit(row.branch, HOVER_BRANCH_CELLS)]),
    ...(row.elapsedMin === null ? [] : [s.took(s.minutes(row.elapsedMin))]),
    ...(row.added > 0 || row.removed > 0 ? [`+${row.added} −${row.removed}`] : []),
    ...(row.ask === null ? [] : [row.ask]),
    ...(row.recap === null ? [] : [row.recap]),
  ].join(' · ')

/**
 * Whether a new turn carries on the last one rather than starting new work:
 * a background task's notice woke the session, or its subagents still run.
 */
export const continuesTurn = (turn: TurnRecord | null, text: string): turn is TurnRecord =>
  turn !== null && (/<task-notification\b/i.test(text) || turn.agents.some(a => !a.isDone))

/**
 * The turn a session starts: the last one again when it continues, else a
 * new one. Either way the last turn's wrap-up is over.
 */
export const startTurn = (turn: TurnRecord | null, id: string, text: string, now: number): TurnRecord =>
  continuesTurn(turn, text)
    ? { ...turn, id, endedAt: null, isAborted: false, lastActivityAt: now, wrap: null }
    : newTurn(id, text, now)

/**
 * The record as its session's turn starts. The task list is kept, since a
 * call of the new turn may only move it on, but it belongs to the turn that
 * last touched it: a turn carried on takes it along, a new turn shows none
 * until it writes or moves it.
 */
export const withTurnStart = (record: ModRecord, id: string, text: string, now: number): ModRecord => {
  const plan = record.plan ?? null
  const last = record.turn
  const isCarried = continuesTurn(last, text) && plan !== null && plan.turnId === last.id
  return {
    ...record,
    waiting: null,
    turn: startTurn(last, id, text, now),
    ...(plan === null ? {} : { plan: isCarried ? { ...plan, turnId: id } : plan }),
  }
}

/** A row's bar, its two parts apart so the lit one can take a color. */
export type PhaseBar = { filled: string; empty: string }

const showsBar = (row: BoardRow): boolean => row.state === 'running' || row.state === 'stuck' || row.state === 'waiting'

/** The phase bar before a working row's detail line; null for a row not working or with no phase yet. */
export const phaseBar = (row: BoardRow): PhaseBar | null => {
  if (row.phase === null || !showsBar(row)) return null
  const n = PHASES.indexOf(row.phase) + 1
  return { filled: '■'.repeat(n), empty: '□'.repeat(PHASES.length - n) }
}

/** Steps a task-list bar draws at most; a longer list lights the same share of this many. */
export const PLAN_BAR_STEPS = 8

/**
 * The task-list bar: one step per item, lit up to the one in progress; null
 * for a row with no list. Past PLAN_BAR_STEPS items the bar keeps that many
 * steps and lights the same share: at least one once work began, and not all
 * before the last item is reached.
 */
export const planBar = (row: BoardRow): PhaseBar | null => {
  if (row.planTotal <= 0 || !showsBar(row)) return null
  const cells = Math.min(row.planTotal, PLAN_BAR_STEPS)
  const at = Math.min(row.planAt, row.planTotal)
  const share = Math.round((at / row.planTotal) * cells)
  const lit = at <= 0 ? 0 : at >= row.planTotal ? cells : Math.min(cells - 1, Math.max(1, share))
  return { filled: '■'.repeat(lit), empty: '□'.repeat(cells - lit) }
}

/** The bar a row draws: its task list's when it has one, else its phase's. */
export const barOf = (row: BoardRow): PhaseBar | null => planBar(row) ?? phaseBar(row)

export const PHASE_BAR_WIDTH = 40
export const PHASE_BAR_HEIGHT = 6

/** Lit steps take the state's color: amber working, orange stuck, red waiting. */
const BAR_COLORS = { running: '#EF9F27', stuck: '#D85A30', waiting: '#E24B4A', track: '#8F8B8340' }

/** Steps the bar picture draws apart at most: more would be slivers, so a longer list is one bar lit by its share. */
export const BAR_PICTURE_STEPS = 5

/**
 * A bar as a picture across a fixed width, lit in the state's color: rounded
 * steps, or for a task list past BAR_PICTURE_STEPS items one bar lit as far
 * as the list got.
 */
const svgOf = (bar: PhaseBar, row: BoardRow): string => {
  const lit = row.state === 'waiting' ? BAR_COLORS.waiting : row.state === 'stuck' ? BAR_COLORS.stuck : BAR_COLORS.running
  const cells = bar.filled.length + bar.empty.length
  const rect = (x: number, width: number, fill: string): string =>
    `<rect x="${x}" y="0" width="${width}" height="${PHASE_BAR_HEIGHT}" rx="2" fill="${fill}"/>`
  let steps: string[]
  if (row.planTotal > BAR_PICTURE_STEPS) {
    const share = Math.min(1, Math.max(0, row.planAt / row.planTotal))
    // Enough to see once work began; whole only at the last item.
    const width = share <= 0 ? 0 : share >= 1 ? PHASE_BAR_WIDTH : Math.min(PHASE_BAR_WIDTH - 4, Math.max(4, Math.round(share * PHASE_BAR_WIDTH)))
    steps = [rect(0, PHASE_BAR_WIDTH, BAR_COLORS.track), ...(width > 0 ? [rect(0, width, lit)] : [])]
  } else {
    const gap = 2
    const w = (PHASE_BAR_WIDTH - gap * (cells - 1)) / cells
    steps = Array.from({ length: cells }, (_, i) => rect(i * (w + gap), w, i < bar.filled.length ? lit : BAR_COLORS.track))
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${PHASE_BAR_WIDTH}" height="${PHASE_BAR_HEIGHT}" viewBox="0 0 ${PHASE_BAR_WIDTH} ${PHASE_BAR_HEIGHT}">${steps.join('')}</svg>`
}

/** The phase bar as a picture: four rounded steps, lit up to the phase reached in the state's color. */
export const phaseBarSvg = (row: BoardRow): string | null => {
  const bar = phaseBar(row)
  return bar === null ? null : svgOf(bar, row)
}

/** The row's bar as a picture, the same size whichever it is: its task list's, else its phase's. */
export const barSvg = (row: BoardRow): string | null => {
  const bar = barOf(row)
  return bar === null ? null : svgOf(bar, row)
}

/** Cells the bar picture is given in a line, its margin included. */
export const BAR_CELLS = 6

/**
 * The words after a row's bar, and the cells the bar takes. A row with a
 * task list reads `2/5`, then the step in progress (`step`, the part to cut
 * first when the line is short), then the agents (`tail`). A row without
 * reads its phase and the agents, all in `text`.
 */
export type Progress = { text: string; barCells: number; step?: string; tail?: string }

/** A row's progress in the pieces a line cuts apart: what never gives way, the step, the agents. */
const progressParts = (
  row: BoardRow,
  s: Strings,
  hasPicture: boolean,
): { head: string; step: string; tail: string; barCells: number; hasPlan: boolean } => {
  const bar = barOf(row)
  const barCells = bar === null ? 0 : hasPicture ? BAR_CELLS : bar.filled.length + bar.empty.length
  const lead = bar === null ? '' : ' '
  const agents = agentsText(row, s)
  const tail = agents === null ? '' : ` · ${agents}`
  if (row.planTotal > 0) {
    const step = row.planStep === null ? '' : ` ${row.planStep}`
    return { head: `${lead}${row.planAt}/${row.planTotal}`, step, tail, barCells, hasPlan: true }
  }
  const phase = row.phase === null ? s.running : s.steps[row.phase]
  return { head: `${lead}${phase}`, step: '', tail, barCells, hasPlan: false }
}

export const progressOf = (row: BoardRow, s: Strings, hasPicture: boolean): Progress => {
  const { head, step, tail, barCells, hasPlan } = progressParts(row, s, hasPicture)
  return hasPlan ? { text: head, barCells, step, tail } : { text: `${head}${tail}`, barCells }
}

/** A row's progress as one string. */
export const progressText = (progress: Progress): string => `${progress.text}${progress.step ?? ''}${progress.tail ?? ''}`

/**
 * What a working row is doing: its latest action and when it began (a stuck
 * row says how long already), or what its subagent says it is doing.
 */
export const actionText = (row: BoardRow, s: Strings): string | null => {
  if (row.action === null) return null
  if (row.isAgentAction) return s.agentAction(row.action)
  if (row.state === 'stuck' || row.actionMin === null) return row.action
  return s.actionAt(row.action, row.actionMin === 0 ? s.justNow : s.ago(s.minutes(row.actionMin)))
}

/**
 * A working row's latest action as the pane draws it, cut to `cols`, and
 * whether it shows only while the pointer is on the row. A row whose second
 * line carries a task-list step says what it is doing there, so its action
 * waits for the hover; where the surface has none (`hasHover` false) every
 * row keeps the line. A row with no task list keeps it, the action being the
 * only word on what it does, and so does a stuck row, where it stopped being
 * the point. A subagent's word in the action's place follows the same rule,
 * and is left out of the hover, which lists the running subagents itself.
 */
export const actionLine = (
  row: BoardRow,
  s: Strings,
  cols: number,
  hasHover: boolean,
): { text: string; isOnHover: boolean } | null => {
  const text = actionText(row, s)
  if (text === null) return null
  const isOnHover = hasHover && row.planTotal > 0 && row.state !== 'stuck'
  if (isOnHover && row.isAgentAction) return null
  return { text: fit(text, Math.max(0, cols)), isOnHover }
}

// ---- Laying out the pane's rows

/** Cells one level of nesting moves a row to the right, and the levels drawn at most: a deeper row stays at the last. */
export const INDENT_CELLS = 2
export const MAX_INDENT_LEVELS = 2
/** Drawn dim before the title of a row that sits under the one above it. */
export const GUIDE = '└'
/** Drawn before the title of a finished row nobody has looked at yet, and the cells it takes with its gap. */
export const UNREAD_DOT = '●'
export const UNREAD_DOT_CELLS = 2

/** A row of a section with how deep it sits under the rows above it, and the cells that moves it. */
export type Placed = { row: BoardRow; depth: number; indent: number }

/**
 * Whether a row's parent is known by title though no row of the section is
 * that parent: it is idle and off the board, or in another section. Such a
 * row is drawn under a header line that names the parent.
 */
const isHeaded = (row: BoardRow, shown: ReadonlySet<string>): boolean =>
  row.parentId !== null && row.parentId !== row.hostSessionId && !shown.has(row.parentId) && (row.parentTitle ?? '') !== ''

/**
 * A section's rows, in `nestRows` order, with their depth: one more than the
 * session a row sits under, where that session is drawn above it in the same
 * section; one under a header that stands for a parent not in the section;
 * else none. The indent stops growing at MAX_INDENT_LEVELS.
 */
export const placeRows = (rows: readonly BoardRow[]): Placed[] => {
  const shown = new Set(rows.flatMap(r => (r.hostSessionId === null ? [] : [r.hostSessionId])))
  const depthOf = new Map<string, number>()
  return rows.map(row => {
    const above = row.parentId === null || row.parentId === row.hostSessionId ? undefined : depthOf.get(row.parentId)
    const depth = above !== undefined ? above + 1 : isHeaded(row, shown) ? 1 : 0
    if (row.hostSessionId !== null) depthOf.set(row.hostSessionId, depth)
    return { row, depth, indent: Math.min(depth, MAX_INDENT_LEVELS) * INDENT_CELLS }
  })
}

/**
 * The line that stands for a parent with no row in the section: its id in
 * the app, its title, and whether it is the session the pane belongs to.
 */
export type Header = { parentId: string; title: string; isSelf: boolean }

/**
 * Rows drawn together: a header and the rows under it, or a row at the left
 * edge and the rows under it. `project` is the one the group states once:
 * under a header, the project all its rows share, else null; else the first
 * row's. A row of that project other than the one that states it leaves its
 * own out (`statesProject`).
 */
export type Group = { header: Header | null; rows: Placed[]; project: string | null }

/**
 * A section's rows in groups. A row at the left edge opens a group and the
 * rows under it follow. Rows whose parent has no row in the section but a
 * known title share one group under a header for that parent, placed where
 * the first of them stood, each followed by the rows under it.
 */
export const groupsOf = (rows: readonly BoardRow[]): Group[] => {
  const shown = new Set(rows.flatMap(r => (r.hostSessionId === null ? [] : [r.hostSessionId])))
  const groups: Group[] = []
  const headed = new Map<string, Group>()
  let current: Group | undefined
  for (const placed of placeRows(rows)) {
    const { row, depth } = placed
    if (depth === 1 && row.parentId !== null && isHeaded(row, shown)) {
      current = headed.get(row.parentId)
      if (current === undefined) {
        current = {
          header: { parentId: row.parentId, title: row.parentTitle ?? '', isSelf: row.isParentSelf === true },
          rows: [],
          project: null,
        }
        headed.set(row.parentId, current)
        groups.push(current)
      }
    } else if (depth === 0 || current === undefined) {
      current = { header: null, rows: [], project: row.project }
      groups.push(current)
    }
    current.rows.push(placed)
  }
  for (const group of groups) {
    if (group.header === null) continue
    const first = group.rows[0]?.row.project ?? null
    group.project = first !== null && group.rows.every(p => p.row.project === first) ? first : null
  }
  return groups
}

/**
 * Whether a row of a group names its project itself: the first row of a
 * group without a header does, and any row of another project than the one
 * the group states.
 */
export const statesProject = (group: Group, placed: Placed): boolean =>
  group.project === null || placed.row.project !== group.project || (group.header === null && group.rows[0] === placed)

/**
 * The finished section's groups, the one with the latest finish first. The
 * rows of a group keep their order: a parent, then the rows under it.
 */
export const latestFirst = (groups: readonly Group[]): Group[] => {
  // A finish with no time known counts as just now, as where the rows are ordered.
  const latest = (group: Group): number => Math.min(...group.rows.map(p => p.row.sinceMin ?? 0))
  return groups
    .map((group, i) => ({ group, i, at: latest(group) }))
    .sort((a, b) => (a.at === b.at ? a.i - b.i : a.at < b.at ? -1 : 1))
    .map(one => one.group)
}

/** Cells a header's title keeps while the project beside it wants the room. */
const HEADER_TITLE_KEEP = 12

/**
 * A title and the project stated beside it on one line, cut to `cols`: the
 * project gives way first, cut and then left out where only a stub of it
 * would show; only then is the title cut. `project` null or empty for none.
 */
export const titleParts = (title: string, project: string | null, cols: number): { title: string; sep: string; project: string } => {
  const room = Math.max(0, cols)
  const name = project ?? ''
  const left = room - textWidth(title) - textWidth(SEP)
  const shown = name === '' || left < Math.min(textWidth(name), PROJECT_MIN) ? '' : fit(name, left)
  const sep = shown === '' ? '' : SEP
  return { title: fit(title, room - textWidth(sep) - textWidth(shown)), sep, project: shown }
}

/**
 * A header's line in its parts, cut together to `cols` less the cells a
 * control beside it takes: the parent's title; where it is the pane's own
 * session the mark that says so, kept whole; and the project its rows share
 * (`project`, null for none), led by its separator. The title gives way
 * first, down to a dozen cells; then the project is cut, and left out where
 * only a stub of it would show. With `keepsTitle`, as in the finished
 * section where the title is what tells a session, the project gives way
 * first and the title is cut only once it is gone.
 */
export const headerParts = (
  header: Header,
  project: string | null,
  s: Strings,
  cols: number,
  controlCells = 0,
  keepsTitle = false,
): { title: string; mark: string; sep: string; project: string } => {
  const mark = header.isSelf ? ` · ${s.here}` : ''
  const room = Math.max(0, cols - controlCells - textWidth(mark))
  if (keepsTitle) return { ...titleParts(header.title, project, room), mark }
  const name = project ?? ''
  const keep = Math.min(textWidth(header.title), HEADER_TITLE_KEEP)
  const left = room - keep - textWidth(SEP)
  const shown = name === '' || left < Math.min(textWidth(name), PROJECT_MIN) ? '' : fit(name, left)
  const sep = shown === '' ? '' : SEP
  return { title: fit(header.title, room - textWidth(sep) - textWidth(shown)), mark, sep, project: shown }
}

/**
 * A header's line with no project, cut to `cols` less the cells a control
 * beside it takes: the parent's title, and where it is the pane's own
 * session the mark that says so, which is kept whole.
 */
export const headerLine = (header: Header, s: Strings, cols: number, controlCells = 0): string => {
  const mark = header.isSelf ? ` · ${s.here}` : ''
  return `${fit(header.title, Math.max(0, cols - controlCells - textWidth(mark)))}${mark}`
}

const SEP = ' · '
/** Cells a project name keeps at the least, and a branch before it is left out. */
const PROJECT_MIN = 6
const BRANCH_MIN = 6
/** Cells a branch is sure of while a step text or a question wants the room. */
const BRANCH_KEEP = 12
/** A step text or a hover line's rest cut shorter than this says nothing: it is left out. */
const STUB_CELLS = 6

/**
 * What follows a row's project: its branch, shown where the project's
 * sessions are on different branches, and its mark (`terminal`), each led by
 * its separator.
 */
export type Tags = { branch: string | null; marks: string }

/**
 * Where a row is, cut to `cols`: the project, then its tags. The branch
 * gives way first, cut and then left out; only then is the project name
 * shortened. The marks are cut last. A row whose group states the project
 * for it passes none, and the line is its tags alone, or empty.
 */
export const placeOf = (project: string, tags: Tags, cols: number): { project: string; tags: string } => {
  const branch = tags.branch ?? ''
  const room = cols - textWidth(project) - textWidth(tags.marks) - (project === '' ? 0 : textWidth(SEP))
  const shown = branch === '' || room < Math.min(textWidth(branch), BRANCH_MIN) ? '' : fit(branch, room)
  const after = `${shown === '' ? '' : SEP}${shown}${tags.marks}`
  // With no project before them the tags open the line: no separator leads them.
  const rest = project === '' && after.startsWith(SEP) ? after.slice(SEP.length) : after
  const [shownProject, shownTags] = fitParts([project, rest], Math.max(0, cols), 0)
  return { project: shownProject, tags: shownTags }
}

/** Cells a row's place wants while something after it asks for room too: the project whole, the branch in part. */
const placeWidth = (project: string, tags: Tags): number =>
  textWidth(project) +
  textWidth(tags.marks) +
  (tags.branch === null || tags.branch === ''
    ? 0
    : // With no project before it the branch opens the line, with no separator.
      (project === '' ? 0 : textWidth(SEP)) + Math.min(textWidth(tags.branch), BRANCH_KEEP))

/** `text` cut to `room`, or nothing where only a stub of it would be left. */
const fitOrDrop = (text: string, room: number): string => (room >= Math.min(textWidth(text), STUB_CELLS) ? fit(text, room) : '')

/**
 * A working row's second line, cut to `cols` cells with the bar: the project,
 * its tags, then after the bar `2/5`, the step and the agents (`detail`).
 * The step text gives way first, down to nothing; then the branch; then the
 * project name, to a few cells; then the agents go. The bar and the count
 * (or the phase) are never cut. With `hasProject` false the project is left
 * out, its group having stated it, and the step has that room.
 */
export type WorkingLine = { project: string; tags: string; sep: string; detail: string; barCells: number }

export const workingLine = (
  row: BoardRow,
  s: Strings,
  tags: Tags,
  cols: number,
  hasPicture: boolean,
  hasProject = true,
): WorkingLine => {
  const project = hasProject ? row.project : ''
  const parts = progressParts(row, s, hasPicture)
  const room = Math.max(0, cols - parts.barCells)
  const head = textWidth(parts.head)
  const sep = textWidth(SEP)
  const tail = head + textWidth(parts.tail) + Math.min(textWidth(project), PROJECT_MIN) + sep <= room ? parts.tail : ''
  const step = fitOrDrop(parts.step, room - head - textWidth(tail) - sep - placeWidth(project, tags))
  const detail = `${parts.head}${step}${tail}`
  const left = Math.max(0, room - textWidth(detail))
  const place = placeOf(project, tags, left - sep)
  const placed = textWidth(place.project + place.tags)
  // Nothing before the bar: nothing to set it off from.
  const [shownSep] = placed === 0 ? [''] : fitParts([SEP], Math.max(0, left - placed))
  return { ...place, sep: shownSep, detail, barCells: parts.barCells }
}

/**
 * A row that needs you, its lines under the title cut to `cols`: where it
 * is (empty for a row whose group states its project and that has no tag),
 * and on a line of its own why it needs you.
 */
export const urgentLine = (
  row: BoardRow,
  s: Strings,
  tags: Tags,
  cols: number,
  hasProject = true,
): { project: string; tags: string; reason: string } => ({
  ...placeOf(hasProject ? row.project : '', tags, cols),
  reason: fit(urgentText(row, s), Math.max(0, cols)),
})

/**
 * A finished row's second line where the surface has no hover and the row
 * left a question, cut to `cols`: where it is, then the question. The
 * question gives way first, then the branch, then the project. With
 * `hasProject` false the project, which the row's first line or its group
 * states, is left out. Elsewhere these are in the row's hover line.
 */
export const doneLine = (row: BoardRow, tags: Tags, cols: number, hasProject = true): { place: string; ask: string } => {
  const project = hasProject ? row.project : ''
  const ask = row.ask === null ? '' : fitOrDrop(`${SEP}${row.ask}`, cols - placeWidth(project, tags))
  const place = placeOf(project, tags, cols - textWidth(ask))
  const where = place.project + place.tags
  // Nothing before the question: it opens the line.
  return where === '' && ask !== '' ? { place: '', ask: fit(row.ask ?? '', Math.max(0, cols)) } : { place: where, ask }
}

/**
 * The line shown while the pointer is on a row, cut to `cols`: the four
 * phases for a row whose bar is theirs (a task list's own bar already says
 * how far it got), left out where they do not fit, then `hoverText`, or for
 * a finished row `doneHoverText`. Null when there is nothing to show.
 */
export type HoverLine = { hasSteps: boolean; text: string }

export const hoverLine = (row: BoardRow, s: Strings, cols: number): HoverLine | null => {
  const text = row.state === 'done' ? doneHoverText(row, s) : hoverText(row, s)
  const stepsWidth = textWidth(PHASES.map(p => s.steps[p]).join(' › '))
  const hasSteps = row.phase !== null && row.state !== 'done' && row.planTotal === 0 && stepsWidth <= cols
  if (text === null) return hasSteps ? { hasSteps, text: '' } : null
  if (!hasSteps) return { hasSteps, text: fit(text, Math.max(0, cols)) }
  const room = cols - stepsWidth
  return { hasSteps, text: room < STUB_CELLS ? '' : fit(`${SEP}${text}`, room) }
}

/** Lines the hover gives a row's running subagents at most. */
export const AGENT_LINES = 3

/**
 * A row's subagents still running, one line each for the hover, cut to
 * `cols`: one the main loop started, then those it started in turn, a step
 * (`indent` cells) to the right. Past `max` lines the last one ends in how
 * many more there are (`+2`).
 */
export const agentLines = (row: BoardRow, cols: number, max = AGENT_LINES): { text: string; indent: number }[] => {
  const running = (row.agents ?? []).filter(a => !a.isDone && (a.label || a.description) !== '')
  const ids = new Set(running.map(a => a.id))
  const isTop = (a: (typeof running)[number]): boolean => a.parentId === null || a.parentId === a.id || !ids.has(a.parentId)
  const ordered: { label: string; indent: number }[] = []
  const placed = new Set<string>()
  const place = (a: (typeof running)[number], indent: number): void => {
    if (placed.has(a.id)) return
    placed.add(a.id)
    ordered.push({ label: a.label || a.description, indent })
    running.filter(b => b.parentId === a.id).forEach(b => place(b, INDENT_CELLS))
  }
  running.filter(isTop).forEach(a => place(a, 0))
  // Agents that name each other have no top among them: they keep their order.
  running.forEach(a => place(a, 0))
  const shown = ordered.slice(0, Math.max(1, max))
  const more = ordered.length - shown.length
  return shown.map(({ label, indent }, i) => {
    const suffix = more > 0 && i === shown.length - 1 ? ` +${more}` : ''
    return { text: `${fit(label, Math.max(0, cols - indent - textWidth(suffix)))}${suffix}`, indent }
  })
}
