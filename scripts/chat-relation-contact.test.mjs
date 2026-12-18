import assert from 'node:assert/strict';
import test from 'node:test';
import { registerHooks } from 'node:module';

const hooks = registerHooks({ load(url, context, next) {
    const source = url.endsWith('/i18n/i18n.js') ? 'export const T = key => key; export const TH = key => key;'
        : url.endsWith('/core/config.js') ? 'export const cfg = {}; export const saveCfg = () => {};'
        : url.endsWith('/services/chat-content.js') ? 'export const esc = value => String(value);'
        : null;
    return source ? { format: 'module', source, shortCircuit: true } : next(url, context);
} });
const data = await import('../src/data/data.js');
const { createChatContactService } = await import('../src/communication/chat/services/chat-contact-service.js');
const { createChatRoomStateService } = await import('../src/communication/chat/services/chat-room-state.js');
hooks.deregister();

const SELF = 1, OWNER = 10, LOVER = 11, SUB = 12, AFC_LOVER = 13, FRIEND = 20, ONE_WAY = 21, STRANGER = 30;

// 主人、戀人、奴隸「都不在」好友名單；FRIEND 是互相好友；ONE_WAY 在好友名單但對方沒回加（伺服器不會回報在線）。
function withWorld(run, { friendList = [FRIEND, ONE_WAY], online = [OWNER, LOVER, SUB, AFC_LOVER, FRIEND, STRANGER] } = {}) {
    const previous = { Player: globalThis.Player, ChatRoomCharacter: globalThis.ChatRoomCharacter, window: globalThis.window };
    globalThis.Player = {
        MemberNumber: SELF, FriendList: friendList, FriendNames: new Map(),
        Ownership: { MemberNumber: OWNER, Name: 'Owner' }, Lovership: [{ MemberNumber: LOVER, Name: 'Lover' }],
        SubmissivesList: new Set([SUB]), WhiteList: [], BlackList: [],
    };
    globalThis.ChatRoomCharacter = [];
    globalThis.window = { addEventListener() {}, Liko: { AFC: { getLovers: () => [{ memberNumber: AFC_LOVER, name: 'AFC' }] } } };
    data.setOnlineFriends(online.map(MemberNumber => ({ MemberNumber, MemberName: `P${MemberNumber}`, Type: 'Friend' })));
    try { return run(); } finally {
        data.setOnlineFriends([]);
        for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; }
    }
}

function contactService(isFriend) {
    return createChatContactService({
        config: {}, snapshot: { _cache: {} }, syncRoomAvatar: async () => {}, displayName: String, inRoom: () => false,
        isFriend, getPlayer: () => globalThis.Player, getRoomCharacters: () => [], getOnlineFriend: data.getOnlineFriend,
        getRemoteProfiles: () => new Map(),
    });
}

test('owner, lover, AFC lover and submissive are contacts even when not on the friend list', () => withWorld(() => {
    for (const member of [OWNER, LOVER, AFC_LOVER, SUB]) {
        assert.equal(data.isFriendOf(member), false, `${member} is not on the friend list`);
        assert.equal(data.isRelationContact(member), true, `${member} is a relation`);
        assert.equal(data.isBeepContact(member), true, `${member} can be contacted`);
        assert.equal(data.canBeep(member), true);
    }
}));

test('plain friends need the friend list, strangers and yourself are never contacts', () => withWorld(() => {
    assert.equal(data.isBeepContact(FRIEND), true);
    assert.equal(data.isRelationContact(FRIEND), false);
    assert.equal(data.isBeepContact(STRANGER), false);
    assert.equal(data.isBeepContact(SELF), false);
    assert.equal(data.isBeepContact(0), false);
}));

test('relation is decided before the friend list, so a relation on the list stays a relation', () => withWorld(() => {
    globalThis.Player.FriendList.push(LOVER, OWNER);
    assert.equal(data.isRelationContact(LOVER), true);
    assert.equal(data.isBeepContact(LOVER), true);
    assert.equal(data.isBeepContact(OWNER), true);
}));

test('chat capability: relation partners get beep while online, strangers and one-way friends stay unavailable', () => withWorld(() => {
    const service = contactService(data.isBeepContact);
    for (const member of [OWNER, LOVER, AFC_LOVER, SUB, FRIEND]) assert.equal(service.capability(member), 'beep', `${member} online`);
    assert.equal(service.capability(STRANGER), 'none', 'not a contact, even if the server listed them');
    assert.equal(service.capability(ONE_WAY), 'none', 'one-way friend is absent from OnlineFriends');
    assert.equal(service.isOnline(ONE_WAY), false);
}));

test('regression: friend-list-only check hides relation partners (the old behaviour)', () => withWorld(() => {
    const service = contactService(data.isFriendOf);
    assert.equal(service.capability(LOVER), 'none');
}));

test('room state: relation partners are not shown as "not a friend" and keep summon/chat available', () => withWorld(() => {
    const state = createChatRoomStateService({
        getRoomInfo: () => null, inRoom: () => false, isFriend: data.isBeepContact, isOnline: member => !!data.getOnlineFriend(member),
        getCurrentRoom: () => null, text: key => key,
    });
    for (const member of [OWNER, LOVER, SUB]) {
        const result = state.get(member);
        assert.equal(result.friend, true);
        assert.equal(result.unavailable, false);
        assert.notEqual(result.roomText, 'chatNotFriend');
    }
    assert.equal(state.get(STRANGER).unavailable, true);
    assert.equal(state.get(STRANGER).roomText, 'chatNotFriend');
}));

test('offline relation partners are queued, not rejected', () => withWorld(() => {
    const service = contactService(data.isBeepContact);
    assert.equal(service.capability(LOVER), 'beep');
    data.setOnlineFriends([]);
    assert.equal(service.capability(LOVER), 'none');
    assert.equal(data.isBeepContact(LOVER), true, 'sender queues messages for offline relation partners');
}));
