// BC canvas 按鈕（大廳、聊天室）共用的版面與繪製。
// 繪製與點擊判定必須使用同一個矩形，所以兩邊都從這裡取座標，不各自重算。
// 本檔不 import 任何專案模組（只讀 BC 全域），方便單元測試。

const CANVAS_WIDTH = 2000;
const DEFAULT_SPLIT = 1000;

/** 大廳按鈕矩形 [x, y, w, h]：BC 大廳右上角第一排左側的空位（原生按鈕從 x=1645 開始）。 */
const HALL_BUTTON_RECT = Object.freeze([1525, 25, 90, 90]);

/**
 * 聊天室左側（角色／地圖）與聊天欄的分割線 X 座標。
 * R135 起玩家可拖曳（500–1500），聊天欄隱藏時為 2000；取不到時退回預設 1000。
 */
function chatRoomSplitX(globals = globalThis) {
    const split = globals.ChatRoomMapViewSplitPosition;
    return typeof split === 'number' && Number.isFinite(split) ? split : DEFAULT_SPLIT;
}

/**
 * 聊天室按鈕矩形 [x, y, w, h]：貼著分割線左側；預設分割 1000 時 x 等同 BTN_X（955）。
 * @param {{ y: number, w: number, h: number }} button
 * @param {number} split 分割線 X（見 chatRoomSplitX）
 */
function chatRoomButtonRect({ y, w, h }, split) {
    const x = Math.min(Math.max(split - w, 0), CANVAS_WIDTH - w);
    return [x, y, w, h];
}

/**
 * 玩家是否處於高潮鎖定中：BC 的 ChatRoomClick 此時只允許聊天與高潮小遊戲，其他點擊一律忽略，
 * FCM 的聊天室按鈕要跟著不可點（繪製為停用、點擊不處理）。
 */
function isOrgasmLocked(player = globalThis.Player) {
    return (player?.ArousalSettings?.OrgasmTimer ?? 0) > 0;
}

/**
 * 用 BC 原生 DrawButton 畫按鈕（含滑鼠懸停與 tooltip），再疊上圖示。
 * 透明度只影響這顆按鈕，結束時還原為原本的值（即使繪製途中丟出例外）。
 * @param {{ rect: readonly number[], color: string, icon?: CanvasImageSource | null, pad?: number,
 *           alpha?: number, tooltip?: string | null, disabled?: boolean }} options
 */
function drawCanvasButton({ rect, color, icon = null, pad = 0, alpha = 1, tooltip = null, disabled = false }) {
    const [x, y, w, h] = rect;
    const previousAlpha = MainCanvas.globalAlpha;
    MainCanvas.globalAlpha = alpha;
    try {
        DrawButton(x, y, w, h, '', color, '', tooltip, disabled);
        if (icon) DrawImageResize(icon, x + pad, y + pad, w - pad * 2, h - pad * 2);
    } finally {
        MainCanvas.globalAlpha = previousAlpha;
    }
}

export { HALL_BUTTON_RECT, isOrgasmLocked, chatRoomSplitX, chatRoomButtonRect, drawCanvasButton };
