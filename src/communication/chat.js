import { markSeen } from '../data/profile-seen.js';
import { processChatMedia } from './chat/controllers/chat-media.js';
import { cfg, saveCfg, isMobile } from '../core/config.js';
import { getDisplayName as getSharedDisplayName, getRoomInfo, inRoomFn, getOnlineFriend, requestOnlineFriends, buildFriendList, getAllRels, isFav, toggleFav, isBeepContact } from '../data/data.js';
import { getCachedRoomInfo, queryRoomInfo, fetchRoomFull } from '../panel/panel-rooms-data.js';
import { PDB, _pc, Snapshot, loadAvatarFromBundle, syncRoomAvatar } from '../data/profile-db.js';
import { ChatStore, OfflineQueue } from './chat/data/index.js';
import { T, TH } from '../i18n/i18n.js';
import { chatFontFamily } from './chat-font.js';
import { installDragScroll } from '../ui/drag-scroll.js';
import { themeColors } from '../core/themes.js';
import { showAddFriendConfirm, showRoomJoinConfirm, showIncomingRoomInvite, roomInfoFromResult } from '../chat/actions.js';
import { canSendBcxWhisper, sendBcxAwareBeep, sendBcxAwareWhisper } from './bcx-compat.js';
import { warnLimited } from '../core/logger.js';
import { initChatAudio, playNotificationSound } from './chat-audio.js';
import {
    ChatConversationController, chatPanelSession, createChatBalloonController, createChatComposer,
    createChatContactCardController, createChatConversationEvents, createChatDrafts, createChatConversationPresence,
    createChatDialogs, createChatForwardTargetsController, createChatHistoryViewportController,
    createChatLifecycle, createChatListController, createChatListNavigation, createChatMemberMenu, createChatMemberSelection,
    createChatMessageAppender, createChatMessageImagesController,
    createChatMessageSelectionController, createChatPanelControls, createChatRenderer,
    createChatReplyController, createChatRuntime, createChatShellEvents, createProfileSuggestionController,
    resetBalloonInteraction,
} from './chat/controllers/index.js';
import {
    balloonPreviewText, cleanMessage, createChatAutoReplyService, createChatContactService,
    createChatConversationActions, createOfflineDeliveryService, createChatMessageRecorder, createChatOwnProfileService,
    createChatPresenceService, createChatProfileViewer, createChatRoomActions, createChatRoomStateService,
    createChatSelectedActions, createChatSender, createChatTransportHandler,
    exportConversation as exportConversationFile, normalizeMessage as normalizeTransportMessage,
} from './chat/services/index.js';
import {
    chatShellHtml, conversationMessagesHtml, createChatConversationPresenter, createChatListPresenter,
    createChatSidebarView, injectChatStyles, updateMultiSelectUi as syncMultiSelectUi,
} from './chat/views/index.js';
import { bindChatProfileEvents, bindChatSettingsEvents, createChatMessageActionsController } from './chat/events/index.js';
import { WATER_ICON } from '../ui/icons.js';
import { createNativeChatTags } from './chat/controllers/chat-native-tags.js';

import { createChatTranslationService } from './chat/services/chat-translation.js';
import { createChatTranslationController } from './chat/controllers/chat-translation.js';

import { createChatIndexRefresh } from './chat/controllers/chat-index-refresh.js';

ChatStore.isMessageVisible = message => cfg.mergeWhispers !== false || message.channel !== 'whisper';
let appliedMergeWhispers = cfg.mergeWhispers !== false;
let root = null;
let selectedMember = null;
let messages = [];
function setMessageIndex(value) {
    if (Array.isArray(value)) messages = value.filter(ChatStore.isMessageVisible);
}
const conversation = new ChatConversationController(50, 40);
let activeView = 'chat';
let maximized = false;
let stackedDetail = false;
let suppressOutgoing = 0;
const remoteProfiles = new Map();

function resetMessageSelectionState() {
    messageSelection.reset();
    forwardTargets.reset();
}

