import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, dirname, relative } from 'node:path';

const errors = [], read = file => readFileSync(file, 'utf8');
function files(dir) { return readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(`${dir}/${entry.name}`) : [`${dir}/${entry.name}`]); }
const sources = files('src').filter(file => file.endsWith('.js')).map(file => resolve(file));
const edges = new Map(sources.map(file => [file, [...read(file).matchAll(/(?:from\s*|import\s*(?:\(\s*)?)['"](\.[^'"]+)['"]/g)]
    .map(([, target]) => resolve(dirname(file), target.split('?')[0]))]));
const done = new Set(), active = new Set();
function visit(file, chain = []) {
    if (active.has(file)) { errors.push(`import cycle: ${[...chain, file].map(f => relative('.', f)).join(' -> ')}`); return; }
    if (done.has(file) || !edges.has(file)) return;
    active.add(file);
    for (const target of edges.get(file)) {
        if (!existsSync(target)) errors.push(`${relative('.', file)}: missing import ${target}`);
        visit(target, [...chain, file]);
    }
    active.delete(file); done.add(file);
}
sources.forEach(file => visit(file));

const english = JSON.parse(read('Translation/EN.json'));
for (const file of files('Translation').filter(file => file.endsWith('.json'))) {
    const data = JSON.parse(read(file));
    const missing = Object.keys(english).filter(key => !(key in data));
    // 順序不影響執行，只影響檔案之間的比對，因此只提醒不擋提交。
    const shared = Object.keys(data).filter(key => key in english).join();
    if (shared !== Object.keys(english).filter(key => key in data).join()) console.warn(`warning: ${file}: key order differs from EN.json`);
    for (const key of missing) errors.push(`${file}: missing translation ${key}`);
    for (const [key, value] of Object.entries(data)) {
        if (typeof value !== 'string' || !value.trim()) { errors.push(`${file}: empty/invalid translation ${key}`); continue; }
        if (!(key in english)) continue;
        const placeholders = text => [...new Set(text.match(/\{\d+\}/g) || [])].sort().join(',');
        if (placeholders(value) !== placeholders(english[key])) errors.push(`${file}: placeholder mismatch ${key}`);
    }
}
// Unused translation keys: a key must be referenced as a quoted string somewhere in src/ (the built-in
// fallback table does not count). Keys built from a prefix at runtime are listed in DYNAMIC_PREFIXES.
const DYNAMIC_PREFIXES = ['themePreset_', 'graphStyle_', 'roomTab_', 'roomOrder_', 'saveModeDesc_'];
const sourceText = files('src').filter(file => file.endsWith('.js') && !file.endsWith('i18n-fallback.js')).map(read).join('\n');
const unused = Object.keys(english).filter(key => !DYNAMIC_PREFIXES.some(prefix => key.startsWith(prefix))
    && !new RegExp(`['"\`]${key}['"\`]`).test(sourceText));
// 多留的翻譯鍵不影響執行，只提醒不擋提交。
for (const key of unused) console.warn(`warning: unused translation key ${key} (delete it from Translation/*.json and i18n-fallback.js)`);
if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
else console.log(`Project validation passed: ${sources.length} modules and translations checked.`);
