// Tes regresi tindak lanjut audit R2 (4 Des 2026).
// Repo ini TIDAK punya harness DOM (tanpa jsdom/happy-dom), jadi klaim DOM
// diuji sebagai string atas sumber dist/ — cukup untuk menangkap regresi
// label, jumlah langkah, dan aturan CSS. Tes render DOM tetap utang (F-03).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pageTitle} from '../dist/ux-helpers.js';

const ui = readFileSync(new URL('../dist/ui.js', import.meta.url), 'utf8');
const helpers = readFileSync(new URL('../dist/ux-helpers.js', import.meta.url), 'utf8');
const studio = readFileSync(new URL('../dist/studio.css', import.meta.url), 'utf8');
const style = readFileSync(new URL('../dist/style.css', import.meta.url), 'utf8');
const media = readFileSync(new URL('../dist/media.js', import.meta.url), 'utf8');

test('F-01: tombol Cari 44px di <=760px, tanpa sisa aturan 39px', () => {
  assert.doesNotMatch(studio, /min-height:\s*39px/);
  const mobile = studio.slice(studio.indexOf('@media (max-width:760px)'));
  assert.match(mobile, /\.studio-search\s*\{\s*min-height:\s*44px/);
});

test('F-01: tombol "+" drawer (rail .group-section .toolbtn) 44px di <=760px', () => {
  const mobile = studio.slice(studio.indexOf('@media (max-width:760px)'));
  assert.match(mobile, /\.rail \.group-section \.toolbtn\s*\{\s*min-height:\s*44px;\s*width:\s*44px/);
  assert.doesNotMatch(mobile, /!important/);
});

test('F-02: satu label "Tim" di rail, bottom-nav, judul, dan kartu Ringkasan', () => {
  assert.doesNotMatch(ui, /Pegawai AI/);
  assert.doesNotMatch(helpers, /Pegawai AI/);
  assert.equal(pageTitle('team'), 'Tim · Ruang Muse');
  assert.match(ui, /\['Tim','team','team'\]/); // rail + bottom-nav
  assert.match(ui, /\['Tim',members\(\)\.length,'team','team'\]/); // kartu Ringkasan
});

test('F-04: banner token menggabungkan kedaluwarsa + segera kedaluwarsa', () => {
  assert.match(ui, /tokenParts\.push\('Token '\+warn\.expired/);
  assert.match(ui, /tokenParts\.push\('Token '\+warn\.expiring/);
  assert.match(ui, /esc\(tokenParts\.join\(' '\)\)/);
});

test('F-05: panduan Drive benar-benar 5 langkah bernomor', () => {
  const steps = ui.slice(ui.indexOf('drive-steps'), ui.indexOf('</ol>', ui.indexOf('drive-steps')));
  assert.equal((steps.match(/<li>/g) || []).length, 5);
  assert.match(ui, /Ikuti 5 langkah di bawah ini/);
});

test('F-06: lantai font — waktu pesan .8rem, badge lonceng .75rem/700', () => {
  assert.match(studio, /\.post-content time\s*\{[^}]*font-size:\s*\.8rem/);
  assert.match(style, /\.bell-badge\s*\{[^}]*font-size:\s*\.75rem;\s*font-weight:\s*700/);
});

test('F-07: XHR unggah menolak respons akhir dari origin lain', () => {
  assert.match(media, /xhr\.responseURL/);
  assert.match(media, /final\.origin!==target\.origin/);
  assert.match(media, /redirect:'error'/); // jalur fallback putFetch tetap menolak redirect
});
