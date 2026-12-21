# claude-session-board

[English](README.md)

給同時開好幾個 session 或 worktree 的人用的 Claude Code mod。所有 session 列在同一個看板上：哪些在等你、各自在做什麼、任務清單做到第幾步、哪些已經完成。點一下就切到那個 session。

## 安裝

```
/plugin marketplace add TheTsungYing/claude-session-board
/plugin install session-board@claude-session-board
```

以上在終端機 session 的輸入框輸入。桌面 App 不能執行 `/plugin`：點輸入框旁的 **+**，選「Plugins」，用「Add marketplace」加入 `TheTsungYing/claude-session-board`，再加入 **session-board**。

在使用者層級裝一次，所有專案的 session 都會回報到看板上。裝好後開新的 session。更新時在 shell 執行：

```
claude plugin marketplace update claude-session-board
claude plugin update session-board@claude-session-board
```

然後開新的 session。

## 需求

- Claude Code 2.1.353 以上。這個 mod 是 function-hook plugin（搶先體驗的 API），用到的桌面 App session 工具、代理清單與 `session.state` 事件都是在這一版首次實測。
- 桌面 App 的 Code 分頁。看板、橫帶和「前往」都畫在這裡。終端機 session 會顯示狀態列和看板，並把自己的狀態回報到桌面的看板。
- 只在 Windows 上的 Claude Code 2.1.353 驗證過。macOS 與 Linux 預期可用，但沒有實際測試。

## 功能

**看板**（`/board`，或橫帶上的「看板」）：對話旁的 Pane，把其他 session 分成三區，每區的標題附上列數（`進行中 3`）。除了各列自己的原因之外，只有區塊標題帶狀態顏色：「需要你」紅色、「進行中」琥珀色、「已完成」不上色。

<img src="docs/images/board-zh.svg" alt="看板：一個需要你的 session 與原因、一個上層標題底下兩個進行中的 session 與任務清單進度、另一個進行中的 session，以及一個未讀的已完成 session" width="495">

<sub>示意圖，資料為虛構，不是實際截圖。</sub>

- **需要你**：等你授權、等你回答或等你輸入的 session、執行失敗的 session，以及回合結束在一個非你回答不可的問題上的 session。原因以紅字獨立一行顯示（`等你授權：Bash`）。
- **進行中**：執行中的 session，顯示已經跑了多久和進度。顯示任務清單步驟的 session 佔兩行；沒有任務清單或卡住的，第三行加上最近的動作（`Edit core.ts（剛剛）`）。超過 10 分鐘沒有新的工具呼叫就算卡住，以黃字標出。該 session 的 mod 超過 2 分鐘沒有心跳時標為失聯。
- **已完成**：每個 session 只佔一行：標題、專案名稱（該組還沒寫過時才寫）和完成時間。收起時列出還沒看過、而且在 60 分鐘內完成的 session，標題前有圓點、標題不淡化。標題上的開關（`已完成 5 · 4 未讀 ▸`）展開後，所有已完成的 session 合成一份清單，最近完成的那一組排最前面：包含已經看過的，以及完成超過 60 分鐘仍未讀的；後者保留圓點，也仍算在未讀數量裡。對未讀的 session 按「前往」，它會立刻從該看板的未讀清單消失，幾秒後再向 App 確認。完成的 session 保留 30 分鐘；桌面 App 仍標為未讀的，保留到你看過為止；該 session 開始下一輪就離開。沒用到工具的回合（一問一答、只打斜線指令）不列。「× 收起」會讓所有 session 一起收掉已完成的列。回合結束時留了問題、但不擋住工作的，問題在滑鼠移上去時顯示；終端機沒有滑鼠停留，改顯示在第二行。

子 session 排在啟動它的 session 下方，每層縮排兩格、標題前有淡色的 `└`，最多兩層。上層 session 不在同一區時（閒置而不在看板上，或列在別區），會以一行淡色標題顯示在它的子 session 上方，同一個上層的子 session 排在一起。每一組只寫一次專案名稱，並以該專案的顏色顯示：組內各列屬於同一個專案時寫在這行標題的後面，否則寫在該組的第一列（進行中的寫在第二行，已完成的接在標題後面）。底下的列只有在專案不同時才再寫一次。同一個上層 session 在一區裡只出現一次：不是這行淡色標題，就是它自己的那一列，子 session 排在它下方。

進度在 session 有任務清單時就用任務清單：`2/5` 加上目前步驟，進度條一步一格（最多五格；更長的清單畫成一條，依比例點亮）。沒有任務清單的 session 改顯示四個階段：探索 › 實作 › 驗證 › 收尾，依工具呼叫判斷。沒有百分比，也沒有剩餘時間。

