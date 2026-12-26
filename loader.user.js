// ==UserScript==
// @name         Liko - FCM
// @name:zh      Liko的好友與房間管理
// @namespace    https://github.com/awdrrawd/liko-Plugin-Repository
// @version      1.2
// @description  Friends & Room Manager | 好友與房間管理
// @author       Likolisu
// @icon         https://raw.githubusercontent.com/awdrrawd/liko-tool-Image-storage/refs/heads/main/Images/LOGO_2.png
// @supportURL   https://github.com/awdrrawd/BC-FCM/issues
// @downloadURL  https://awdrrawd.github.io/BC-FCM/loader.user.js
// @updateURL    https://awdrrawd.github.io/BC-FCM/loader.user.js
// @match        https://*.bondageprojects.elementfx.com/R*/BondageClub/
// @match        https://*.bondage-europe.com/R*/BondageClub/
// @match        https://*.bondageeurope.com/R*/BondageClub/
// @match        https://*.bondage-asia.com/club/R*/
// @exclude      *://*/*changelog.html*
// @run-at       document-end
// @grant        none
// ==/UserScript==

// Thin loader: pulls the built FCM bundle from GitHub Pages and lets it run.
// Source & modules live at https://github.com/awdrrawd/BC-FCM (built by CI to /assets/main.js).
window.Liko = window.Liko ?? {};
if (window.Liko.FCM) {
    console.warn('🐈‍⬛ [FCM] ⚠️ 已載入，略過重複匯入。');
} else {
    import(`https://awdrrawd.github.io/BC-FCM/assets/main.js?v=${Date.now()}`)
        .catch(e => console.error('🐈‍⬛ [FCM] 載入失敗:', e));
}
