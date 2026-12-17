import { modApi, cfg, MOD_VER, BTN_X, BTN_Y, BTN_W, BTN_H } from './config.js';
import { FCM_ICON_SVG, fcmIconImage } from '../ui/fcm-icon.js';
import { SEARCH_ICON } from '../ui/icons.js';
import { T } from '../i18n/i18n.js';
import { setOnlineFriends } from '../data/data.js';
import { PDB, syncRoomAvatar } from '../data/profile-db.js';
import { notifyPanelChange, panelOpen, panelMini, buildPanel, togglePanel, closePanel, openPanel, openPeopleSearch } from '../panel/panel.js';
import { refreshWhisperUi, installWhisperUiEvents, _drawWavOnCanvas } from '../chat/chat-fx.js';
import { isProfileShareMessage, wpsHandleMessage, installWpsOpenHandler } from '../chat/wps-share.js';
import { handleIncomingFriendReq, handleIncomingRoomShare, FRIENDREQ_MSG, ROOMSHARE_TAG } from '../chat/actions.js';
import { handleIncomingBeep, handleIncomingBeepDisplay, handleIncomingPrivateChat, handleIncomingChatMessageId, handleIncomingChatTag, handleIncomingFriendRequestNotice, handleIncomingWhisper, handleIncomingWhisperDisplay, handleOutgoingServerSend, handleOnlineFriendsUpdate } from '../communication/chat.js';
import { shouldBypassBcxReceiveRules } from '../communication/bcx-compat.js';
import { warnLimited } from './logger.js';
import { externalSeenDrawn } from '../data/profile-seen.js';
import { decorateInfoSheetRelations } from './info-sheet-relations.js';

// Profile 關係人快速搜尋：BC 資訊頁是 DOM 畫面，InformationSheetLoad 完成後直接在關係列上附加搜尋入口。
let _introShown = false;   // 初始化提示只顯示一次

// R135 起聊天室左側（角色／地圖）與聊天欄的分割位置可調整（ChatRoomMapViewSplitPosition，預設 1000）。
// 按鈕貼著分割線左側；預設 1000 時等同原本的 BTN_X(955)，取不到該變數時也退回 BTN_X。
function chatRoomButtonX() {
    const split = globalThis.ChatRoomMapViewSplitPosition;
    if (typeof split !== 'number' || !Number.isFinite(split)) return BTN_X;
    return Math.min(Math.max(split - BTN_W, 0), 2000 - BTN_W);
}
let _hooksRegistered = false;

const INFO_SEARCH_STYLE_ID = 'fcm-info-search-style';
// 資訊頁關係人搜尋圖示：顏色一律 currentColor，跟著所在 since 行的文字色走（MISC 的 --lce-text 染色範圍內）
function _ensureInfoSearchStyle() {
    if (document.getElementById(INFO_SEARCH_STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = INFO_SEARCH_STYLE_ID;
    st.textContent = `
.fcm-info-search-since{cursor:pointer;}
.fcm-info-search-since:focus-visible{outline:1px solid currentColor;outline-offset:2px;}
.fcm-info-search,.fcm-info-search-icon{flex:none;display:inline-flex;align-items:center;vertical-align:-0.2em;margin:0 0 0 .4em;padding:0;height:1.15em;border:0;background:none;color:inherit;font:inherit;line-height:0;opacity:.75;transition:opacity .15s;}
.fcm-info-search{justify-content:center;width:1.15em;cursor:pointer;}
.fcm-info-search:hover,.fcm-info-search:focus-visible,.fcm-info-search-since:hover .fcm-info-search-icon,.fcm-info-search-since:focus-visible .fcm-info-search-icon{opacity:1;}
.fcm-info-search svg,.fcm-info-search-glyph svg{width:100%;height:100%;display:block;stroke-width:2.25;}
.fcm-info-search-glyph{display:inline-block;flex:none;width:1.15em;height:1.15em;}
.fcm-info-search-label{display:inline-block;max-width:0;margin-left:0;overflow:hidden;white-space:nowrap;opacity:0;line-height:1;font-size:.95em;transition:max-width .2s ease,margin-left .2s ease,opacity .2s ease;}
.fcm-info-search-since:hover .fcm-info-search-label,.fcm-info-search-since:focus-visible .fcm-info-search-label{max-width:8em;margin-left:.25em;opacity:1;}`;
    document.head.appendChild(st);
}

function _makeInfoSearchButton(member) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fcm-info-search';
    btn.innerHTML = SEARCH_ICON;
    btn.title = `${T('btnSearch')} (${member})`;
    btn.setAttribute('aria-label', `${T('btnSearch')} (${member})`);
    btn.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); openPeopleSearch(member); });
    return btn;
}

