const warningState = new Map();
const DEFAULT_INTERVAL = 10_000;
// scope 可能含成員編號等動態值；超過上限就丟掉最久沒輸出的紀錄，避免 Map 無限成長。
const MAX_SCOPES = 200;

function stackOf(error) {
    if (error instanceof Error) return error.stack || error.message;
    return String(error ?? 'unknown error');
}

function warningMessage(error) {
    let text = stackOf(error);
    // 保留 Error.cause 鏈（例如 Worker 錯誤重建後的原始 stack），深度有限以防循環。
    for (let cause = error?.cause, depth = 0; cause != null && depth < 3; cause = cause?.cause, depth++) {
        text += `\nCaused by: ${stackOf(cause)}`;
    }
    return text;
}

function warnLimited(scope, error, interval = DEFAULT_INTERVAL) {
    const key = String(scope || 'unknown');
    const now = Date.now();
    const previous = warningState.get(key);
    if (previous && now - previous.time < interval) {
        previous.suppressed++;
        return;
    }
    const suppressed = previous?.suppressed || 0;
    // 先刪再設，Map 的插入順序就等於最後輸出的先後，超過上限時從最舊的開始丟。
    warningState.delete(key);
    while (warningState.size >= MAX_SCOPES) warningState.delete(warningState.keys().next().value);
    warningState.set(key, { time: now, suppressed: 0 });
    console.warn(`🐈‍⬛ [FCM] ${key}${suppressed ? ` (${suppressed} repeated warnings suppressed)` : ''}:`, warningMessage(error));
}

/** 目前追蹤的 scope 數量（測試用）。 */
const warningScopeCount = () => warningState.size;

export { warnLimited, warningScopeCount, MAX_SCOPES };
