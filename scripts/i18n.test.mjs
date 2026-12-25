import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { Linter } from 'eslint';

const read = path => readFileSync(path, 'utf8');
const english = JSON.parse(read('Translation/EN.json'));
function files(dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(`${dir}/${e.name}`) : [`${dir}/${e.name}`]);
}

test('UI literals have no hard-coded Chinese and static translation keys exist', () => {
    const linter = new Linter();
    const rule = {
        create(context) {
            function check(node, value) {
                if (typeof value !== 'string') return;
                // Font measurement text is not displayed. CSS comments are documentation.
                if (context.filename.endsWith('/chat-font.js') && node.parent?.id?.name === 'sample') return;
                if (/\p{Script=Han}/u.test(value.replace(/\/\*[\s\S]*?\*\//g, ''))) {
                    context.report({ node, message: 'Move visible Chinese text into Translation/*.json.' });
                }
            }
            return {
                Literal: node => check(node, node.value),
                TemplateElement: node => check(node, node.value.cooked),
                CallExpression(node) {
                    if (!['T', 'TH', 'text'].includes(node.callee.name)) return;
                    const key = node.arguments[0];
                    if (key?.type === 'Literal' && typeof key.value === 'string' && !(key.value in english)) {
                        context.report({ node: key, message: `Missing translation key: ${key.value}` });
                    }
                },
            };
        },
    };
    const failures = [];
    for (const file of files('src').filter(f => f.endsWith('.js') && !f.startsWith('src/i18n/'))) {
        const messages = linter.verify(read(file), [{ plugins: { fcm: { rules: { translated: rule } } }, rules: { 'fcm/translated': 'error' } }], { filename: file });
        failures.push(...messages.map(m => `${file}:${m.line}: ${m.message}`));
    }
    assert.deepEqual(failures, []);
});
