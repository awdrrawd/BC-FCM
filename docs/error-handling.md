# 錯誤處理審計與待辦

檢查 `try/catch`、`.catch()` 是否吞掉真實錯誤或把錯誤包裝到失去原因。完成的項目請直接從「待辦」刪除，本文件只描述現況（見 [README](README.md) 維護原則）。

## 現況（`src/` 共 163 個 `try/catch`）

| 類型 | 數量 | 說明 |
|---|---|---|
| 記錄並帶原始錯誤（`warnLimited(scope, error)`） | 140 | 保留 `stack` 與 `cause` 鏈；同一 scope 10 秒內只輸出一次，最多追蹤 200 個 scope |
| 重新拋出（`throw error`） | 3 | `relation-worker`、`chat-runtime`、`panel` lazy chunk，皆原樣拋出，**沒有**改寫成通用訊息 |
| 仍靜默（回傳 fallback 或僅有註解） | 20 | 選用功能、瀏覽器暫時性例外，見待辦第 3 項 |
| （上列已含）由靜默改為記錄 | 19 | 見下方「已處理」 |

沒有發現 `catch (e) { throw new Error('通用訊息') }` 這類丟失 `cause` 的包裝。Worker 錯誤經 `core/worker-error.js` 重建，`name`／`stack` 放在 `cause`。

## 規則

- `catch` 必須記錄（`warnLimited`）或以註解說明為何可忽略；ESLint `no-empty` 已強制後者。
- 只包住會失敗的那一行，不要把整段繪圖／資料處理放進同一個 `try`。
- `.catch(() => fallback)` 的 fallback 可以保留，但要先記錄原因。
- 呼叫 BC 原函式 `next(args)` 的錯誤不要吞掉；需要清理用 `try/finally`。
- 剖析不可信輸入（封包、備份、`characterBundle`）：`try` 只包 `JSON.parse`／解碼，之後的驗證放在外面，程式錯誤才不會被當成壞資料。純邏輯模組以 `onError(stage, error)` 注入記錄方式。

## 已處理（僅補記錄，不改控制流程）

`chat-fx` 繪製（38 行的 `try` 原為 `/* silent */`）、`chat-contact-service` 頭像更新與補載、`data.js` AFC 戀人讀取與 `requestOnlineFriends`、`hooks.js` AFC 面板偵測與文字量測、`i18n.js` 語言偵測、`chat-translation` 控制器、`panel-relations` 開啟個人頁、`panel-room-order` 送出排序指令、房間資料查詢的三處 `.catch(() => fallback)`（`actions.js`、`chat.js`、`panel-friends.js`）、`profile-import` 進度回呼。

另外縮小範圍並補上原因：`hooks.js` 的 `ChatRoomSyncRoomProperties` 改為 `try/finally`，BC 或其他 Mod 的例外照常往外傳；`wps-protocol` 與 `chat-private-payload` 只包住解碼，損壞封包以 `onError` 回報階段與原始錯誤（協定模組仍是純函式）；`profile-db` 的 `normalizeProfile` 只包住 `JSON.parse`；`chat-translation` 服務記錄原始例外（逾時不記）；Worker 錯誤保留 `name`／`stack`。

## 待辦

### P1：需遊戲內確認

1. **`ChatRoomSyncRoomProperties` 不再吞例外**：過去被掩蓋的 BC 或其他 Mod 錯誤現在會浮現；請於遊戲內進出房間、改房間設定確認沒有新的錯誤，詳見 [verification.md](verification.md)。

### P2：評估中

2. **惡意封包的日誌量**：`wps-protocol`、`chat-private-payload` 的 `onError` 經 `warnLimited` 限流（每個階段 10 秒一次），若仍過於吵雜再調整間隔。

### P3：上游與長期

3. **刻意靜默的 catch** 保持現狀即可：`chat-audio.js`（自動播放被瀏覽器阻擋）、`drag-scroll.js`／`chat-drag.js`（pointer capture 已釋放）、`wps-share.js`、`panel-room.js` 選取範圍。
4. **防回歸**：用 `no-restricted-syntax` 禁止 `.catch(() => {})`／`.catch(() => <常值>)` 無記錄的寫法，並在 `validate-project` 統計 `catch` 分類，數量增加時提醒。
5. **`i18n/i18n-engine.js`** 由 `awdrrawd/liko-Plugin-Repository` 同步並有 sha256 驗證，且被 ESLint 忽略，**不要在本庫直接修改**；上游已處理，之後 `npm run sync:i18n` 即可。
