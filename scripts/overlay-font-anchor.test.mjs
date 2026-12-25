import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// BC R135 把 html 字體改成 min(4dvh,2dvw)（1080p 約 40px）。FCM 掛在 body 底下的浮層若沒有自己的
// 字體錨點，沒指定大小的文字、按鈕、輸入框都會跟著放大。這個測試掃描所有 createDialogHost 的
// overlayClass，確認每一個都有 font-size:16px 的錨點規則，之後新增彈窗漏掉時會直接失敗。

const SRC = new URL('../src/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
function walk(dir) {
    return readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? walk(path) : path.endsWith('.js') ? [path] : [];
    });
}

// 掃描整個 src/：樣式檔搬家或拆分時不需要改這個測試。
const sources = walk(SRC).map(file => readFileSync(file, 'utf8'));
const styleSources = sources.join('\n');

function hasFontAnchor(className) {
    const escaped = className.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
    // 選擇器清單裡出現 .className（後面不能再接字元，避免 .fcm-chat-modal 誤中 .fcm-chat-modal-overlay），
    // 且同一個規則區塊含 font-size:16px。
    return new RegExp(`[^{}]*\\.${escaped}(?![\\w-])[^{}]*\\{[^}]*font-size:16px`).test(styleSources);
}

test('every dialog overlay mounted under body has a 16px font anchor', () => {
    const overlays = new Set(['fcm-overlay']); // createDialogHost 的預設 overlayClass
    for (const source of sources) {
        for (const match of source.matchAll(/overlayClass:\s*'([^']+)'/g)) overlays.add(match[1]);
    }
    for (const className of overlays) {
        assert.ok(hasFontAnchor(className), `.${className} has no font-size:16px anchor (BC R135 html font scales with the viewport)`);
    }
});
