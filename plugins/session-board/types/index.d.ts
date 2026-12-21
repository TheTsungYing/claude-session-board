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

/**
 * What a session shows on the board. Idle sessions are not shown. `failed` is
 * the desktop app's word: the session stopped on an error and needs a look.
 */
export type RowState = 'waiting' | 'failed' | 'running' | 'stuck' | 'done' | 'offline'

/** A session's mark in the desktop app's sidebar. */
export type AppState = 'needs_input' | 'failed' | 'working' | 'unread' | 'idle'

/** Where a subagent's loop stands, as `$.agent.list()` words it; kept as a string so a later build's word still parses. */
export type AgentStatus = 'pending' | 'running' | 'waiting' | 'idle' | 'completed' | 'failed' | 'killed'

/**
 * One subagent of the turn, as `$.agent.list()` gave it. The first four
 * fields are the shape every version reads; a record written before the
 * agent list was read has only those, `id` then being the Agent call's
 * tool_use_id.
 */
export type AgentRecord = {
  /** The agent's id. */
  id: string
  /** The Agent call's own few words on the task. */
  description: string
  /** The agent's id again, for sessions on a version that keyed agents by their Agent call. */
  agentId: string | null
  /** Its loop no longer runs: completed, failed, killed, or gone from the list. */
  isDone: boolean
  /** The agent whose loop started it; null when the main loop did. */
  parentId?: string | null
  status?: AgentStatus | string
  /** Its latest progress summary, else its description; one line, cut short. */
  label?: string
}

/** One step of a session's task list. */
export type PlanStep = {
  content: string
  status: 'pending' | 'in_progress' | 'completed'
}

/**
 * A session's task list, as its `update_plan` (or `TodoWrite`) calls left it.
 * It is kept across turns, since a later call may only move it on, and shown
 * as progress only while `turnId` is the session's turn.
 */
export type PlanRecord = {
  steps: PlanStep[]
  /** The turn whose call last wrote or moved the list. */
  turnId: string
}

/** How a turn closed, from its `wrap_up` call. */
export type WrapRecord = {
  /** What is now true and where it stands; one line, cut short. */
  recap: string
  /** The one question left to the user, if any. */
  ask: string | null
  /** The labels of the answers offered. */
  actions: string[]
  /** The session's work stops until the user answers. */
  isBlocked: boolean
  at: number
}

/** What a session waits on, as `session.state` words it. */
export type WaitingFor =
  | 'permission prompt'
  | 'input needed'
  | 'dialog open'
  | 'goal proposal'
  | 'sandbox request'
  | 'worker request'

/** One turn of the main loop, as the session writing it saw it. */
export type TurnRecord = {
  id: string
  /** The prompt, cut short. */
  text: string
  startedAt: number
  endedAt: number | null
  isAborted: boolean
  /** The last tool call's start or end, main loop or subagent, or a subagent's last change; the turn's start before any. */
  lastActivityAt: number
  /** Main-loop tool calls so far, the task list's and the wrap-up's own left out. A turn with none is a plain answer, not work worth showing. */
  toolCount: number
  phase: Phase | null
  /** The latest actions, oldest first, capped. */
  recent: { at: number; label: string }[]
  /** The subagents this turn started, nested ones included. */
  agents: AgentRecord[]
  /** Lines added and removed by Edit and Write, subagents' included. */
  added: number
  removed: number
  /** Absent until the turn calls `wrap_up`, and in a record written before the field existed. */
  wrap?: WrapRecord | null
}

/**
 * What a session running this mod writes to
 * `~/.claude/session-board/<sessionId>.json`. Fields added after the first
 * version are optional: a record without them still parses, and a session on
 * an earlier version reads past them.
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
  /**
   * Set while the session waits on its user (`session.state`): since when,
   * the tool a permission dialog asks about (classic.PermissionRequest) and
   * what it waits on. A record written before `session.state` was hooked has
   * a tool and no reason.
   */
  waiting: { since: number; tool: string | null; reason?: WaitingFor | string | null } | null
  turn: TurnRecord | null
  /**
   * The desktop app's id for this session (`local_<uuid>`), which its session
   * list is keyed by. Absent in a record written before the field existed and
   * in a session the app does not host.
   */
  appId?: string | null
  /**
   * What the engine last said the session is doing (`session.state`) and
   * when. Absent in a record written before the field existed: the sessions
   * file then says.
   */
  state?: { status: 'busy' | 'waiting' | 'idle'; since: number } | null
  /** The task list; absent before the session's first one. */
  plan?: PlanRecord | null
}

