import type { BandDetail, BandMode, Language, Phase, WaitingFor } from '../types'

export type Strings = {
  paneTitle: string
  commandDescription: string
  paneUnplaced: (reason: string) => string
  usage: (command: string) => string
  languageSet: (name: string) => string
  /** The pane's sections. */
  needsYou: string
  inProgress: string
  finished: (n: number) => string
  /** Beside the finished count: how many of them nobody has looked at. */
  unreadCount: (n: number) => string
  /** On a finished row not looked at yet. */
  unread: string
  clearDone: string
  empty: string
  /** Only sessions running this mod show: neither the app's list nor the sessions files could be read. */
  fallback: string
  here: string
  terminal: string
  /** The button that switches to a session. */
  go: string
  /** Why it waits. */
  waitApprove: (tool: string) => string
  waitAnswer: string
  waitInput: string
  /** What `session.state` says a session waits on, in words. */
  waitReasons: Record<WaitingFor, string>
  /** A reason this version has no words for, as given. */
  waitFor: (reason: string) => string
  /** Why a failed session needs you. */
  failed: string
  /** A phase as the bar names it, and as the steps on hover do. */
  steps: Record<Phase, string>
  running: string
  stuck: (minutes: string) => string
  offline: (minutes: string) => string
  agents: (done: number, total: number) => string
  /** Minutes, short. */
  minutes: (n: number) => string
  ago: (duration: string) => string
  /** Finished less than a minute ago. */
  justNow: string
  /** Running less than a minute. */
  justStarted: string
  took: (duration: string) => string
  /** On hover: the session this one sits under, when that one is not drawn above it. */
  under: (title: string) => string
  toastWaiting: (title: string, reason: string) => string
  toastDone: (title: string) => string
  toastFailed: (title: string) => string
  /** The latest action and when it began. */
  actionAt: (action: string, when: string) => string
  /** What a running subagent says it is doing, in the latest action's place. */
  agentAction: (label: string) => string
  /** The band. */
  needYouMany: (n: number) => string
  workingCount: (n: number) => string
  doneCount: (n: number) => string
  more: (n: number) => string
  bandIdle: string
  openBoard: string
  /** The settings section. */
  settings: string
  settingLanguage: string
  settingBand: string
  bandModes: Record<BandMode, string>
  settingBandDetail: string
  bandDetails: Record<BandDetail, string>
  settingAutoOpen: string
  settingToastOnDone: string
  settingStuck: string
  on: string
  off: string
}

export const LANGUAGE_NAMES: Record<Language, string> = { en: 'English', 'zh-TW': '繁體中文' }

const en: Strings = {
  paneTitle: 'Sessions',
  commandDescription: 'Show every running Claude Code session on a board',
  paneUnplaced: reason => `The board is open but not drawn yet (${reason})`,
  usage: command => `/${command} opens the board · /${command} lang en|zh-TW switches the language`,
  languageSet: name => `Language: ${name}`,
  needsYou: 'Needs you',
  inProgress: 'In progress',
  finished: n => `Finished ${n}`,
  unreadCount: n => `${n} unread`,
  unread: 'unread',
  clearDone: '× Clear',
  empty: 'No session is working or recently finished.',
  fallback: "Claude Code's session list could not be read: only sessions running this mod show.",
  here: 'here',
  terminal: 'terminal',
  go: 'Go',
  waitApprove: tool => `waiting for approval: ${tool}`,
  waitAnswer: 'waiting for your answer',
  waitInput: 'waiting for your input',
  waitReasons: {
    'permission prompt': 'waiting for approval',
    'input needed': 'waiting for your input',
    'dialog open': 'a dialog is waiting for you',
    'goal proposal': 'waiting for you to confirm the goal',
    'sandbox request': 'waiting for approval to leave the sandbox',
    'worker request': 'an agent is waiting for approval',
  },
  waitFor: reason => `waiting: ${reason}`,
  failed: 'stopped on an error',
  steps: { explore: 'Explore', implement: 'Build', verify: 'Verify', wrapup: 'Wrap up' },
  running: 'Running',
  stuck: minutes => `no progress for ${minutes}`,
  offline: minutes => `no heartbeat for ${minutes}`,
  agents: (done, total) => `agents ${done}/${total}`,
  minutes: n => `${n}m`,
  ago: duration => `${duration} ago`,
  justNow: 'just now',
  justStarted: 'just started',
  took: duration => `took ${duration}`,
  under: title => `under ${title}`,
  toastWaiting: (title, reason) => `“${title}” ${reason}`,
  toastDone: title => `“${title}” finished`,
  toastFailed: title => `“${title}” stopped on an error`,
  actionAt: (action, when) => `${action} (${when})`,
  agentAction: label => `agent: ${label}`,
  needYouMany: n => `${n} sessions need you`,
  workingCount: n => `${n} in progress`,
  doneCount: n => `${n} done`,
  more: n => `${n} more`,
  bandIdle: 'No other session is working',
  openBoard: 'Board',
  settings: 'Settings',
  settingLanguage: 'Language',
  settingBand: 'Show the band',
  bandModes: { auto: 'When needed', always: 'Always', off: 'Never' },
  settingBandDetail: 'Band detail',
  bandDetails: { compact: 'Compact', standard: 'Standard', detailed: 'Detailed' },
  settingAutoOpen: 'Open the board when a session starts',
  settingToastOnDone: 'Toast when a session finishes',
  settingStuck: 'Stuck after',
  on: 'On',
  off: 'Off',
}

