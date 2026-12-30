// Versjonen skal være lik overalt, og filene appen trenger må finnes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { VERSION } from '../js/version.js';

const rot = new URL('../', import.meta.url);
const les = (p) => readFileSync(new URL(p, rot), 'utf8');

test('samme versjon overalt', () => {
  assert.equal(JSON.parse(les('package.json')).version, VERSION);
  assert.equal(/## \[([\d.]+)\]/.exec(les('CHANGELOG.md'))[1], VERSION);
  assert.equal(/class="ai-vlog">\s*<b>v([\d.]+)</.exec(les('index.html'))[1], VERSION);
  assert.equal(/const V = '([\d.]+)'/.exec(les('sw.js'))[1], VERSION);
  assert.match(les('README.md'), new RegExp(`^# ToppSanker v${VERSION}`));
});
test('all egen kode lastes med ?v=versjon', () => {
  const lenker = [...les('index.html').matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g)].map((m) => m[1]);
  for (const f of readdirSync(new URL('js/', rot))) for (const m of les('js/' + f).matchAll(/from '(\.\/[^']+)'/g)) lenker.push(m[1]);
  assert.ok(lenker.length > 5);
  for (const l of lenker) assert.ok(l.endsWith('?v=' + VERSION), l);
});
test('alle filer i index.html, manifestet og fontene finnes', () => {
  const filer = [...les('index.html').matchAll(/(?:src|href)="((?:js|css|icons|vendor)\/[^"?]+)/g)].map((m) => m[1]);
  filer.push(...JSON.parse(les('manifest.webmanifest')).icons.map((i) => i.src), ...[...(les('css/app.css') + les('css/skins.css')).matchAll(/\.\.\/(fonts\/[^)]+)/g)].map((m) => m[1]));
  for (const f of filer) assert.ok(existsSync(new URL(f, rot)), f);
});
test('service workeren lagrer alle skriptene', () => {
  for (const f of readdirSync(new URL('js/', rot))) assert.ok(les('sw.js').includes(`'${f.replace('.js', '')}'`), f);
});
test('navn, versjon og (i)-knapp øverst til venstre', () => {
  assert.match(les('index.html'), /class="ai-row">[\s\S]*?Topp<em>Sanker<\/em><span class="ai-ver" id="versionTop">[\s\S]*?id="aiBtn"/);
});
test('kartadressen har Kartverkets WMTS-versjon, ikke appens', () => {
  assert.ok(les('js/app.js').includes('https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/webmercator/{z}/{y}/{x}.png'));
});