const contactService = createChatContactService({
    config: cfg, snapshot: Snapshot, syncRoomAvatar, displayName: getSharedDisplayName, inRoom: inRoomFn, isFriend: isBeepContact,
    getPlayer: () => Player, getRoomCharacters: () => ChatRoomCharacter, getOnlineFriend,
    getRemoteProfiles: () => remoteProfiles,
});
const { avatarHtml, avatarUrl, biography, capability, character, getDisplayName, hydrateAvatars: hydrateChatAvatars, isOnline, sharedProfile } = contactService;
const runWithoutOutgoingCapture = callback => {
    suppressOutgoing++;
    try { return callback(); }
    finally { suppressOutgoing--; }
};
const messageRecorder = createChatMessageRecorder({
    saveSharedProfile: profile => PDB.receiveShared(profile),
    config: cfg,
    normalizeMessage: data => normalizeTransportMessage(data, { displayName: getDisplayName }),
    chatStore: ChatStore,
    conversation,
    isPanelVisible: () => !!root?.isConnected && root.style.display !== 'none',
    isSelectedMember: memberNumber => Number(memberNumber) === Number(selectedMember),
    setMessageIndex,
    appendMessage: message => messageAppender.append(message),
    refreshList: () => chatList.refreshVisible(),
    notifyIncoming: message => {
        chatBalloons.showIncoming(message);
        playNotificationSound();
        autoReply.handle(message);
    },
});
const autoReply = createChatAutoReplyService({
    config: cfg, inRoom: inRoomFn, isOnline, sendWhisper: sendBcxAwareWhisper, sendBeep: sendBcxAwareBeep,
    recordMessage: (...args) => recordMessage(...args), runWithoutOutgoingCapture,
});
const offlineDelivery = createOfflineDeliveryService({
    offlineQueue: OfflineQueue, chatStore: ChatStore, isFriend: isBeepContact, sendBeep: sendBcxAwareBeep, runWithoutOutgoingCapture,
    onDelivered: async stored => {
        setMessageIndex(await ChatStore.recentIndex());
        if (root?.isConnected && root.style.display !== 'none') {
            const element = root.querySelector(`[data-msg-id="${CSS.escape(String(stored?.id || ''))}"]`);
            element?.classList.remove('queued');
            chatList.refreshVisible();
        }
    },
    onError: error => warnLimited('offline message delivery failed', error),
});
const chatSender = createChatSender({
    offlineQueue: OfflineQueue, isFriend: isBeepContact,
    warn: warnLimited,
    loadSharedProfile: async memberNumber => {
        const saved = await PDB.get(memberNumber);
        if (saved?.characterBundle) return { memberNumber, seen: saved.seen, characterBundle: saved.characterBundle };
        const live = character(memberNumber);
        if (!live) return null;
        return { memberNumber, seen: Date.now(), characterBundle: JSON.stringify({ MemberNumber: memberNumber, Name: live.Name || '',
            Nickname: live.Nickname || '', Description: live.Description || '', LabelColor: live.LabelColor,
            Appearance: globalThis.ServerAppearanceBundle(live.Appearance || []), Lovership: live.Lovership || [], Title: live.Title || '' }) };
    },
    canSendWhisper: target => cfg.mergeWhispers !== false && canSendBcxWhisper(target), sendServer: (...args) => ServerSend(...args),
    sendBeep: sendBcxAwareBeep, recordMessage: (...args) => recordMessage(...args), runWithoutOutgoingCapture,
});
const presence = createChatPresenceService({
    config: cfg, saveConfig: saveCfg, getPlayer: () => Player,
    // BC 已沒有 ServerPlayerOnlineSharedSettingsSync，改直接把 OnlineSharedSettings 排入帳號更新佇列。
    syncSharedSettings: () => {
        const player = globalThis.Player;
        if (typeof globalThis.ServerPlayerOnlineSharedSettingsSync === 'function') return globalThis.ServerPlayerOnlineSharedSettingsSync();
        if (player?.OnlineSharedSettings) globalThis.ServerAccountUpdate?.QueueData({ OnlineSharedSettings: player.OnlineSharedSettings });
    },
    onError: error => warnLimited('chat presence sync failed', error),
});
const roomState = createChatRoomStateService({
    getRoomInfo, inRoom: inRoomFn, isFriend: isBeepContact, isOnline, canWhisper: () => cfg.mergeWhispers !== false,
    getCurrentRoom: () => ChatRoomData, text: T,
});
const profileSuggestion = createProfileSuggestionController({
    getRoot: () => root, getSelectedMember: () => selectedMember, getFriendRows: buildFriendList,
    findLiveCharacter: character, loadProfile: memberNumber => PDB.get(memberNumber), displayName: getDisplayName,
    avatarHtml, text: TH,
});
const replyController = createChatReplyController({ getRoot: () => root, cleanMessage, text: TH });
const drafts = createChatDrafts({ getRoot: () => root, getMemberNumber: () => selectedMember });
const composer = createChatComposer({
    onSent: (memberNumber, original) => { if (drafts.get(memberNumber) === original) drafts.clear(memberNumber); },
    text: T,
    getRoot: () => root, getMemberNumber: () => selectedMember, displayName: getDisplayName,
    capability, isFriend: isBeepContact, sender: chatSender, getReplyTarget: replyController.get,
    clearReplyTarget: replyController.clear,
});
const profileViewer = createChatProfileViewer({
    findLiveCharacter: character, loadProfile: memberNumber => PDB.get(memberNumber),
    loadCharacter: (bundle, memberNumber) => globalThis.CharacterLoadOnline(bundle, memberNumber),
    showInformationSheet: characterValue => globalThis.InformationSheetLoadCharacter?.(characterValue), warn: warnLimited, markSeen,
});
const nativeTags = createNativeChatTags({ getSelf: () => Player?.MemberNumber, openProfile: profileViewer.open, displayName: getDisplayName });
const contactCard = createChatContactCardController({
    getRoot: () => root, getMemberNumber: () => selectedMember, loadProfile: memberNumber => PDB.get(memberNumber),
    renderHtml: () => conversationPresenter.contactCardHtml(), hydrateAvatars: hydrateChatAvatars, findLiveCharacter: character,
    createFaceSnapshot: (characterValue, size) => PDB.captureFace(characterValue, size),
    saveSnapshot: (...args) => Snapshot.save(...args), loadAvatarFromBundle,
    addFriend: showAddFriendConfirm, displayName: getDisplayName, openProfile: profileViewer.open,
});
const historyViewport = createChatHistoryViewportController({
    getRoot: () => root, getMemberNumber: () => selectedMember, conversation, store: ChatStore,
    renderMessages: conversationMessagesHtml, bindImages: (...args) => messageImages.bind(...args), syncSelection: () => messageSelection.updateUi(),
    joinRoom: showRoomJoinConfirm, text: T,
});
const forwardTargets = createChatForwardTargetsController({
    getRoot: () => root, getRoomCharacters: () => ChatRoomCharacter, getFriendRows: buildFriendList,
    getSelfMemberNumber: () => Player?.MemberNumber, getConversationMemberNumber: () => selectedMember,
    isFriend: isBeepContact, isOnline, avatarHtml, displayName: getDisplayName, text: TH,
    hasSelection: () => messageSelection.size() > 0, isStackedDetail: () => stackedDetail,
    refreshChatList: () => chatList.refresh(), hydrateAvatars: hydrateChatAvatars, onSelect: memberNumber => selectedActions.forwardTo(memberNumber),
});
const messageSelection = createChatMessageSelectionController({
    getPanel: () => root?.querySelector('#fcm-chat-panel'), getMessages: () => conversation.messages,
    canForwardToRoom: () => !!ChatRoomData, renderUi: syncMultiSelectUi,
    selectedCountText: count => TH('chatSelectedCount', count), onExit: forwardTargets.close,
});
const translationService = createChatTranslationService();
const translationController = createChatTranslationController({
    getRoot: () => root, getMemberNumber: () => selectedMember, translate: translationService.translate, text: T,
});
const messageActions = createChatMessageActionsController({
    translateMessage: translationController.show, closeTranslation: translationController.close,
    getRoot: () => root, messageSelection,
    openProfile: (memberNumber, messageId) => profileViewer.open(memberNumber,
        conversation.messages.find(message => message.id === messageId)?.profiles?.find(profile => profile.memberNumber === Number(memberNumber))),
    replyToMessage: replyController.select,
    isMobile,
});
const conversationPresenter = createChatConversationPresenter({
    getMemberNumber: () => selectedMember, getConfig: () => cfg, getRoom: () => ChatRoomData,
    getRoomCharacters: () => ChatRoomCharacter, getCachedRoomInfo, capability: composer.getChannel, roomState,
    isFriend: isBeepContact, inRoom: inRoomFn, avatarHtml, displayName: getDisplayName, biography,
    hasSavedProfile: memberNumber => !!_pc[memberNumber]?.characterBundle,
    isContactCardOpen: contactCard.isOpen, getMessages: () => conversation.messages,
    getUnread: () => conversation.unread, isMultiSelect: messageSelection.isActive, getSelectMode: messageSelection.getMode,
    getReplyTarget: replyController.get, getSelectedCount: messageSelection.size, text: T,
});
const conversationPresence = createChatConversationPresence({
    getRoot: () => root, getMemberNumber: () => selectedMember, getRoom: () => ChatRoomData,
    getOnlineFriend, roomState, capability: composer.getChannel, inRoom: inRoomFn, sharedProfile,
    getRoomCharacters: () => ChatRoomCharacter, getCachedRoomInfo,
    text: T, queryRoomInfo,
});
const selectedActions = createChatSelectedActions({
    selection: messageSelection, getPlayer: () => Player, getConversationMemberNumber: () => selectedMember,
    displayName: getDisplayName, cleanContent: cleanMessage, capability, isFriend: isBeepContact,
    sender: chatSender, getRoom: () => ChatRoomData,
    sendRoomMessage: (...args) => ServerSend(...args), exportConversation: exportConversationFile,
    biography, avatarUrl, chatColors,
    confirm: (...args) => chatDialogs.confirm(...args), text: T, chatStore: ChatStore, offlineQueue: OfflineQueue,
    removeMessages: ids => {
        messages = messages.filter(message => !ids.has(String(message.id)));
        conversation.messages = conversation.messages.filter(message => !ids.has(String(message.id)));
    },
    afterDelete: () => { refreshConversationMain({ scrollToLatest: false }); chatList.refreshVisible(); chatBalloons.refreshBadges(); },
});
const ownProfile = createChatOwnProfileService({
    config: cfg, saveConfig: saveCfg, getRoot: () => root, getPlayer: () => Player,
    text: T, queueAccountUpdate: data => ServerAccountUpdate.QueueData(data), warn: warnLimited, onSaved: renderChat,
});
const chatDialogs = createChatDialogs({ colors: () => [cfg.panelColor, cfg.fontColor, cfg.accentColor], text: T, htmlText: TH });
const messageImages = createChatMessageImagesController({
    getViewport: () => conversation.viewport, confirm: chatDialogs.confirm, text: T, rerender: renderChat,
});
const messageAppender = createChatMessageAppender({
    getRoot: () => root, conversation, bindImages: (...args) => messageImages.bind(...args),
    updateUnreadNotice: historyViewport.updateUnreadNotice, joinRoom: showRoomJoinConfirm,
});
const roomActions = createChatRoomActions({
    getMemberNumber: () => selectedMember, getRoom: () => ChatRoomData, getRoomCharacters: () => ChatRoomCharacter,
    capability, confirm: chatDialogs.confirm, text: T, runWithoutOutgoingCapture, sendBeep: sendBcxAwareBeep,
    recordMessage: (...args) => recordMessage(...args),
});
const conversationActions = createChatConversationActions({
    getMemberNumber: () => selectedMember, displayName: getDisplayName, confirm: chatDialogs.confirm, text: T,
    chatStore: ChatStore, offlineQueue: OfflineQueue,
    removeFromIndex: memberNumber => { messages = messages.filter(message => Number(message.memberNumber) !== memberNumber); drafts.clear(memberNumber); },
    resetConversation: () => conversation.reset(), exportConversation: exportConversationFile,
    biography, avatarUrl, chatColors, onDeleted: renderChat,
});
const transportHandler = createChatTransportHandler({
    nativeTags, getOutgoing: chatSender.getOutgoing, mergeWhispers: () => cfg.mergeWhispers !== false,
    getPlayer: () => Player, getMessages: () => messages, getRoot: () => root,
    recordMessage: (...args) => recordMessage(...args), chatStore: ChatStore,
    setRemoteProfile: (memberNumber, profile) => remoteProfiles.set(memberNumber, profile), displayName: getDisplayName,
    showRoomInvite: showIncomingRoomInvite, htmlText: TH, warn: warnLimited,
    isEnabled: () => cfg.communicationEnabled, isOutgoingSuppressed: () => suppressOutgoing > 0,
});
const memberMenu = createChatMemberMenu({
    getRoot: () => root, text: T, isPinned: isFav, togglePin: toggleFav,
    openChat: memberNumber => memberSelection.select(memberNumber), refreshList: () => chatList.refreshVisible(),
    getGroups: () => Object.entries(cfg.chatGroups || {}),
    getMemberGroups: memberNumber => (Array.isArray(cfg.chatMemberGroups?.[memberNumber]) ? cfg.chatMemberGroups[memberNumber] : []),
    toggleGroup: (memberNumber, groupId, forceAdd = false) => {
        cfg.chatMemberGroups ||= {};
        const list = Array.isArray(cfg.chatMemberGroups[memberNumber]) ? cfg.chatMemberGroups[memberNumber] : [];
        const has = list.includes(groupId);
        cfg.chatMemberGroups[memberNumber] = has && !forceAdd ? list.filter(id => id !== groupId) : has ? list : [...list, groupId];
        if (!cfg.chatMemberGroups[memberNumber].length) delete cfg.chatMemberGroups[memberNumber];
        saveCfg();
    },
    createGroup: async () => listNavigation.createGroup(await chatDialogs.promptGroupName(), 'groups'),
    getRoomAccess: memberNumber => {
        const state = roomState.get(memberNumber);
        return { canOpenRoom: state.canOpenRoom, hideRoom: state.sameRoom || !!state.roomInfo?.isCurrent };
    },
    requestRoomName: memberNumber => { if (isBeepContact(memberNumber)) requestOnlineFriends(); },
    goToRoom: memberNumber => {
        const info = roomState.get(memberNumber).roomInfo;
        if (!info?.name) return;
        const cached = getCachedRoomInfo(info.name);
        const space = getOnlineFriend(memberNumber)?.ChatRoomSpace;
        const fallback = {
            room: info.name, creator: cached?.Creator || '', count: cached?.MemberCount ?? info.memberCount ?? null,
            limit: cached?.MemberLimit ?? info.memberLimit ?? null, desc: cached?.Description || '', priv: !!info.isPrivate, type: '',
        };
        const lookup = fetchRoomFull(info.name, space).then(full => (full ? roomInfoFromResult(full) : fallback)).catch(error => { warnLimited('room lookup failed', error); return fallback; });
        showRoomJoinConfirm({ room: info.name, priv: !!info.isPrivate }, lookup);
    },
});
const memberSelection = createChatMemberSelection({
    getRoot: () => root, getMemberNumber: () => selectedMember, setMemberNumber: value => { selectedMember = value; },
    resetSelection: resetMessageSelectionState, clearReply: replyController.clear, closeContactCard: contactCard.close,
    setStackedDetail: value => { stackedDetail = value; }, chatStore: ChatStore,
    setMessageIndex, loadConversation,
    refreshList: () => chatList.refreshVisible(),
    refreshBadges: () => chatBalloons.refreshBadges(), getLayout: () => cfg.chatLayout,
    refreshConversation: refreshConversationMain,
    memberMenu,
});
const listNavigation = createChatListNavigation({
    refreshMessageIndex: () => indexRefresh.refresh(),
    getActiveView: () => activeView,
    config: cfg, saveConfig: saveCfg, promptGroupName: chatDialogs.promptGroupName,
    refreshList: options => chatList.refresh(options), refreshVisible: () => chatList.refreshVisible(),
    bindMemberRows: memberSelection.bind,
});
const listPresenter = createChatListPresenter({
    getMessages: () => messages, getFriendRows: buildFriendList, getPlayerMemberNumber: () => Player?.MemberNumber,
    getSelectedMember: () => selectedMember, getJustOpenedMember: memberSelection.getJustOpenedMember,
    getRoomCharacters: () => ChatRoomCharacter, getConfig: () => cfg,
    getState: () => ({ activeView, ...listNavigation.getState() }),
    avatarHtml, displayName: getDisplayName, biography, cleanMessage, isOnline, isFavorite: isFav,
    getRelations: getAllRels, text: T, htmlText: TH,
});
const sidebarView = createChatSidebarView({
    getActiveView: () => activeView, getPlayer: () => Player, getConfig: () => cfg,
    text: T, htmlText: TH, avatarHtml, forwardTargets, listPresenter,
});
const chatList = createChatListController({
    getRoot: () => root, renderListHtml: sidebarView.html, renderVisibleScrollHtml: listPresenter.visibleScrollHtml,
    isForwardTargetsActive: forwardTargets.isActive, bindForwardTargets: forwardTargets.bind,
    bindListEvents: listNavigation.bind, bindMemberRows: memberSelection.bind, hydrateAvatars: hydrateChatAvatars, installDragScroll,
});
const handleIncomingBeep = transportHandler.incomingBeep;
const handleIncomingBeepDisplay = transportHandler.incomingBeepDisplay;
const handleIncomingPrivateChat = transportHandler.receivePrivate;
const handleIncomingWhisper = transportHandler.incomingWhisper;
const handleIncomingWhisperDisplay = transportHandler.incomingWhisperDisplay;
const handleIncomingChatTag = transportHandler.receiveReplyTag;
const handleIncomingChatMessageId = transportHandler.receiveMessageId;
const handleIncomingFriendRequestNotice = transportHandler.incomingFriendRequest;
const handleOutgoingServerSend = transportHandler.outgoing;
const waterShapeHtml = () => `<span class="fcm-water-shape" aria-hidden="true">${WATER_ICON}</span>`;
const chatBalloons = createChatBalloonController({
    avatarHtml: (...args) => avatarHtml(...args),
    hydrateAvatars: hydrateChatAvatars,
    balloonPreviewText,
    chatColors: () => chatColors(),
    getDisplayName,
    getRoot: () => root,
    isMaximized: () => maximized,
    toggleChat: memberNumber => { listNavigation.getState().notificationTab = 'recent'; toggleChat(memberNumber); },
    unreadBadge: memberNumber => unreadBadge(memberNumber),
    unreadCount: memberNumber => listPresenter.unreadCount(memberNumber),
    waterShapeHtml,
});
const panelControls = createChatPanelControls({
    getRoot: () => root, config: cfg, saveConfig: saveCfg, panelSession: chatPanelSession,
    getMaximized: () => maximized, setMaximized: value => { maximized = value; },
    setStackedDetail: value => { stackedDetail = value; },
    getSelectedMember: () => selectedMember, closeChat, minimizeChat,
    syncBalloonVisibility: chatBalloons.syncVisibility, text: T, htmlText: TH,
});
const conversationEvents = createChatConversationEvents({
    getRoot: () => root, getMemberNumber: () => selectedMember, config: cfg, saveConfig: saveCfg,
    closeStackedDetail: panelControls.closeStackedDetail, composer, historyViewport, forwardTargets,
    selectedActions, messageSelection, bindMessageActions: messageActions.bind, replyController, profileSuggestion,
    conversationActions, roomActions, drafts, showRoomJoin: showRoomJoinConfirm, getCachedRoomInfo, contactCard,
    promptGroupName: chatDialogs.promptGroupName, createGroup: listNavigation.createGroup, rerender: renderChat,
});
const shellEvents = createChatShellEvents({
    refreshMessageIndex: () => indexRefresh.refresh(),
    getRoot: () => root, panelControls, setActiveView: value => { activeView = value; },
    resetSelection: resetMessageSelectionState, setStackedDetail: value => { stackedDetail = value; }, rerender: renderChat,
    bindListNavigation: listNavigation.bind, bindConversation: conversationEvents.bind, bindForwardTargets: forwardTargets.bind,
    setStatus, bindSettings: () => bindChatSettingsEvents({ root, renderChat, refreshChatSettings, chatColors }),
    bindProfile: () => bindChatProfileEvents({ root, getPlayer: () => Player, renderChat, saveProfile: ownProfile.save, setStatus }),
});
const chatRenderer = createChatRenderer({
    getRoot: () => root, getActiveView: () => activeView, getMaximized: () => maximized,
    getStackedDetail: () => stackedDetail, getConfig: () => cfg, getPlayer: () => Player,
    colors: chatColors, fontFamily: chatFontFamily, panelSession: chatPanelSession,
    profileSuggestion, historyViewport, forwardTargets, avatarHtml, unreadBadgeHtml: unreadBadge,
    listHtml: sidebarView.html, conversationHtml: conversationPresenter.html, shellHtml: chatShellHtml,
    bindShellEvents: shellEvents.bind, bindConversationEvents: conversationEvents.bind, installDragScroll, isMobile,
    conversationPresence, hydrateAvatars: hydrateChatAvatars, messageImages, conversation,
    syncBalloonVisibility: chatBalloons.syncVisibility, text: TH,
});
const chatLifecycle = createChatLifecycle({
    config: cfg, getRoot: () => root, setRoot: value => { root = value; },
    getSelectedMember: () => selectedMember, setSelectedMember: value => { selectedMember = value; },
    getPlayerMemberNumber: () => Player?.MemberNumber, setActiveView: value => { activeView = value; },
    setStackedDetail: value => { stackedDetail = value; }, resetSelection: resetMessageSelectionState,
    clearReply: replyController.clear, closeContactCard: contactCard.close,
    cleanupMessageActions: messageActions.destroy,
    requestOnlineFriends, chatStore: ChatStore, setMessageIndex, loadConversation,
    refreshBadges: chatBalloons.refreshBadges, render: chatRenderer.render,
    syncBalloonVisibility: chatBalloons.syncVisibility, ensureBalloons: chatBalloons.ensure,
    resetBalloonInteraction, paintBalloon: chatBalloons.paint,
});
const indexRefresh = createChatIndexRefresh({
    store: ChatStore, getOwner: () => globalThis.Player?.MemberNumber, setIndex: setMessageIndex,
    refreshList: () => { if (root?.isConnected && root.style.display !== 'none') chatList.refreshVisible(); },
    refreshBadges: chatBalloons.refreshBadges,
});
const chatRuntime = createChatRuntime({
    refreshMedia: () => { conversationEvents.bindMedia(); processChatMedia(root); },
    refreshMessageIndex: indexRefresh.refresh,
    config: cfg, chatStore: ChatStore, setMessageIndex, getMessageIndex: () => messages,
    cleanMessage, profileDb: PDB, initAudio: initChatAudio, injectStyles: injectChatStyles,
    balloons: chatBalloons, getRoot: () => root, render: chatRenderer.render,
    refreshSettings: () => refreshChatSettings(), text: T, contactCard, presence,
    refreshList: chatList.refreshVisible, refreshConversationPresence: conversationPresence.refresh,
    offlineDelivery, closeChat: chatLifecycle.close,
});

