# 錯誤處理審計與待辦

檢查 `try/catch`、`.catch()` 是否吞掉真實錯誤或把錯誤包裝到失去原因。完成的項目請直接從「待辦」刪除，本文件只描述現況（見 [README](README.md) 維護原則）。

## 現況（`src/`，不含同步自上游的 `i18n-engine.js`）

統計以語法樹計算（`catch` 區塊與 `.catch()` 呼叫），數字會隨程式變動，**僅供量級參考，不必逐次更新**：

| 類型 | 約略數量 | 說明 |
|---|---|---|
| `catch` 區塊 | 150 | 其中絕大多數記錄原始錯誤（`warnLimited(scope, error)`，保留 `stack` 與 `cause`；同一 scope 10 秒內只輸出一次，最多追蹤 200 個 scope），或交給呼叫端注入的 `onError` |
| `.catch()` 呼叫 | 10 | 多數已記錄；其餘為選用功能或重新拋出 |
| 重新拋出 | 4 | `relation-worker`、`chat-runtime`、`panel` lazy chunk、`panel-people` 匯入，皆原樣拋出，**沒有**改寫成通用訊息 |
| 刻意靜默 | 約 30 | 解析失敗回傳 `null`／`false`／`continue`、瀏覽器暫時性例外、選用功能，見待辦第 2 項 |

沒有發現 `catch (e) { throw new Error('通用訊息') }` 這類丟失 `cause` 的包裝。Worker 錯誤經 `core/worker-error.js` 重建，`name`／`stack` 放在 `cause`。

## 規則

- `catch` 必須記錄（`warnLimited`）或以註解說明為何可忽略；ESLint `no-empty` 已強制後者。
- 只包住會失敗的那一行，不要把整段繪圖／資料處理放進同一個 `try`。
- `.catch(() => fallback)` 的 fallback 可以保留，但要先記錄原因。
- 呼叫 BC 原函式 `next(args)` 的錯誤不要吞掉；需要清理用 `try/finally`。
- 剖析不可信輸入（封包、備份、`characterBundle`）：`try` 只包 `JSON.parse`／解碼，之後的驗證放在外面，程式錯誤才不會被當成壞資料。純邏輯模組以 `onError(stage, error)` 注入記錄方式。

## 已處理（僅補記錄，不改控制流程）

`chat-fx` 繪製（38 行的 `try` 原為 `/* silent */`）、`chat-contact-service` 頭像更新與補載、`data.js` AFC 戀人讀取與 `requestOnlineFriends`、`hooks.js` AFC 面板偵測與文字量測、`i18n.js` 語言偵測、`chat-translation` 控制器、`panel-relations` 開啟個人頁、`panel-room-order` 送出排序指令、房間資料查詢的三處 `.catch(() => fallback)`（`actions.js`、`chat.js`、`panel-friends.js`）、`profile-import` 進度回呼。

另外縮小範圍並補上原因：`hooks.js` 的 `ChatRoomSyncRoomProperties` 改為 `try/finally`，BC 或其他 Mod 的例外照常往外傳（遊戲內驗收見 [verification.md](verification.md)）；`wps-protocol` 與 `chat-private-payload` 只包住解碼，損壞封包以 `onError` 回報階段與原始錯誤（協定模組仍是純函式）；`profile-db` 的 `normalizeProfile` 只包住 `JSON.parse`；`chat-translation` 服務記錄原始例外（逾時不記）；Worker 錯誤保留 `name`／`stack`。

## 待辦

### P2：評估中

1. **惡意封包的日誌量**：`wps-protocol`、`chat-private-payload` 的 `onError` 經 `warnLimited` 限流（每個階段 10 秒一次），若仍過於吵雜再調整間隔。

### P3：上游與長期

2. **刻意靜默的 catch** 保持現狀即可：`chat-audio.js`（自動播放被瀏覽器阻擋）、`drag-scroll.js`／`chat-drag.js`（pointer capture 已釋放）、`wps-share.js`、`panel-room.js` 選取範圍，以及 `image-trust.js`／`chat-avatar-url.js`／`chat-content.js` 的 URL 解析失敗（無效網址視為不可信）。
3. **防回歸**：用 `no-restricted-syntax` 禁止 `.catch(() => {})`／`.catch(() => <常值>)` 無記錄的寫法，並在 `validate-project` 統計 `catch` 分類，數量增加時提醒。
4. **`i18n/i18n-engine.js`** 由 `awdrrawd/liko-Plugin-Repository` 同步並有 sha256 驗證，且被 ESLint 忽略，**不要在本庫直接修改**；上游已處理，之後 `npm run sync:i18n` 即可。
