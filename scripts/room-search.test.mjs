import assert from 'node:assert/strict';
import test from 'node:test';
import { doRoomSearch, queryRoomInfo, fetchRoomFull } from '../src/panel/panel-rooms-data.js';

// 仿 BC R135 的 Result：ok／err 是方法，不是屬性。
class Result {
    constructor(value, error = null) { this.value = value; this.error = error; }
    ok() { return !this.error; }
    err() { return !!this.error; }
}

const room = name => ({ Name: name, MemberCount: 2, MemberLimit: 10 });

test('R135 的成功結果會回傳房間', async () => {
    globalThis.ServerRoomSearch = async query => new Result([room(query)]);
    assert.equal((await doRoomSearch('Alpha', '')).length, 1);
    assert.equal((await fetchRoomFull('Beta', ''))?.Name, 'Beta');
    let updated;
    await queryRoomInfo('Gamma', '', data => { updated = data; });
    assert.equal(updated?.MemberCount, 2);
});

test('查詢失敗回傳空結果', async () => {
    globalThis.ServerRoomSearch = async () => new Result(null, new Error('timeout'));
    assert.deepEqual(await doRoomSearch('Alpha', ''), []);
    assert.equal(await fetchRoomFull('Missing', ''), null);
});

test('一次只送一筆查詢，使用者操作排在背景查詢前面', async () => {
    const sent = [];
    let active = 0;
    let peak = 0;
    globalThis.ServerRoomSearch = async query => {
        sent.push(query);
        peak = Math.max(peak, ++active);
        await new Promise(resolve => setTimeout(resolve, 5));
        active--;
        return new Result([room(query)]);
    };
    await Promise.all([
        queryRoomInfo('bg1', ''),
        queryRoomInfo('bg2', ''),
        doRoomSearch('user', ''),
    ]);
    assert.equal(peak, 1);
    assert.deepEqual(sent, ['bg1', 'user', 'bg2']);
});
