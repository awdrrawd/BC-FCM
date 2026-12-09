import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_SCOPES, warnLimited, warningScopeCount } from '../src/core/logger.js';
import { restoreWorkerError } from '../src/core/worker-error.js';

test('scope tracking stays bounded when scopes embed member numbers', t => {
    t.mock.method(console, 'warn', () => {});
    for (let id = 0; id < MAX_SCOPES * 3; id++) warnLimited(`avatar update failed (${id})`, new Error('x'));
    assert.equal(warningScopeCount(), MAX_SCOPES);
});

test('repeated warnings of one scope are still rate limited', t => {
    const warn = t.mock.method(console, 'warn', () => {});
    for (let i = 0; i < 5; i++) warnLimited('same scope', new Error('x'));
    assert.equal(warn.mock.callCount(), 1);
});

test('the cause chain is printed so wrapped errors keep their origin', t => {
    const warn = t.mock.method(console, 'warn', () => {});
    const root = new Error('disk full');
    warnLimited('cause chain', new Error('wrapper', { cause: root }));
    assert.match(warn.mock.calls[0].arguments[1], /wrapper[\s\S]*Caused by: [\s\S]*disk full/);
});

test('worker errors are rebuilt with the original name and stack as cause', () => {
    const error = restoreWorkerError({ message: 'bad', name: 'DataError', stack: 'DataError: bad\n    at worker:1:1' });
    assert.equal(error.message, 'bad');
    assert.equal(error.cause.name, 'DataError');
    assert.equal(error.cause.stack, 'DataError: bad\n    at worker:1:1');
    assert.equal(restoreWorkerError({}, 'fallback').message, 'fallback');
});
