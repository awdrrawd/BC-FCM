# 錯誤處理審計與待辦

檢查 `try/catch`、`.catch()` 是否吞掉真實錯誤或把錯誤包裝到失去原因。完成的項目請直接從「待辦」刪除，本文件只描述現況（見 [README](README.md) 維護原則）。

## 現況（`src/` 共 163 個 `try/catch`）

| 類型 | 數量 | 說明 |
|---|---|---|
| 記錄並帶原始錯誤（`warnLimited(scope, error)`） | 134 | 保留 `stack`；同一 scope 10 秒內只輸出一次 |
| 重新拋出（`throw error`） | 3 | `relation-worker`、`chat-runtime`、`panel` lazy chunk，皆原樣拋出，**沒有**改寫成通用訊息 |
| 仍靜默（回傳 fallback 或僅有註解） | 26 | 剖析不可信輸入、選用功能、瀏覽器暫時性例外；其中需處理的列在待辦 |
| （上列已含）本次由靜默改為記錄 | 13 | 見下方「已處理」 |

沒有發現 `catch (e) { throw new Error('通用訊息') }` 這類丟失 `cause` 的包裝；主要風險是**範圍過寬的靜默 catch**（把程式 bug 當成預期失敗）。

## 規則

- `catch` 必須記錄（`warnLimited`）或以註解說明為何可忽略；ESLint `no-empty` 已強制後者。
- 只包住會失敗的那一行，不要把整段繪圖／資料處理放進同一個 `try`。
- `.catch(() => fallback)` 的 fallback 可以保留，但要先記錄原因。
- 呼叫 BC 原函式 `next(args)` 的錯誤不要吞掉；需要清理用 `try/finally`。

## 已處理（僅補記錄，不改控制流程）

`chat-fx` 繪製（38 行的 `try` 原為 `/* silent */`）、`chat-contact-service` 頭像更新與補載、`data.js` AFC 戀人讀取與 `requestOnlineFriends`、`hooks.js` AFC 面板偵測與文字量測、`i18n.js` 語言偵測、`chat-translation` 控制器、`panel-relations` 開啟個人頁、`panel-room-order` 送出排序指令、房間資料查詢的三處 `.catch(() => fallback)`（`actions.js`、`chat.js`、`panel-friends.js`）、`profile-import` 進度回呼。

## 待辦

### P1：會改變行為，需決策並補測試

1. **`core/hooks.js` `ChatRoomSyncRoomProperties`**：`try { r = next(args) } catch` 會吞掉 BC 原函式或其他 Mod 的例外並回傳 `undefined`。建議改為 `try { r = next(args); } finally { notifyPanelChange('room') }`（例外照常往外傳，面板仍更新），與同檔其他 hook 一致。需遊戲內確認不會因此暴露過去被掩蓋的 BC 錯誤。
2. **`chat/wps-protocol.js`（`:84`、`:153`）**：解析失敗一律回 `rejected`／`null`，看不出是格式錯誤還是程式 bug。建議以依賴注入加入 `onError`（協定模組刻意保持純函式），並補一個「損壞封包會回報原因」的測試。
3. **`communication/chat/services/chat-private-payload.js`（`:31`、`:90`）**：`:90` 的 `try` 含 17 個陳述式，把組裝狀態與 `JSON.parse`／`atob` 混在一起。建議只包住解碼，其餘的例外讓它浮現；需評估惡意封包造成的日誌量。

### P2：錯誤資訊遺失

4. **`data/profile-import.js:35`、`data/relation-worker.js:6`**：Worker 只回傳 `error.message`，主執行緒再 `new Error(message)`，遺失 `name` 與 `stack`。建議一併傳 `name`／`stack`，主端用 `new Error(message, { cause })`。
5. **`communication/chat/services/chat-translation.js:25`**：回傳 `{ error: message }`，未記錄原始例外。
6. **`data/profile-db.js:24`（`normalizeProfile`）**：驗證與例外共用同一個 `catch { return null }`，匯入壞資料與程式錯誤無法區分。
7. **`warnLimited` 的 `warningState` 不會清理**：scope 含成員編號（例如 `avatar update failed (123)`）時 Map 會隨成員增加。建議加上上限或定期清除。

### P3：上游與長期

8. **`i18n/i18n-engine.js`（`:135/149/187/294/506/528`）**：共用引擎由 `awdrrawd/liko-Plugin-Repository` 同步並有 sha256 驗證，且被 ESLint 忽略，**不要在本庫直接修改**。到上游處理後再 `npm run sync:i18n`。
9. **防回歸**：用 `no-restricted-syntax` 禁止 `.catch(() => {})`／`.catch(() => <常值>)` 無記錄的寫法，並在 `validate-project` 統計 `catch` 分類，數量增加時提醒。
10. **刻意靜默的 catch** 保持現狀即可：`chat-audio.js`（自動播放被瀏覽器阻擋）、`drag-scroll.js`／`chat-drag.js`（pointer capture 已釋放）、`wps-share.js`、`panel-room.js` 選取範圍。