每個專案有固定的顏色，所有 session 共用。只有在同一個專案的 session 位於不同分支時，列上才顯示分支；其餘情況分支在滑鼠移上去時顯示。看板所在的 session 不論狀態都沒有自己的一列，因為它就是畫面上這一個。它啟動的 session 在看板上時，它的標題會以淡色標題列顯示在這些 session 上方，並標「這裡」。終端機的 session 標「終端機」。

滑鼠移到 session 上，會出現「前往」、該列平常沒顯示的最近動作、分支、改動行數、用時、各階段、執行中的子代理，已完成的另有專案、留下的問題和摘要的第一句。終端機沒有滑鼠停留，進行中的每一列都保留最近的動作。

「前往」會把桌面 App 切到那個 session。

**橫帶**：輸入框上方一行，只講其他 session，不用打開看板也知道有誰需要你。上面的數量一律不含目前所在的 session。

![輸入框上方的橫帶：需要你的 session、原因與「前往」，其他 session 的數量，以及「看板」](docs/images/band-zh.svg)

<sub>示意圖，資料為虛構，不是實際截圖。數量在「標準」與「詳細」設定下才顯示。</sub>

- 預設只在其他 session 需要你（等待、失敗或卡住）時出現，附「前往」。兩個以上時寫「2 個 session 需要你」，附「看板」。
- 也可以設成永遠顯示（顯示總數，或「沒有其他 session 在工作」）或不顯示，內容也可以多一點：加上各區數量，或最多四列附進度。

**Toast 通知**：其他 session 開始等你、執行失敗或完成時跳出。每個 session 都監看其他 session，自己跳 toast，因為只有畫面上的那個 session 顯示得出來。

**狀態列**：一行數字，所有介面都有。

```
🔴1 ❌1 🟡2 ⚠️1 🟢1 ⚪1
```

🔴 需要你 · ❌ 失敗 · 🟡 執行中 · ⚠️ 卡住 · 🟢 完成 · ⚪ 失聯。目前所在的 session 在執行中、卡住或完成時會算進去（看板不列出它），但不算在「需要你」和「失敗」裡。

## 指令

| 指令 | 作用 |
|---|---|
| `/board` | 開啟看板 |
| `/board lang [en\|zh-TW]` | 切換語言；不指定語言就切到另一種 |

## 設定

桌面 App 不顯示外掛程式的設定列，所以看板自己有一區：Pane 最底下的「⚙ 設定 ▸」。在這裡改的設定只存一份，幾秒內所有 session 都會跟上。`userConfig` 的值（安裝時設定，或在有顯示的 `/config` 裡改）是預設值；看板上的選擇優先。

| 設定 | 選項 | 預設 | |
|---|---|---|---|
| 語言（`language`） | `en`、`zh-TW` | `en` | 顯示語言 |
| 橫帶何時顯示（`band`） | `auto`（有事才出現）、`always`（永遠顯示）、`off`（不顯示） | `auto` | 輸入框上方的橫帶何時出現 |
| 橫帶內容（`bandDetail`） | `compact`（精簡）、`standard`（標準）、`detailed`（詳細） | `compact` | 誰需要你；再加各區數量；再加最多四列附進度 |
| 開 session 時自動打開看板（`autoOpen`） | 開、關 | 關 | 每個新的桌面 session 啟動時打開看板 |
| 完成時跳通知（`toastOnDone`） | 開、關 | 開 | 等你與失敗的 toast 一律會跳 |
| 卡住門檻（`stuckMinutes`） | 1～1440 分；看板提供 5、10、20、30 | 10 | 超過這麼久沒有新的工具呼叫就算卡住 |

## 運作方式

看板合併三個來源。

1. **桌面 App 的 session 清單。** 決定看板上有哪些 session，並提供每個 session 在側邊欄的狀態、上層 session 和切換用的連結。問 App 很慢，而且一次只處理一個呼叫，所以每 30 秒由一個 session 去問，再透過 `~/.claude/session-board/_app.json` 分給其他 session。
2. **mod 自己的紀錄。** 每個載入 mod 的 session 都會寫一個小檔案到 `~/.claude/session-board/<session id>.json`：任務清單、上一個回合怎麼結束、子代理、階段、最近的動作、是否在等你及等什麼，以及每 30 秒一次的心跳。每個 session 每 4 秒讀一次其他 session 的紀錄。
3. **Claude Code 自己的 session 檔案**（`~/.claude/sessions/`），用於 App 沒列出的 session（例如終端機的），以及問不到 App 時的所有 session。這些也讀不到時，看板只顯示載入 mod 的 session，並會註明。

任務清單來自 session 自己的 `update_plan` 呼叫（終端機則是 `TodoWrite`），結束時的問題來自 `wrap_up` 呼叫。階段依主迴圈的工具呼叫判斷：讀檔與搜尋是探索，編輯是實作，跑測試、build 或 linter 是驗證，commit、push 或開 PR 是收尾。同一個回合內只進不退。

