// Worker 只能用 postMessage 傳資料，Error 物件傳不過去。Worker 端送出 { message, name, stack }，
// 主執行緒用這裡重建：外層 Error 帶 message，原始的 name／stack 放在 cause，記錄時不會遺失來源。
function restoreWorkerError({ message, name, stack } = {}, fallback = 'Worker failed') {
    const text = message || fallback;
    const remote = new Error(text);
    if (name) remote.name = name;
    if (stack) remote.stack = stack;
    return new Error(text, { cause: remote });
}

export { restoreWorkerError };
