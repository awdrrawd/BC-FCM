import { CHAT_RECENT_CONTACTS, CHAT_HISTORY_MESSAGES, CHAT_HISTORY_AGE } from './chat-retention.js';
import { warnLimited } from '../../../core/logger.js';
import { openVersionless } from '../../../data/idb-open.js';

const DB_NAME = 'fcm-chat';
// Do not pass a version here. This database may be opened by other plugins;
// schema upgrades require explicit coordination with their maintainers first.
const accountNumber = () => Number(globalThis.Player?.MemberNumber) || 0;
const OFFLINE_TTL = 48 * 60 * 60 * 1000;

const OfflineQueue = {
    key() { const owner = accountNumber(); return owner ? `FCM_chat_outbox_${owner}` : ''; },
    all() {
        try {
            const key = this.key();
            if (!key) return [];
            const now = Date.now();
            const rows = JSON.parse(localStorage.getItem(key) || '[]').filter(row => row && Number(row.memberNumber) && typeof row.content === 'string' && now - Number(row.queuedAt) < OFFLINE_TTL);
            localStorage.setItem(key, JSON.stringify(rows));
            return rows;
        } catch (error) { warnLimited('offline queue read failed', error); return []; }
    },
    add(memberNumber, content) {
        const key = this.key();
        if (!key) return null;
        const rows = this.all();
        const row = { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`, memberNumber: Number(memberNumber), content: String(content), queuedAt: Date.now() };
        rows.push(row);
        try { localStorage.setItem(key, JSON.stringify(rows)); }
        catch (error) { warnLimited('offline queue write failed', error); return null; }
        return row;
    },
    remove(ids) {
        const remove = new Set(ids);
        const rows = this.all().filter(row => !remove.has(row.id));
        try { localStorage.setItem(this.key(), JSON.stringify(rows)); } catch (error) { warnLimited('offline queue write failed', error); }
    },
    removeMember(memberNumber) {
        const rows = this.all().filter(row => Number(row.memberNumber) !== Number(memberNumber));
        try { localStorage.setItem(this.key(), JSON.stringify(rows)); } catch (error) { warnLimited('offline queue write failed', error); }
    },
};

const ChatStore = {
    isMessageVisible: () => true,
    db: null,
    opening: null,
    async init() {
        if (this.db) return true;
        if (this.opening) return this.opening;
        this.opening = openVersionless(DB_NAME, {
            upgrade: db => {
                if (db.objectStoreNames.contains('messages')) return;
                const store = db.createObjectStore('messages', { keyPath: 'id' });
                store.createIndex('memberNumber', 'memberNumber');
                store.createIndex('timestamp', 'timestamp');
            },
            onLost: db => { if (this.db === db) this.db = null; },   // reopened lazily by the next read/write
        }).then(db => {
            this.db = db;
            return !!db;
        });
        try { return await this.opening; } finally { this.opening = null; }
    },
    visibleSorted(rows, ownerMemberNumber) {
        return (rows || []).filter(message => this.isMessageVisible(message) && Number(message.ownerMemberNumber) === ownerMemberNumber)
            .sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
    },
    async put(message) {
        const ownerMemberNumber = accountNumber();
        if (!ownerMemberNumber) return false;
        if (!this.db) await this.init();
        if (!this.db) return false;
        return new Promise(resolve => {
            try {
                const req = this.db.transaction('messages', 'readwrite').objectStore('messages').put({ ...message, ownerMemberNumber });
                req.onsuccess = () => resolve(true); req.onerror = () => { warnLimited('chat message write failed', req.error); resolve(false); };
            } catch (error) { warnLimited('chat message write failed', error); resolve(false); }
        });
    },
    async all() {
        const ownerMemberNumber = accountNumber();
        if (!ownerMemberNumber) return [];
        if (!this.db) await this.init();
        if (!this.db) return [];
        return new Promise(resolve => {
            try {
                const req = this.db.transaction('messages', 'readonly').objectStore('messages').getAll();
                req.onsuccess = () => resolve(this.visibleSorted(req.result, ownerMemberNumber));
                req.onerror = () => { warnLimited('chat history read failed', req.error); resolve([]); };
            } catch (error) { warnLimited('chat history read failed', error); resolve([]); }
        });
    },
    // Returns a lightweight recent-message index for the UI. This never deletes
    // history; deletion remains an explicit user action. Null means the read
    // failed: callers must preserve their existing index rather than clear it.
    async recentIndex({ maxCount = CHAT_HISTORY_MESSAGES, retry = true, now = Date.now() } = {}) {
        const ownerMemberNumber = accountNumber();
        if (!ownerMemberNumber || !this.db) await this.init();
        if (!ownerMemberNumber || !this.db) return null;
        if (maxCount <= 0) return [];
        const rows = [];
        const contacts = new Set();
        let historyCount = 0;
        const cutoff = now - CHAT_HISTORY_AGE;
        const db = this.db;
        const result = await new Promise(resolve => {
            try {
                const tx = db.transaction('messages', 'readonly');
                tx.onabort = () => { warnLimited('recent chat history transaction aborted', tx.error); resolve(null); };
                const index = tx.objectStore('messages').index('timestamp');
                const req = index.openCursor(null, 'prev');
                req.onsuccess = () => {
                    const cursor = req.result;
                    if (!cursor || Number(cursor.value.timestamp) < cutoff || (historyCount >= maxCount && contacts.size >= CHAT_RECENT_CONTACTS)) { resolve(rows.reverse()); return; }
                    const message = cursor.value;
                    const member = Number(message.memberNumber);
                    if (this.isMessageVisible(message) && Number(message.ownerMemberNumber) === ownerMemberNumber && member && member !== ownerMemberNumber) {
                        // A busy conversation must not crowd other recent contacts out.
                        const newContact = !contacts.has(member) && contacts.size < CHAT_RECENT_CONTACTS;
                        if (newContact) contacts.add(member);
                        if (historyCount < maxCount || newContact) rows.push(message);
                        historyCount++;
                    }
                    cursor.continue();
                };
                req.onerror = () => { warnLimited('recent chat history read failed', req.error); resolve(null); };
            } catch (error) { warnLimited('recent chat history read failed', error); resolve(null); }
        });
        if (accountNumber() !== ownerMemberNumber) return null;
        if (result !== null || !retry) return result;
        if (this.db === db) { db.close(); this.db = null; }
        if (!await this.init()) return null;
        return this.recentIndex({ maxCount, retry: false, now });
    },
    async page(memberNumber, { before = Infinity, limit = 50 } = {}) {
        const ownerMemberNumber = accountNumber();
        if (!ownerMemberNumber || !this.db) await this.init();
        if (!ownerMemberNumber || !this.db) return { messages: [], hasMore: false };
        const target = Number(memberNumber);
        return new Promise(resolve => {
            try {
                const index = this.db.transaction('messages', 'readonly').objectStore('messages').index('memberNumber');
                const req = index.getAll(target);
                req.onsuccess = () => {
                    const eligible = (req.result || [])
                        .filter(message => this.isMessageVisible(message) && Number(message.ownerMemberNumber) === ownerMemberNumber && (!Number.isFinite(before) || Number(message.timestamp) < before))
                        .sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
                    const start = Math.max(0, eligible.length - limit);
                    resolve({ messages: eligible.slice(start), hasMore: start > 0 });
                };
                req.onerror = () => { warnLimited('chat page read failed', req.error); resolve({ messages: [], hasMore: false }); };
            } catch (error) { warnLimited('chat page read failed', error); resolve({ messages: [], hasMore: false }); }
        });
    },
    async memberAll(memberNumber) {
        const ownerMemberNumber = accountNumber();
        if (!ownerMemberNumber || !this.db) await this.init();
        if (!ownerMemberNumber || !this.db) return [];
        const target = Number(memberNumber);
        return new Promise(resolve => {
            try {
                const index = this.db.transaction('messages', 'readonly').objectStore('messages').index('memberNumber');
                const req = index.getAll(target);
                req.onsuccess = () => resolve(this.visibleSorted(req.result, ownerMemberNumber));
                req.onerror = () => { warnLimited('member chat history read failed', req.error); resolve([]); };
            } catch (error) { warnLimited('member chat history read failed', error); resolve([]); }
        });
    },
    async markRead(memberNumber) {
        const ownerMemberNumber = accountNumber();
        if (!ownerMemberNumber || !this.db) await this.init();
        if (!ownerMemberNumber || !this.db) return false;
        const target = Number(memberNumber);
        return new Promise(resolve => {
            try {
                const tx = this.db.transaction('messages', 'readwrite');
                const index = tx.objectStore('messages').index('memberNumber');
                const req = index.openCursor(IDBKeyRange.only(target));
                req.onsuccess = () => {
                    const cursor = req.result;
                    if (!cursor) return;
                    const message = cursor.value;
                    if (this.isMessageVisible(message) && Number(message.ownerMemberNumber) === ownerMemberNumber && !message.read) cursor.update({ ...message, read: true });
                    cursor.continue();
                };
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => { warnLimited('chat read state update failed', tx.error); resolve(false); };
            } catch (error) { warnLimited('chat read state update failed', error); resolve(false); }
        });
    },
    // Removes the given message ids for the current account only (this device's local history).
    async deleteMessages(ids) {
        const targets = [...new Set((ids || []).map(String))];
        if (!targets.length) return true;
        if (!this.db) await this.init();
        if (!this.db) return false;
        const ownerMemberNumber = accountNumber();
        if (!ownerMemberNumber) return false;
        return new Promise(resolve => {
            try {
                const tx = this.db.transaction('messages', 'readwrite');
                const store = tx.objectStore('messages');
                for (const id of targets) {
                    const req = store.get(id);
                    req.onsuccess = () => { if (req.result && Number(req.result.ownerMemberNumber) === ownerMemberNumber) store.delete(id); };
                }
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => { warnLimited('chat message deletion failed', tx.error); resolve(false); };
            } catch (error) { warnLimited('chat message deletion failed', error); resolve(false); }
        });
    },
    async deleteMember(memberNumber) {
        if (!this.db) await this.init();
        if (!this.db) return false;
        const ownerMemberNumber = accountNumber();
        if (!ownerMemberNumber) return false;
        const target = Number(memberNumber);
        return new Promise(resolve => {
            try {
                const tx = this.db.transaction('messages', 'readwrite');
                const store = tx.objectStore('messages');
                const req = store.index('memberNumber').openCursor(IDBKeyRange.only(target));
                req.onsuccess = () => {
                    const cursor = req.result;
                    if (!cursor) return;
                    if (Number(cursor.value.ownerMemberNumber) === ownerMemberNumber) cursor.delete();
                    cursor.continue();
                };
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => { warnLimited('member chat deletion failed', tx.error); resolve(false); };
            } catch (error) { warnLimited('member chat deletion failed', error); resolve(false); }
        });
    },
    async clear() {
        if (!this.db) await this.init();
        if (!this.db) return false;
        const records = await this.all();
        return new Promise(resolve => {
            try {
                const tx = this.db.transaction('messages', 'readwrite');
                const store = tx.objectStore('messages');
                records.forEach(message => store.delete(message.id));
                tx.oncomplete = () => resolve(true); tx.onerror = () => { warnLimited('chat history clear failed', tx.error); resolve(false); };
            } catch (error) { warnLimited('chat history clear failed', error); resolve(false); }
        });
    },
};

const AudioStore = {
    db: null,
    opening: null,
    async init() {
        if (this.db) return true;
        if (this.opening) return this.opening;
        this.opening = openVersionless('fcm-chat-audio', {
            upgrade: db => { if (!db.objectStoreNames.contains('sounds')) db.createObjectStore('sounds', { keyPath: 'id' }); },
            onLost: db => { if (this.db === db) this.db = null; },
        }).then(db => {
            this.db = db;
            return !!db;
        });
        try { return await this.opening; } finally { this.opening = null; }
    },
    async save(file) {
        if (!await this.init()) return false;
        return new Promise(resolve => { const req = this.db.transaction('sounds','readwrite').objectStore('sounds').put({ id:'custom', name:file.name, blob:file, savedAt:Date.now() }); req.onsuccess=()=>resolve(true); req.onerror=()=>resolve(false); });
    },
    async get() {
        if (!await this.init()) return null;
        return new Promise(resolve => { const req=this.db.transaction('sounds','readonly').objectStore('sounds').get('custom'); req.onsuccess=()=>resolve(req.result||null); req.onerror=()=>resolve(null); });
    },
};

export { ChatStore, AudioStore, OfflineQueue };
