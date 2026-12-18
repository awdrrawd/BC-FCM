// 主面板標題列拖曳。
// 面板預設以 CSS 置中（left/top:50% + transform:translate(-50%,-50%)）。必須等到「真的開始移動」
// 才一次改成 left/top 像素定位並清掉 transform；若在按下滑鼠時就先清 transform，left/top 仍是 50%，
// 面板左上角會瞬間跳到畫面中央（視覺上彈到右下角），連單純點一下標題列（例如左上角的 FCM 圖示）都會觸發。

/**
 * @param {HTMLElement} panel 面板
 * @param {HTMLElement} handle 標題列
 * @param {{ minVisible?: number }} [options] 面板左右至少要留在畫面內的寬度
 */
export function installPanelDrag(panel, handle, { minVisible = 80 } = {}) {
    const drag = { on: false, moved: false, ox: 0, oy: 0 };
    handle.addEventListener('mousedown', event => {
        if (event.button !== 0 || event.target.closest('button') || panel.classList.contains('maximized')) return;
        const rect = panel.getBoundingClientRect();   // 含 transform 後的實際位置
        drag.on = true; drag.moved = false;
        drag.ox = event.clientX - rect.left; drag.oy = event.clientY - rect.top;
        event.preventDefault();
    });
    document.addEventListener('mousemove', event => {
        if (!drag.on) return;
        // 夾住位置：讓標題列永遠留在畫面內，避免拖出視窗後找不到
        const handleHeight = handle.offsetHeight || 46;
        const width = panel.offsetWidth || 400;
        const top = Math.max(0, Math.min(event.clientY - drag.oy, window.innerHeight - handleHeight));
        const left = Math.max(minVisible - width, Math.min(event.clientX - drag.ox, window.innerWidth - minVisible));
        if (!drag.moved) { drag.moved = true; panel.style.transform = 'none'; }
        panel.style.left = `${left}px`; panel.style.top = `${top}px`;
    });
    document.addEventListener('mouseup', () => { drag.on = false; });
}
