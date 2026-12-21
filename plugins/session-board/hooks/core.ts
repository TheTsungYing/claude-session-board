import type {
  AgentRecord,
  BandDetail,
  BandMode,
  BoardRow,
  Language,
  ModRecord,
  Phase,
  RowState,
  SessionEntry,
  Settings,
  TurnRecord,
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

/** Actions a turn keeps for the details. */
export const MAX_RECENT = 6
/** Characters of the prompt a turn keeps. */
export const MAX_TEXT = 120

export const LANGUAGES: readonly Language[] = ['en', 'zh-TW']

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
  agents:
    tool === 'Agent'
      ? [...turn.agents, { id: '', description: oneLine(field(input, 'description') ?? 'Agent', 60), agentId: null, isDone: false }]
      : turn.agents,
})

/** Names the Agent call `toolUseId` just started (the last nameless agent). */
export const withAgentCall = (turn: TurnRecord, toolUseId: string): TurnRecord => {
  const at = turn.agents.findLastIndex(a => a.id === '')
  if (at < 0) return turn
  return { ...turn, agents: turn.agents.map((a, i) => (i === at ? { ...a, id: toolUseId } : a)) }
}

/** Ties an Agent call to the subagent id its result named. */
export const withAgentId = (
  turn: TurnRecord,
  toolUseId: string,
  agentId: string | null,
  finished: ReadonlySet<string>,
): TurnRecord => ({
  ...turn,
  agents: turn.agents.map(a =>
    a.id === toolUseId ? { ...a, agentId, isDone: a.isDone || (agentId !== null && finished.has(agentId)) } : a,
  ),
})

export const withAgentDone = (turn: TurnRecord, agentId: string): TurnRecord =>
  turn.agents.some(a => a.agentId === agentId)
    ? { ...turn, agents: turn.agents.map(a => (a.agentId === agentId ? { ...a, isDone: true } : a)) }
    : turn

export const withLines = (turn: TurnRecord, delta: { added: number; removed: number }): TurnRecord =>
  delta.added === 0 && delta.removed === 0
    ? turn
    : { ...turn, added: turn.added + delta.added, removed: turn.removed + delta.removed }

// ---- The board

