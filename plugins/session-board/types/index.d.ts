export type Language = 'en' | 'zh-TW'

/** The band above the prompt: only when another session needs you, always, or never. */
export type BandMode = 'auto' | 'always' | 'off'

/** How much the band says: who needs you; that and the counts; a few rows with their progress. */
export type BandDetail = 'compact' | 'standard' | 'detailed'

/** What the board's settings section changes, shared by every session through `$.store`. */
export type Settings = {
  language: Language
  band: BandMode
  bandDetail: BandDetail
  /** Open the board when a desktop session starts. */
  autoOpen: boolean
  toastOnDone: boolean
  stuckMinutes: number
}

/** How far a turn has got, judged from its tool calls. */
export type Phase = 'explore' | 'implement' | 'verify' | 'wrapup'

/** What a session shows on the board. Idle sessions are not shown. */
export type RowState = 'waiting' | 'running' | 'stuck' | 'done' | 'offline'

/** One subagent the main loop started with the Agent tool. */
export type AgentRecord = {
  /** The Agent call's tool_use_id. */
  id: string
  description: string
  /** From the Agent call's result; null until it resolves. */
  agentId: string | null
  isDone: boolean
}

/** One turn of the main loop, as the session writing it saw it. */
export type TurnRecord = {
  id: string
  /** The prompt, cut short. */
  text: string
  startedAt: number
  endedAt: number | null
  isAborted: boolean
  /** The last tool call's start or end, main loop or subagent; the turn's start before any. */
  lastActivityAt: number
  /** Main-loop tool calls so far. A turn with none is a plain answer, not work worth showing. */
  toolCount: number
  phase: Phase | null
  /** The latest actions, oldest first, capped. */
  recent: { at: number; label: string }[]
  agents: AgentRecord[]
  /** Lines added and removed by Edit and Write, subagents' included. */
  added: number
  removed: number
}

/**
 * What a session running this mod writes to
 * `~/.claude/session-board/<sessionId>.json`.
 */
export type ModRecord = {
  v: 1
  sessionId: string
  cwd: string
  /** The repository's folder name (worktrees share it), else the cwd's. */
  project: string
  branch: string | null
  startedAt: number
  /** Written every 30 s whatever the session is doing. */
  heartbeatAt: number
  /** Set when the session ends or is cleared. */
  endedAt: number | null
  /** A permission or question dialog open now (classic.PermissionRequest). */
  waiting: { since: number; tool: string } | null
  turn: TurnRecord | null
}

/** One entry of Claude Code's own `~/.claude/sessions/<pid>.json`, the fields used. */
export type SessionEntry = {
  pid: number
  sessionId: string
  cwd: string
  /** The sidebar title. */
  name: string | null
  /** `idle`, `busy` or `waiting` as seen; kept as written. */
  status: string
  statusUpdatedAt: number | null
  waitingFor: string | null
  /** `claude-desktop` for the desktop app. */
  entrypoint: string | null
  /** `local_<uuid>`: the desktop link's id. */
  hostSessionId: string | null
}

/** One row of the board, ready to draw. Minutes are whole, so a redraw happens at most once a minute while nothing else changes. */
export type BoardRow = {
  sessionId: string
  title: string
  project: string
  branch: string | null
  state: RowState
  /** Why it waits: the tool a dialog asks about, or the sessions file's reason. */
  waitingTool: string | null
  waitingFor: string | null
  phase: Phase | null
  agentsDone: number
  agentsTotal: number
  /** Running: since the turn began; done: how long the turn took. */
  elapsedMin: number | null
  /** Stuck: since the last tool call; done: since it finished; offline: since the last heartbeat. */
  sinceMin: number | null
  added: number
  removed: number
  isSelf: boolean
  isTerminal: boolean
  hostSessionId: string | null
  hasMod: boolean
  recent: string[]
  agents: { description: string; isDone: boolean }[]
  /** Running or stuck: the latest main-loop action, and whole minutes since it began. */
  action: string | null
  actionMin: number | null
}

export type Board = {
  rows: BoardRow[]
  settings: Settings
  /** Each project's color, as assigned once and kept in `$.store`. */
  colors: Record<string, string>
  /** False when Claude Code's sessions files could not be read: only sessions with this mod show. */
  hasSessionsFile: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'session-board': {
      /** The merged view of every session, written by the poll. */
      board: Board
      /** Whether the finished sessions are listed. */
      doneOpen: boolean
      /** Whether the board's settings section is open. */
      settingsOpen: boolean
    }
  }
}