/**
 * One session as the desktop app lists it (`ccd_session_mgmt`'s
 * `list_sessions` and `get_session`), the fields used.
 */
export type AppSession = {
  /** `local_<uuid>`: the app's id, not Claude Code's own session id. */
  sessionId: string
  /** The sidebar title. */
  title: string | null
  cwd: string
  pid: number | null
  /** Whether the session's process runs; null when the app does not say (its answer about the caller). */
  live: boolean | null
  isArchived: boolean
  /** Null when the app cannot say. */
  state: AppState | null
  /** Epoch ms. */
  lastActivityAt: number | null
  /** `claude://…`, which switches the app to the session. */
  link: string | null
  /** A linked session's short name, given by the session that started it. */
  name: string | null
  /** The session this one sits under in the sidebar (`nestedUnder`, else `startedBy`). */
  parentId: string | null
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
  /** Done, and the desktop app marks it unread: it stays listed until looked at. */
  isUnread: boolean
  /** Why it waits: the tool a dialog asks about, or the reason the session or its sessions file gives. */
  waitingTool: string | null
  waitingFor: string | null
  /** Its turn closed on a question it cannot go on without. */
  isBlocked: boolean
  /** The question its finished turn left, whether or not it blocks. */
  ask: string | null
  /** The first sentence of its finished turn's recap. */
  recap: string | null
  phase: Phase | null
  /**
   * The task list of a working row: the step in progress counted from 1 (the
   * steps completed when none is), how many there are, and that step's text.
   * `planTotal` 0 when the turn has no list: the phase then shows.
   */
  planAt: number
  planTotal: number
  planStep: string | null
  /** Of the subagents the main loop started. */
  agentsDone: number
  agentsTotal: number
  /** Running: since the turn began; done: how long the turn took. */
  elapsedMin: number | null
  /** Stuck: since the last tool call; done and failed: since it ended; offline: since the last heartbeat. */
  sinceMin: number | null
  added: number
  removed: number
  isSelf: boolean
  isTerminal: boolean
  /** The desktop app's id for the session (`local_<uuid>`), from whichever source knows it. */
  hostSessionId: string | null
  /** The app's own link to the session; null when only the id is known. */
  link: string | null
  /** The `hostSessionId` of the session this one sits under in the app's sidebar. */
  parentId: string | null
  /**
   * The title the app lists that session under, whether or not it is on the
   * board; null when the app does not list it. Absent in a row drawn from
   * state an earlier version left.
   */
  parentTitle?: string | null
  /** That session is the one whose board this is. Absent as `parentTitle` is. */
  isParentSelf?: boolean
  /** A linked session's short name. */
  name: string | null
  hasMod: boolean
  recent: string[]
  /** The turn's subagents, nested ones under `parentId`. */
  agents: { id: string; parentId: string | null; description: string; label: string; status: string | null; isDone: boolean }[]
  /**
   * Running or stuck: the latest main-loop action, and whole minutes since it
   * began; or what a running subagent says it is doing (`isAgentAction`, no
   * minutes) while the main loop only waits for it.
   */
  isAgentAction: boolean
  action: string | null
  actionMin: number | null
}

export type Board = {
  rows: BoardRow[]
  settings: Settings
  /** Each project's color, as assigned once and kept in `$.store`. */
  colors: Record<string, string>
  /**
   * False when neither the desktop app's session list nor Claude Code's
   * sessions files could be read: only sessions with this mod show.
   */
  hasSessionList: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'session-board': {
      /** The merged view of every session, written by the poll. */
      board: Board
      /** Whether every finished session is listed, not only the unread ones that finished lately. */
      doneOpen: boolean
      /** Whether the board's settings section is open. */
      settingsOpen: boolean
    }
  }
}
