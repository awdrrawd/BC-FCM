// ==UserScript==
// @name         本地測試 - FCM
// @namespace    https://github.com/awdrrawd/BC-FCM
// @version      0.2
// @description  FCM 本地開發載入器
// @author       Likolisu
// @icon         https://raw.githubusercontent.com/awdrrawd/liko-tool-Image-storage/refs/heads/main/Images/LOGO_2.png
// @supportURL   https://github.com/awdrrawd/BC-FCM
// @downloadURL  https://awdrrawd.github.io/BC-FCM/loader.local.user.js
// @updateURL    https://awdrrawd.github.io/BC-FCM/loader.local.user.js
// @match        https://*.bondageprojects.elementfx.com/R*/BondageClub/
// @match        https://*.bondage-europe.com/R*/BondageClub/
// @match        https://*.bondageeurope.com/R*/BondageClub/
// @match        https://*.bondage-asia.com/club/R*/
// @exclude      *://*/*changelog.html*
// @run-at       document-end
// @grant        none
// ==/UserScript==

window.Liko = window.Liko ?? {};
if (window.Liko.FCM) {
    console.warn('🐈‍⬛ [FCM] ⚠️ 已載入，略過重複匯入。');
} else {
    import(`http://localhost:5176/assets/main.js?v=${Date.now()}`)
        .catch(e => console.error('🐈‍⬛ [FCM] 本地載入失敗（vite preview 有開嗎？）:', e));
}

// Local dev loader: reads the bundle from the local vite preview server.
// The ?v= timestamp busts the cache so every reload picks up the latest build.
// Run ` npm run dev ` , then reload BC.