// 讓整條行（BC 的 since 行、AFC 的日期行）可點開人員查詢，行尾附放大鏡圖示（懸停展開文字）
function _attachSinceSearch(line, member) {
    const open = () => openPeopleSearch(member);
    line.classList.add('fcm-info-search-since');
    line.setAttribute('role', 'button');
    line.tabIndex = 0;
    line.addEventListener('click', ev => { ev.preventDefault(); open(); });
    line.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(); } });
    const icon = document.createElement('span');
    icon.className = 'fcm-info-search-icon';
    icon.setAttribute('aria-hidden', 'true');
    const glyph = document.createElement('span');
    glyph.className = 'fcm-info-search-glyph';
    glyph.innerHTML = SEARCH_ICON;
    const label = document.createElement('span');
    label.className = 'fcm-info-search-label';
    label.textContent = T('btnSearch');   // 依目前語言顯示（搜尋 / Search）
    icon.append(glyph, label);
    line.append(icon);
}

// AFC「更多戀人」面板（DOM）：在每個條目的日期行（.afc-lover-date）後附加搜尋圖示。
// AFC 重建面板時會產生新元素，所以以面板元素上的旗標避免重複附加。
function _decorateAfcPanel(panel) {
    if (!panel || panel.dataset.fcmSearch || !cfg.profileRelations) return;
    panel.dataset.fcmSearch = '1';
    _ensureInfoSearchStyle();
    for (const row of panel.querySelectorAll('.afc-lover[data-member-number]')) {
        const member = Number(row.dataset.memberNumber);
        const date = row.querySelector('.afc-lover-date');
        if (!date || !Number.isSafeInteger(member) || member <= 0) continue;
        _attachSinceSearch(date, member);
    }
}

function _afcPanelOpen() {
    try { const A = window.Liko && window.Liko.AFC; return !!(A && typeof A.isProfilePanelOpen === 'function' && A.isProfilePanelOpen()); } catch (error) { warnLimited('AFC panel state probe failed', error); return false; }
}

