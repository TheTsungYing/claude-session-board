import type { BandMode, Language, Phase } from '../types'

export type Strings = {
  paneTitle: string
  commandDescription: string
  paneUnplaced: (reason: string) => string
  usage: (command: string) => string
  languageSet: (name: string) => string
  /** The section of sessions waiting for you. */
  waitingSection: string
  empty: string
  /** Only sessions running this mod show: the sessions files could not be read. */
  fallback: string
  here: string
  terminal: string
  /** Why it waits. */
  waitApprove: (tool: string) => string
  waitAnswer: string
  waitInput: string
  waitFor: (reason: string) => string
  phases: Record<Phase, string>
  running: string
  stuck: (minutes: string) => string
  done: string
  offline: (minutes: string) => string
  agents: (done: number, total: number) => string
  /** Minutes, short. */
  minutes: (n: number) => string
  ago: (duration: string) => string
  /** Finished less than a minute ago. */
  justNow: string
  took: (duration: string) => string
  recent: string
  agentsHeading: string
  dismiss: string
  jumpHint: string
  toastWaiting: (title: string, reason: string) => string
  toastDone: (title: string) => string
  /** The latest action and when it began. */
  actionAt: (action: string, when: string) => string
  /** The band: several sessions wait, nothing else to show, the button that opens the board. */
  bandWaiting: (n: number) => string
  bandIdle: string
  openBoard: string
  /** The settings section. */
  settings: string
  settingLanguage: string
  settingBand: string
  bandModes: Record<BandMode, string>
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
  waitingSection: 'Waiting for you',
  empty: 'No session is working or recently finished.',
  fallback: "Claude Code's session list could not be read: only sessions running this mod show.",
  here: 'here',
  terminal: 'terminal',
  waitApprove: tool => `waiting for approval: ${tool}`,
  waitAnswer: 'waiting for your answer',
  waitInput: 'waiting for your input',
  waitFor: reason => `waiting: ${reason}`,
  phases: { explore: 'exploring', implement: 'implementing', verify: 'verifying', wrapup: 'wrapping up' },
  running: 'running',
  stuck: minutes => `no progress for ${minutes}`,
  done: 'done',
  offline: minutes => `no heartbeat for ${minutes}`,
  agents: (done, total) => `agents ${done}/${total}`,
  minutes: n => `${n}m`,
  ago: duration => `${duration} ago`,
  justNow: 'just now',
  took: duration => `took ${duration}`,
  recent: 'Recent actions',
  agentsHeading: 'Agents',
  dismiss: '× Clear finished',
  jumpHint: 'Click a title to switch to that session',
  toastWaiting: (title, reason) => `“${title}” ${reason}`,
  toastDone: title => `“${title}” finished`,
  actionAt: (action, when) => `${action} (${when})`,
  bandWaiting: n => `${n} sessions are waiting for you`,
  bandIdle: 'No other session is working',
  openBoard: 'Board',
  settings: 'Settings',
  settingLanguage: 'Language',
  settingBand: 'Band above the prompt',
  bandModes: { auto: 'When needed', always: 'Always', off: 'Off' },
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
  waitingSection: '等你',
  empty: '目前沒有執行中或剛完成的 session。',
  fallback: '讀不到 Claude Code 的 session 清單，只顯示有載入這個 mod 的 session。',
  here: '這裡',
  terminal: '終端機',
  waitApprove: tool => `等你授權：${tool}`,
  waitAnswer: '等你回答',
  waitInput: '等你輸入',
  waitFor: reason => `等你：${reason}`,
  phases: { explore: '探索中', implement: '實作中', verify: '驗證中', wrapup: '收尾中' },
  running: '執行中',
  stuck: minutes => `卡住 ${minutes}`,
  done: '完成',
  offline: minutes => `失聯 ${minutes}`,
  agents: (done, total) => `代理 ${done}/${total}`,
  minutes: n => `${n} 分`,
  ago: duration => `${duration}前`,
  justNow: '剛剛',
  took: duration => `用時 ${duration}`,
  recent: '最近動作',
  agentsHeading: '子代理',
  dismiss: '× 收起已完成',
  jumpHint: '點標題切換到該 session',
  toastWaiting: (title, reason) => `「${title}」${reason}`,
  toastDone: title => `「${title}」完成了`,
  actionAt: (action, when) => `${action}（${when}）`,
  bandWaiting: n => `${n} 個 session 在等你`,
  bandIdle: '沒有其他 session 在工作',
  openBoard: '看板',
  settings: '設定',
  settingLanguage: '語言',
  settingBand: '輸入框上方橫帶',
  bandModes: { auto: '有事才出現', always: '永遠顯示', off: '不顯示' },
  settingAutoOpen: '開 session 時自動打開看板',
  settingToastOnDone: '完成時跳通知',
  settingStuck: '卡住門檻',
  on: '開',
  off: '關',
}

export const STRINGS: Record<Language, Strings> = { en, 'zh-TW': zhTW }