桌面 App 的 session 工具、`update_plan` 與 `wrap_up` 工具、`~/.claude/sessions/` 裡的檔案以及 `claude://` 連結都沒有公開文件，Claude Code 或桌面 App 更新後可能改變。每一項都有退路：沒有 App 清單時讀 session 檔案；那也讀不到時只用紀錄；沒有任務清單時顯示階段。

## 已知限制

- **提醒只有 toast。** 桌面上不能用系統通知，所以只有畫面上的那個 session 看得到提醒；側邊面板太窄時 toast 也不會出現。沒有音效。
- **Pane 只能放在側邊面板。** 這一版無法改成浮動的小卡。
- **沒載入 mod 的 session 資訊較少。** 只顯示桌面 App 提供的內容：沒有進度、最近動作和子代理，只有在 App 標為未讀時才列在已完成。App 只要有留給你的問題就會標「需要輸入」，即使你已經看過，所以這類 session 可能沒在等你卻排在「需要你」。
- **終端機 session 不能跳轉。** 它們會回報狀態、出現在桌面的看板上，但沒有「前往」。`claude -p` 不會出現。
- **有些變化會晚一點顯示。** 等你和執行中約 4 秒內反映。未讀、失敗和上下層關係來自 App 清單，最多落後 30～38 秒。例外是你按「前往」去看的未讀 session：該看板立刻清除，其他 session 的看板約十秒後跟上。
- **不顯示 workflow 的代理。** 只計入代理清單裡的子代理。
- **沒有百分比，也沒有剩餘時間。** 開發時試過的估算誤差太大，沒有參考價值。
- **依賴無文件的內部功能。** 見「運作方式」最後一段：更新後看板可能退回各項退路。

## 與其他在輸入框上方畫橫帶的外掛程式並存

輸入框上方的橫帶只有一格，所有外掛程式共用。session-board 畫完自己的一行後，會把下一個外掛程式畫的內容接在自己下方，所以像 [cache-bar](https://github.com/TheTsungYing/claude-cache-bar) 這樣的外掛程式仍會顯示。若另一個外掛程式畫在這裡卻沒有往下傳，且排在前面，就會蓋掉這條橫帶。想把這一格留給另一個外掛程式，把「橫帶何時顯示」設為「不顯示」即可；看板和 toast 照常運作。

## 解除安裝

```
/plugin uninstall session-board@claude-session-board
```

解除安裝後會留下幾 KB 的資料：`~/.claude/session-board/` 資料夾（每個 session 一份紀錄，加上 `_app.json` 與 `_dismissed.json`），以及外掛程式儲存區裡 mod 的資料，即 `~/.claude/plugins/store/` 中的 `session-board_*.json`（設定與專案顏色）。超過一天的紀錄會在 session 啟動時刪除，但只限 mod 還裝著的時候。

Windows（PowerShell）：

```powershell
Remove-Item -Recurse -Force "$env:USERPROFILE\.claude\session-board"
Remove-Item -Force "$env:USERPROFILE\.claude\plugins\store\session-board_*.json"
```

macOS 與 Linux：

```sh
rm -rf ~/.claude/session-board
rm -f ~/.claude/plugins/store/session-board_*.json
```

## 開發

直接從磁碟載入：

```
claude --plugin-dir ./plugins/session-board
```

桌面 App 不接受參數：在 `~/.claude/settings.json` 的 `env` 區塊把 `CLAUDE_CODE_PLUGIN_DIRS` 設為 `plugins/session-board` 的絕對路徑（並設 `CLAUDE_CODE_PLUGIN_DIR_WATCH=1`），再開新的 session。要看到看板運作，至少開兩個 session。

檢查與測試：

```
claude plugin validate ./plugins/session-board
claude plugin test ./plugins/session-board
```

要在編輯器裡做型別檢查，先在 Claude Code 裡執行 `/plugin-types plugins/session-board/.claude/types`，再用編輯器開啟 `plugins/session-board`。

```
.claude-plugin/marketplace.json   marketplace 清單
docs/images/                      README 的示意圖（虛構資料）
plugins/session-board/
  .claude-plugin/plugin.json      manifest 與 userConfig
  .claude-plugin/icon.png         清單圖示
  hooks/register.tsx              hooks 模組
  hooks/core.ts                   純邏輯：紀錄、任務清單、狀態、看板、版面與橫帶
  hooks/i18n.ts                   英文與繁體中文字串
  types/index.d.ts                紀錄格式與 $.state 合約
  tests/                          claude plugin test
```

資料來源如何合併、Pane 如何排版，見 [AGENTS.md](AGENTS.md)（英文）。

## 授權

[MIT](LICENSE)