const zhTW: Strings = {
  paneTitle: 'Sessions',
  commandDescription: '在一個看板上顯示所有執行中的 Claude Code session',
  paneUnplaced: reason => `看板已開啟，但還沒顯示（${reason}）`,
  usage: command => `/${command} 開啟看板 · /${command} lang en|zh-TW 切換語言`,
  languageSet: name => `語言：${name}`,
  needsYou: '需要你',
  inProgress: '進行中',
  finished: n => `已完成 ${n}`,
  unreadCount: n => `${n} 未讀`,
  unread: '未讀',
  clearDone: '× 收起',
  empty: '目前沒有執行中或剛完成的 session。',
  fallback: '讀不到 Claude Code 的 session 清單，只顯示有載入這個 mod 的 session。',
  here: '這裡',
  terminal: '終端機',
  go: '前往',
  waitApprove: tool => `等你授權：${tool}`,
  waitAnswer: '等你回答',
  waitInput: '等你輸入',
  waitReasons: {
    'permission prompt': '等你授權',
    'input needed': '等你輸入',
    'dialog open': '有對話框等你處理',
    'goal proposal': '等你確認目標',
    'sandbox request': '等你授權離開沙箱',
    'worker request': '代理等你授權',
  },
  waitFor: reason => `等你：${reason}`,
  failed: '執行失敗',
  steps: { explore: '探索', implement: '實作', verify: '驗證', wrapup: '收尾' },
  running: '執行中',
  stuck: minutes => `卡住 ${minutes}`,
  offline: minutes => `失聯 ${minutes}`,
  agents: (done, total) => `代理 ${done}/${total}`,
  minutes: n => `${n} 分`,
  ago: duration => `${duration}前`,
  justNow: '剛剛',
  justStarted: '剛開始',
  took: duration => `用時 ${duration}`,
  under: title => `上層：${title}`,
  toastWaiting: (title, reason) => `「${title}」${reason}`,
  toastDone: title => `「${title}」完成了`,
  toastFailed: title => `「${title}」執行失敗`,
  actionAt: (action, when) => `${action}（${when}）`,
  agentAction: label => `代理：${label}`,
  needYouMany: n => `${n} 個 session 需要你`,
  workingCount: n => `${n} 進行中`,
  doneCount: n => `${n} 完成`,
  more: n => `還有 ${n} 個`,
  bandIdle: '沒有其他 session 在工作',
  openBoard: '看板',
  settings: '設定',
  settingLanguage: '語言',
  settingBand: '橫帶何時顯示',
  bandModes: { auto: '有事才出現', always: '永遠顯示', off: '不顯示' },
  settingBandDetail: '橫帶內容',
  bandDetails: { compact: '精簡', standard: '標準', detailed: '詳細' },
  settingAutoOpen: '開 session 時自動打開看板',
  settingToastOnDone: '完成時跳通知',
  settingStuck: '卡住門檻',
  on: '開',
  off: '關',
}

export const STRINGS: Record<Language, Strings> = { en, 'zh-TW': zhTW }
