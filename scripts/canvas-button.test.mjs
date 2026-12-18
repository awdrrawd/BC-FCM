import test from 'node:test';
import assert from 'node:assert/strict';
import { HALL_BUTTON_RECT, isOrgasmLocked, chatRoomSplitX, chatRoomButtonRect, drawCanvasButton } from '../src/ui/canvas-button.js';

const BTN = { y: 455, w: 45, h: 45 };

test('chat room split falls back to 1000 when BC does not expose it', () => {
    assert.equal(chatRoomSplitX({}), 1000);
    assert.equal(chatRoomSplitX({ ChatRoomMapViewSplitPosition: 'x' }), 1000);
    assert.equal(chatRoomSplitX({ ChatRoomMapViewSplitPosition: NaN }), 1000);
    assert.equal(chatRoomSplitX({ ChatRoomMapViewSplitPosition: 1234 }), 1234);
});

test('chat room button hugs the left side of the split line', () => {
    assert.deepEqual(chatRoomButtonRect(BTN, 1000), [955, 455, 45, 45]);   // legacy BTN_X
    assert.deepEqual(chatRoomButtonRect(BTN, 500), [455, 455, 45, 45]);
    assert.deepEqual(chatRoomButtonRect(BTN, 1500), [1455, 455, 45, 45]);
    assert.deepEqual(chatRoomButtonRect(BTN, 2000), [1955, 455, 45, 45]);  // chat hidden
    assert.equal(chatRoomButtonRect(BTN, 10)[0], 0);                       // never off-canvas
});

test('hall button sits in the free slot left of the native first row', () => {
    assert.deepEqual([...HALL_BUTTON_RECT], [1525, 25, 90, 90]);
});

test('drawCanvasButton restores globalAlpha even if drawing throws', () => {
    const calls = [];
    globalThis.MainCanvas = { globalAlpha: 0.4 };
    globalThis.DrawButton = (...args) => calls.push(['button', MainCanvas.globalAlpha, ...args]);
    globalThis.DrawImageResize = (...args) => calls.push(['icon', MainCanvas.globalAlpha, ...args]);
    drawCanvasButton({ rect: [10, 20, 40, 40], color: 'Gray', icon: {}, pad: 4, alpha: 0.75, tooltip: 'tip' });
    assert.equal(MainCanvas.globalAlpha, 0.4);
    assert.deepEqual(calls[0].slice(0, 8), ['button', 0.75, 10, 20, 40, 40, '', 'Gray']);
    assert.deepEqual(calls[1].slice(3, 7), [14, 24, 32, 32]);
    globalThis.DrawImageResize = () => { throw new Error('boom'); };
    assert.throws(() => drawCanvasButton({ rect: [0, 0, 10, 10], color: 'White', icon: {}, alpha: 0.5 }), /boom/);
    assert.equal(MainCanvas.globalAlpha, 0.4);
});

test('orgasm lock follows BC: only an active OrgasmTimer blocks the button', () => {
    assert.equal(isOrgasmLocked(undefined), false);
    assert.equal(isOrgasmLocked({}), false);
    assert.equal(isOrgasmLocked({ ArousalSettings: { OrgasmTimer: 0 } }), false);
    assert.equal(isOrgasmLocked({ ArousalSettings: { OrgasmTimer: 123456 } }), true);
});