export type BoardInput = {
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
  // The mod sees a dialog open at once; the sessions file says so ~2 s later.
  // A later status than the dialog (auto mode approved it) overrides it.
  const isModWaiting =
    record?.waiting != null && isFresh && (entry === null || (entry.statusUpdatedAt ?? 0) <= record.waiting.since)

  if (entry?.status === 'waiting' || isModWaiting) return 'waiting'

  if (record !== null && !isFresh) {
    return isRunning(record.turn) || entry?.status === 'busy' ? 'offline' : null
  }

  const turn = record?.turn ?? null
  // The mod knows a turn's start and end first; a sessions file idle well
  // after the turn's last activity means the mod missed the end.
  const isMissedEnd =
    isRunning(turn) &&
    entry?.status === 'idle' &&
    (entry.statusUpdatedAt ?? 0) > turn.lastActivityAt + 10 * SECOND
  // Background subagents keep working after the main loop's turn ends. One
  // whose end went unseen stops counting once its activity goes quiet.
  const hasPendingAgents =
    turn !== null && turn.agents.some(a => !a.isDone) && now - turn.lastActivityAt <= stuckMs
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

const isPlaceholderName = (name: string | null): boolean => name === null || /^new session$/i.test(name)

const toRow = (
  entry: SessionEntry | null,
  record: ModRecord | null,
  state: RowState,
  input: BoardInput,
): BoardRow => {
  const { now } = input
  const turn = record?.turn ?? null
  const cwd = record?.cwd ?? entry?.cwd ?? ''
  const name = entry?.name ?? null
  const title = !isPlaceholderName(name)
    ? (name ?? '')
    : turn !== null && turn.text !== ''
      ? oneLine(turn.text, 50)
      : (name ?? projectOf(cwd))
  const busySince = turn?.startedAt ?? (entry?.status === 'busy' ? entry.statusUpdatedAt : null)
  const waitingTool = record?.waiting != null && now - record.heartbeatAt <= OFFLINE_MS ? record.waiting.tool : null

  let elapsedMin: number | null = null
  let sinceMin: number | null = null
  if (state === 'running' || state === 'stuck' || state === 'waiting') {
    elapsedMin = busySince === null ? null : minutes(now - busySince)
  }
  if (state === 'stuck' && turn !== null) sinceMin = minutes(now - turn.lastActivityAt)
  if (state === 'done' && turn?.endedAt != null) {
    elapsedMin = minutes(turn.endedAt - turn.startedAt)
    sinceMin = minutes(now - turn.endedAt)
  }
  if (state === 'offline' && record !== null) sinceMin = minutes(now - record.heartbeatAt)
  const latest = state === 'running' || state === 'stuck' ? (turn?.recent.at(-1) ?? null) : null

  return {
    sessionId: record?.sessionId ?? entry?.sessionId ?? '',
    title,
    project: record?.project ?? projectOf(cwd),
    branch: record?.branch ?? null,
    state,
    waitingTool,
    waitingFor: entry?.status === 'waiting' ? entry.waitingFor : null,
    phase: turn?.phase ?? null,
    agentsDone: turn?.agents.filter(a => a.isDone).length ?? 0,
    agentsTotal: turn?.agents.length ?? 0,
    elapsedMin,
    sinceMin,
    added: turn?.added ?? 0,
    removed: turn?.removed ?? 0,
    isSelf: (record?.sessionId ?? entry?.sessionId) === input.selfId,
    isTerminal: entry !== null && entry.entrypoint !== 'claude-desktop',
    hostSessionId: entry?.hostSessionId ?? null,
    hasMod: record !== null,
    recent: turn?.recent.map(r => r.label).reverse() ?? [],
    agents: turn?.agents.map((a: AgentRecord) => ({ description: a.description, isDone: a.isDone })) ?? [],
    action: latest?.label ?? null,
    actionMin: latest === null ? null : minutes(now - latest.at),
  }
}

/** Waiting first, then by project; within a project stuck, running, offline, done. */
const ORDER: Record<RowState, number> = { waiting: 0, stuck: 1, running: 2, offline: 3, done: 4 }

/**
 * Merges Claude Code's sessions files with the mod's records into the rows
 * the board shows. A session whose sessions file is gone (or whose process
 * died) has closed and drops off at once; when the sessions files cannot be
 * read at all, the mod's records alone decide.
 */
export const buildBoard = (input: BoardInput): BoardRow[] => {
  const { sessions, now, stuckMs, dismissedAt } = input
  const records = new Map(input.records.filter(r => r.endedAt === null).map(r => [r.sessionId, r]))
  const rows: BoardRow[] = []

  if (sessions === null) {
    for (const record of records.values()) {
      const state = stateOf(null, record, now, stuckMs, dismissedAt)
      if (state !== null) rows.push(toRow(null, record, state, input))
    }
  } else {
    const seen = new Set<string>()
    for (const entry of sessions) {
      if (seen.has(entry.sessionId)) continue
      if (input.alive !== null && !input.alive.has(entry.pid)) continue
      seen.add(entry.sessionId)
      const record = records.get(entry.sessionId) ?? null
      const state = stateOf(entry, record, now, stuckMs, dismissedAt)
      if (state !== null) rows.push(toRow(entry, record, state, input))
    }
  }

  return rows.sort(
    (a, b) =>
      (a.state === 'waiting' ? 0 : 1) - (b.state === 'waiting' ? 0 : 1) ||
      (a.state === 'waiting' ? 0 : a.project.localeCompare(b.project)) ||
      ORDER[a.state] - ORDER[b.state] ||
      a.title.localeCompare(b.title),
  )
}

const byProject = (a: BoardRow, b: BoardRow): number =>
  a.project.localeCompare(b.project) || a.title.localeCompare(b.title)

/**
 * The pane's three sections: who waits for you, what is working (stuck and
 * offline included), what finished. A project's sessions sit together; the
 * finished ones latest first.
 */
export type Sections = { urgent: BoardRow[]; working: BoardRow[]; done: BoardRow[] }

export const sectionsOf = (rows: readonly BoardRow[]): Sections => ({
  urgent: rows.filter(r => r.state === 'waiting').sort(byProject),
  working: rows.filter(r => r.state === 'running' || r.state === 'stuck' || r.state === 'offline').sort(byProject),
  done: rows.filter(r => r.state === 'done').sort((a, b) => (a.sinceMin ?? 0) - (b.sinceMin ?? 0) || byProject(a, b)),
})

/** Projects with more than one session on the board: those rows show their branch to tell them apart. */
export const sharedProjects = (rows: readonly BoardRow[]): Set<string> => {
  const seen = new Set<string>()
  const shared = new Set<string>()
  for (const row of rows) {
    if (seen.has(row.project)) shared.add(row.project)
    seen.add(row.project)
  }
  return shared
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
  running: '🟡',
  stuck: '⚠️',
  done: '🟢',
  offline: '⚪',
}

/** The status line: `🔴1 🟡2 ⚠️1 🟢1`; undefined when the board is empty. */
export const statusLine = (rows: readonly BoardRow[]): string | undefined => {
  const states: RowState[] = ['waiting', 'running', 'stuck', 'done', 'offline']
  const parts = states.flatMap(s => {
    const n = rows.filter(r => r.state === s).length
    return n === 0 ? [] : [`${ICONS[s]}${n}`]
  })
  return parts.length === 0 ? undefined : parts.join(' ')
}

/**
 * The band above the prompt, over the other sessions: those that need you
 * (waiting, then stuck), those working, and how many finished. Null when the
 * band is off, or set to show only when needed and nothing is.
 */
export type Band = { urgent: BoardRow[]; working: BoardRow[]; doneCount: number }

export const bandOf = (rows: readonly BoardRow[], mode: BandMode): Band | null => {
  if (mode === 'off') return null
  const others = rows.filter(r => !r.isSelf)
  const urgent = [
    ...others.filter(r => r.state === 'waiting').sort(byProject),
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

export type Transition = { kind: 'waiting' | 'done'; row: BoardRow }

/**
 * What changed since the last poll that another session should hear about:
 * a session that started waiting, or one that finished. Nothing on the first
 * poll (`before` null) and nothing about this session itself.
 */
export const transitions = (before: ReadonlyMap<string, RowState> | null, rows: readonly BoardRow[]): Transition[] => {
  if (before === null) return []
  return rows.flatMap((row): Transition[] => {
    if (row.isSelf) return []
    const was = before.get(row.sessionId)
    if (row.state === 'waiting' && was !== 'waiting') return [{ kind: 'waiting' as const, row }]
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

/** Why a row waits, in words. */
export const waitingText = (row: BoardRow, s: Strings): string => {
  if (row.waitingTool === 'AskUserQuestion') return s.waitAnswer
  if (row.waitingTool !== null) return s.waitApprove(row.waitingTool)
  if (row.waitingFor === null || /^input needed$/i.test(row.waitingFor)) return s.waitInput
  return s.waitFor(row.waitingFor)
}

/** Why a row needs you: what it waits for, or how long it has been stuck. */
export const urgentText = (row: BoardRow, s: Strings): string =>
  row.state === 'stuck' ? s.stuck(s.minutes(row.sinceMin ?? 0)) : waitingText(row, s)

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

/** What shows when the pointer is on a row: branch, how long a finished turn took, lines changed. */
export const hoverText = (row: BoardRow, s: Strings): string | null => {
  const parts = [
    ...(row.branch === null ? [] : [row.branch]),
    ...(row.state === 'done' && row.elapsedMin !== null ? [s.took(s.minutes(row.elapsedMin))] : []),
    ...(row.added > 0 || row.removed > 0 ? [`+${row.added} −${row.removed}`] : []),
  ]
  return parts.length === 0 ? null : parts.join(' · ')
}

/**
 * Whether a new turn carries on the last one rather than starting new work:
 * a background task's notice woke the session, or its subagents still run.
 */
export const continuesTurn = (turn: TurnRecord | null, text: string): turn is TurnRecord =>
  turn !== null && (/<task-notification\b/i.test(text) || turn.agents.some(a => !a.isDone))

/** The turn a session starts: the last one again when it continues, else a new one. */
export const startTurn = (turn: TurnRecord | null, id: string, text: string, now: number): TurnRecord =>
  continuesTurn(turn, text)
    ? { ...turn, id, endedAt: null, isAborted: false, lastActivityAt: now }
    : newTurn(id, text, now)

/**
 * Subagents a background task notice says have ended: the `<task-id>` of each
 * `<task-notification>` in `text`. A background agent's end reaches the main
 * loop this way, as a row of the conversation or the prompt of a new turn.
 */
export const endedTaskIds = (text: string): string[] =>
  [...text.matchAll(/<task-notification\b[\s\S]*?<\/task-notification>/gi)].flatMap(block => {
    const id = /<task-id>\s*([^<\s]+)\s*<\/task-id>/i.exec(block[0])?.[1]
    return id === undefined ? [] : [id]
  })

/** A row's phase bar, its two parts apart so the lit one can take a color. */
export type PhaseBar = { filled: string; empty: string }

/** The bar before a working row's detail line; null for a row not working or with no phase yet. */
export const phaseBar = (row: BoardRow): PhaseBar | null => {
  if (row.phase === null || (row.state !== 'running' && row.state !== 'stuck' && row.state !== 'waiting')) return null
  const n = PHASES.indexOf(row.phase) + 1
  return { filled: '■'.repeat(n), empty: '□'.repeat(PHASES.length - n) }
}

export const PHASE_BAR_WIDTH = 40
export const PHASE_BAR_HEIGHT = 6

/** Lit steps take the state's color: amber working, orange stuck, red waiting. */
const BAR_COLORS = { running: '#EF9F27', stuck: '#D85A30', waiting: '#E24B4A', track: '#8F8B8340' }

/** The phase bar as a picture: four rounded steps, lit up to the phase reached in the state's color. */
export const phaseBarSvg = (row: BoardRow): string | null => {
  const bar = phaseBar(row)
  if (bar === null) return null
  const lit = row.state === 'waiting' ? BAR_COLORS.waiting : row.state === 'stuck' ? BAR_COLORS.stuck : BAR_COLORS.running
  const gap = 2
  const w = (PHASE_BAR_WIDTH - gap * (PHASES.length - 1)) / PHASES.length
  const steps = PHASES.map((_, i) => {
    const fill = i < bar.filled.length ? lit : BAR_COLORS.track
    return `<rect x="${i * (w + gap)}" y="0" width="${w}" height="${PHASE_BAR_HEIGHT}" rx="2" fill="${fill}"/>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${PHASE_BAR_WIDTH}" height="${PHASE_BAR_HEIGHT}" viewBox="0 0 ${PHASE_BAR_WIDTH} ${PHASE_BAR_HEIGHT}">${steps.join('')}</svg>`
}

/** Cells the bar picture is given in a line, its margin included. */
export const BAR_CELLS = 6

/** The words after a row's bar: the phase, and the agents when the turn started any; and the cells the bar takes. */
export type Progress = { text: string; barCells: number }

export const progressOf = (row: BoardRow, s: Strings, hasPicture: boolean): Progress => {
  const hasBar = phaseBar(row) !== null
  const phase = row.phase === null ? s.running : s.steps[row.phase]
  const agents = agentsText(row, s)
  return {
    text: `${hasBar ? ' ' : ''}${phase}${agents === null ? '' : ` · ${agents}`}`,
    barCells: hasBar ? (hasPicture ? BAR_CELLS : PHASES.length) : 0,
  }
}

/** What a working row is doing: its latest action and when it began; a stuck row says how long already. */
export const actionText = (row: BoardRow, s: Strings): string | null => {
  if (row.action === null) return null
  if (row.state === 'stuck' || row.actionMin === null) return row.action
  return s.actionAt(row.action, row.actionMin === 0 ? s.justNow : s.ago(s.minutes(row.actionMin)))
}