function chatColors() {
    if (cfg.chatThemeMode === 'custom') return [cfg.chatPanelColor, cfg.chatFontColor, cfg.chatAccentColor];
    return cfg.chatThemeMode === 'preset' ? themeColors(cfg.chatThemePreset) : [cfg.panelColor, cfg.fontColor, cfg.accentColor];
}

async function initChat() {
    return chatRuntime.init();
}

function recordMessage(data, options) {
    return messageRecorder.record(data, options);
}

function unreadBadge(memberNumber = null) {
    const count = listPresenter.unreadCount(memberNumber);
    return `<b class="fcm-chat-unread ${count ? '' : 'hidden'}">${Math.min(count, 99)}</b>`;
}

async function openChat(memberNumber = null) {
    return chatLifecycle.open(memberNumber);
}

function toggleChat(memberNumber = null) {
    chatLifecycle.toggle(memberNumber);
}

function minimizeChat() {
    chatLifecycle.minimize();
}

function closeChat() {
    chatLifecycle.close();
}

async function loadConversation(memberNumber) {
    await conversation.load(ChatStore, memberNumber, target => Number(selectedMember) === target);
}

function renderChat() {
    chatRenderer.render();
}

function refreshConversationMain({ scrollToLatest = true } = {}) {
    chatRenderer.refreshConversation({ scrollToLatest });
}

