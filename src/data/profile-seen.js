import { warnLimited } from '../core/logger.js';
// Profile 資訊頁右上角的「最後見面」時間。
// 欄位名 BCESeen 沿用 WCE / LCE：只要從保存的 Profile 重建角色，就把 seen 寫進去；
// WCE / LCE 的個資功能啟用時由它們顯示，否則由 FCM 自己顯示（避免出現兩次）。

/** 從保存的 Profile 重建出角色後呼叫，讓資訊頁知道這份資料的觀察時間。 */
function markSeen(character, profile) {
    const seen = Number(profile?.seen);
    if (character && typeof character === 'object' && Number.isFinite(seen) && seen > 0) character.BCESeen = seen;
    return character;
}

// WCE 或 LCE 的個資功能啟用中 → 它們會自己保存 Profile、也會顯示同一行字。
function externalProfilesEnabled() {
    try {
        if (globalThis.FBC_VERSION && typeof globalThis.fbcSettingValue === 'function'
            && globalThis.fbcSettingValue('pastProfiles') === true) return true;
    } catch (error) { warnLimited('WCE/FBC pastProfiles probe failed', error); }
    try {
        const lce = window.Liko?.LCE;
        if (typeof lce?.pastProfiles?.get === 'function' && lce.getFeature?.('pastProfiles') === true) return true;
    } catch (error) { warnLimited('LCE pastProfiles probe failed', error); }
    return false;
}

export { markSeen, externalProfilesEnabled };
