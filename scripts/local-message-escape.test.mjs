import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// ChatRoomSendLocal renders its content as HTML, and T() does not escape its
// arguments, so translated text must go through TH() at that boundary.
test('local chat messages never pass T() arguments through unescaped', async () => {
    const source = await readFile(new URL('../src/chat/actions.js', import.meta.url), 'utf8');
    assert.doesNotMatch(source, /ChatRoomSendLocal\(\s*T\(\s*'[^']+'\s*,/);
    for (const key of ['friendReqSent', 'friendReqAdded', 'roomShareLocalDone']) {
        assert.ok(source.includes(`ChatRoomSendLocal(TH('${key}',`), key);
    }
});