async function handleOnlineFriendsUpdate(result) {
    return chatRuntime.updateOnlineFriends(result);
}

function setStatus(status, rerender = true) {
    chatRuntime.setStatus(status, rerender);
}

function refreshChatSettings() {
    const enabled = cfg.mergeWhispers !== false;
    if (enabled !== appliedMergeWhispers) {
        appliedMergeWhispers = enabled;
        messages = messages.filter(ChatStore.isMessageVisible);
        conversation.reset();
        resetMessageSelectionState();
        replyController.clear({ focus: false });
        if (!enabled) document.querySelectorAll('.fcm-chat-user-balloon[data-channel="whisper"]').forEach(balloon => balloon.remove());
        chatBalloons.refreshBadges();
        void (async () => {
            setMessageIndex(await ChatStore.recentIndex());
            if (selectedMember) await loadConversation(selectedMember);
            chatBalloons.refreshBadges();
            chatRuntime.applySettings();
        })();
    }
    chatRuntime.applySettings();
}

export { initChat, openChat, closeChat, refreshChatSettings, handleIncomingBeep, handleIncomingBeepDisplay, handleIncomingPrivateChat, handleIncomingChatMessageId, handleIncomingChatTag, handleIncomingFriendRequestNotice, handleIncomingWhisper, handleIncomingWhisperDisplay, handleOutgoingServerSend, handleOnlineFriendsUpdate };