function registerHooks() {
    if (_hooksRegistered) return;
    _hooksRegistered = true;
    const bypassedBeeps = new WeakSet();
    modApi.hookFunction('ServerAccountBeep', 10, (args, next) => {
        const data = args[0];
        // FCM 好友邀請借用 Leash 封包，但沒有任何房間資料；必須在此攔截，
        // 不可繼續交給 ServerHandleLeashBeep。
        if (data?.BeepType === 'Leash' && data?.Message === FRIENDREQ_MSG && !data?.ChatRoomName && !data?.ChatRoomSpace) {
            try { handleIncomingFriendReq(data.MemberNumber, data.MemberName); } catch (error) { warnLimited('friend request handling failed', error); }
            try { handleIncomingFriendRequestNotice(data); } catch (error) { warnLimited('friend request notice failed', error); }
            return;
        }
        if (data && shouldBypassBcxReceiveRules()) {
            if (handleIncomingPrivateChat(data)) return;
            try { handleIncomingBeep(data); bypassedBeeps.add(data); } catch (error) { warnLimited('BCX bypass beep handling failed', error); }
        }
        return next(args);
    });
    // BCX uses priority 5 for its receive rule. Running the normal FCM capture
    // below it means blocked beeps never reach FCM; priority 10 above is only
    // used when the explicit bypass setting is enabled.
    modApi.hookFunction('ServerAccountBeep', 0, (args, next) => {
        const data = args[0];
        if (handleIncomingPrivateChat(data)) return;
        if (data && !bypassedBeeps.has(data)) { try { handleIncomingBeep(data); } catch (error) { warnLimited('beep handling failed', error); } }
        const log = document.getElementById('TextAreaChatLog');
        const previous = log?.lastElementChild;
        const result = next(args);
        const added = log?.lastElementChild;
        if (added && added !== previous) {
            try { handleIncomingBeepDisplay(data, added); } catch (error) { warnLimited('private beep tags failed', error); }
        }
        return result;
    });
    modApi.hookFunction('ServerSend', 10, (args, next) => {
        try { handleOutgoingServerSend(args[0], args[1]); } catch (error) { warnLimited('outgoing chat capture failed', error); }
        return next(args);
    });
    modApi.hookFunction('ServerAccountQueryResult', 0, (args, next) => {
        const data = args[0];
        if (data?.Query === 'OnlineFriends' && Array.isArray(data.Result)) {
            setOnlineFriends(data.Result);
            handleOnlineFriendsUpdate(data.Result);
        }
        const r = next(args);
        if (data?.Query === 'OnlineFriends') notifyPanelChange('presence');
        return r;
    });
    // BC 只在這裡切換語言：切換後通知共用 i18n 引擎重新偵測並推送給監聽者。
    modApi.hookFunction('TranslationSwitchLanguage', 0, (args, next) => {
        const result = next(args);
        // 通知失敗不可影響 BC 本身的語言切換。
        try { window.Liko.__Sys_i18n__.refreshLanguage(); } catch (error) { warnLimited('i18n language refresh failed', error); }
        return result;
    });

    // BC's ChatRoomSync is async (it awaits CommonSetScreen). Await it so the room
    // state, screen and ChatRoomCharacter are ready before FCM reads them; otherwise
    // the one-time intro hint is consumed while ChatRoomSendLocal is still a no-op.
    modApi.hookFunction('ChatRoomSync', 0, async (args, next) => {
        const profiles = (args[0]?.Character || []).map(raw => ({
            memberNumber: raw.MemberNumber, bundle: PDB.capture(raw),
        }));
        const r = await next(args);
        if (!ChatRoomData) return r;   // sync was rejected by BC
        // 初始化提示：ChatRoomSendLocal 只在房內生效，故延到首次進房時顯示一次
        notifyPanelChange('room'); notifyPanelChange('presence');
        if (!_introShown) {
            _introShown = true;
            ChatRoomSendLocal(T('initHint', MOD_VER), 0);
        }
        for (const profile of profiles) {
            const C = ChatRoomCharacter.find(c => c.MemberNumber === profile.memberNumber);
            if (!C) continue;
            if (cfg.saveMode !== 'off') void PDB.save(C, profile.bundle);
            if (cfg.avatars) void syncRoomAvatar(C);
        }
        return r;
    });
    modApi.hookFunction('ChatRoomSyncMemberJoin', 0, (args, next) => {
        const memberNumber = args[0]?.Character?.MemberNumber;
        const bundle = PDB.capture(args[0]?.Character);
        const r = next(args);
        notifyPanelChange('room'); notifyPanelChange('presence');
        const C = memberNumber && ChatRoomCharacter.find(c => c.MemberNumber === memberNumber);
        if (C) {
            if (cfg.saveMode !== 'off') void PDB.save(C, bundle);
            if (cfg.avatars) void syncRoomAvatar(C);
        }
        return r;
    });
    modApi.hookFunction('ChatRoomSyncRoomProperties', 0, (args, next) => {
        // BC 原函式或其他 Mod 的例外照常往外傳；面板更新放 finally，仍會執行。
        try { return next(args); }
        finally {
            try { notifyPanelChange('room'); } catch (error) { warnLimited('room panel refresh failed', error); }
        }
    });
    modApi.hookFunction('ChatRoomSyncMemberLeave', 0, (args, next) => {
        const r = next(args);
        notifyPanelChange('room'); notifyPanelChange('presence');
        return r;
    });
    modApi.hookFunction('ChatRoomSyncReorderPlayers', 0, (args, next) => {
        const result = next(args); notifyPanelChange('room'); return result;
    });
    // R135：ChatRoomSyncSingle 已改為空函式（deprecated），伺服器的 ChatRoomSyncSingle 事件
    // 與 ChatRoomSyncCharacter 事件都改由 ChatRoomSyncCharacter 處理，因此改掛這個函式。
    modApi.hookFunction('ChatRoomSyncCharacter', 0, (args, next) => {
        const result = next(args); notifyPanelChange('room'); return result;
    });
    modApi.hookFunction('DrawProcess', 10, (args, next) => {
        next(args);
        if (CurrentScreen === 'ChatRoom' && CurrentCharacter === null) {
            if (cfg.btnShowChatRoom) {
                const btnColor = (panelOpen || panelMini) ? 'Pink' : 'Gray';
                MainCanvas.globalAlpha = 0.75;
                const btnX = chatRoomButtonX();
                DrawButton(btnX, BTN_Y, BTN_W, BTN_H, '', btnColor, '', 'Friends & Room Manager');
                if (fcmIconImage) { const pad = 4; DrawImageResize(fcmIconImage, btnX + pad, BTN_Y + pad, BTN_W - pad * 2, BTN_H - pad * 2); }
                MainCanvas.globalAlpha = 1.0;
            }
        }
        // 密語頭像要每幀重畫（在 next() 之後才會蓋在最上層）
        if (CurrentScreen === 'ChatRoom' && CurrentCharacter === null) _drawWavOnCanvas();
    });

    modApi.hookFunction('ChatRoomClick', 10, (args, next) => {
        if (cfg.btnShowChatRoom && MouseIn(chatRoomButtonX(), BTN_Y, BTN_W, BTN_H)) { buildPanel(); togglePanel(); return; }
        next(args);
    });
    modApi.hookFunction('ChatRoomLeave', 0, (args, next) => { closePanel(); return next(args); });

    // ── Main Hall button ──────────────────────────────────────────
    const HALL_BTN_X = 1525, HALL_BTN_Y = 25, HALL_BTN_W = 90, HALL_BTN_H = 90;
    modApi.hookFunction('MainHallRun', 10, (args, next) => {
        next(args);
        if (!cfg.btnShowMainHall) return;
        const btnColor = (panelOpen || panelMini) ? 'Pink' : 'White';
        DrawButton(HALL_BTN_X, HALL_BTN_Y, HALL_BTN_W, HALL_BTN_H, '', btnColor, '', 'FCM');
        if (fcmIconImage) {
            const pad = 8;
            DrawImageResize(fcmIconImage, HALL_BTN_X + pad, HALL_BTN_Y + pad, HALL_BTN_W - pad * 2, HALL_BTN_H - pad * 2);
        }
    });
    modApi.hookFunction('MainHallClick', 10, (args, next) => {
        if (cfg.btnShowMainHall && MouseIn(HALL_BTN_X, HALL_BTN_Y, HALL_BTN_W, HALL_BTN_H)) {
            buildPanel(); togglePanel(); return;
        }
        return next(args);
    });

    // Explicit receive bypass: capture whispers before BCX's priority-5 rule.
    modApi.hookFunction('ChatRoomMessage', 10, (args, next) => {
        if (shouldBypassBcxReceiveRules()) { try { handleIncomingWhisper(args[0]); } catch (error) { warnLimited('BCX bypass whisper handling failed', error); } }
        return next(args);
    });
    // WPS hidden share messages
    modApi.hookFunction('ChatRoomMessage', 0, (args, next) => {
        const data = args[0];
        if (handleIncomingPrivateChat(data)) return;
        if (data?.Type === 'Hidden' && data?.Content === 'FCM::CHAT::TAG' && handleIncomingChatTag(data)) return;
        if (data?.Type === 'Hidden' && data?.Content === 'FCM::CHAT::MESSAGE' && handleIncomingChatMessageId(data)) return;
        if (data?.Type === 'Hidden' && isProfileShareMessage(data)) {
            wpsHandleMessage(data);
            return;
        }
        // 房間分享（Action 對所有人可見）→ 先讓 BC 正常顯示，再疊上 FCM 專屬加入按鈕
        if (data?.Type === 'Action' && Array.isArray(data?.Dictionary) && data.Dictionary.some(e => e?.Tag === ROOMSHARE_TAG)) {
            const r = next(args);
            try { handleIncomingRoomShare(data); } catch (error) { warnLimited('room share handling failed', error); }
            return r;
        }
        return next(args);
    });
    modApi.hookFunction('ChatRoomMessageDisplay', 99, (args, next) => {
        const result = next(args);
        try { handleIncomingWhisperDisplay(args[0], args[1], args[2], result); } catch (error) { warnLimited('whisper display handling failed', error); }
        return result;
    });

    installWpsOpenHandler();
    installWhisperUiEvents();
    modApi.hookFunction('ChatRoomSetTarget', 0, (args, next) => {
        const result = next(args);
        refreshWhisperUi();
        return result;
    });
    // BC 的資訊頁是 DOM 畫面：載入完成後補上 FCM 按鈕、「最後見面」與關係人搜尋入口。
    modApi.hookFunction('InformationSheetLoad', 0, async (args, next) => {
        const result = await next(args);
        const sheet = document.getElementById('information-sheet-screen');
        const character = InformationSheetSelection;
        if (!sheet || !character) return result;
        if (cfg.btnShowProfile && character.IsPlayer()) {
            const menu = sheet.querySelector('#information-sheet-screen-menu');
            const icon = `data:image/svg+xml,${encodeURIComponent(FCM_ICON_SVG)}`;
            menu?.append(InformationSheetMenuButton('fcm-profile-open', openPanel, icon, 'FCM'));
        }
        if (character.BCESeen && !externalSeenDrawn()) {
            const seen = document.createElement('p');
            seen.textContent = `${T('profileLastSeen')} ${new Date(character.BCESeen).toLocaleString()}`;
            sheet.querySelector('.information-sheet-identity-slot')?.append(seen);
        }
        if (cfg.profileRelations) {
            _ensureInfoSearchStyle();
            // 主人／戀人列：整條「持續時間 (information-sheet-since)」可點，行尾附放大鏡圖示；
            // 沒有該行（無起算時間）時退回名稱行尾的按鈕
            decorateInfoSheetRelations(sheet, { attachSince: _attachSinceSearch, makeButton: _makeInfoSearchButton });
        }
        return result;
    });
    modApi.hookFunction('DrawCharacter', 5, (args, next) => {
        try {
            const C = args[0];
            if (cfg.ghostHide && C && C.MemberNumber !== Player.MemberNumber) {
                const gl = Player.GhostList;
                if (Array.isArray(gl) && gl.includes(C.MemberNumber)) return;
            }
        } catch (error) { warnLimited('ghost drawing suppression failed', error); }
        return next(args);
    });

    // AFC「更多戀人」面板（DOM）：AFC 重新產生面板後立即附加，避免等到下一幀才出現
    document.addEventListener('afc:profile-panel-rendered', ev => {
        try { if (cfg.profileRelations) _decorateAfcPanel(ev.detail?.panel); }
        catch (error) { warnLimited('AFC profile panel decoration failed', error); }
    });
    // 面板在事件之外被開啟或重建時的補強（_decorateAfcPanel 以 dataset 旗標避免重複附加）
    modApi.hookFunction('InformationSheetRun', 8, (args, next) => {
        const r = next(args);
        try { if (cfg.profileRelations && _afcPanelOpen()) _decorateAfcPanel(document.getElementById('afc-profile-panel')); }
        catch (error) { warnLimited('AFC profile panel decoration failed', error); }
        return r;
    });
}

export { registerHooks };
