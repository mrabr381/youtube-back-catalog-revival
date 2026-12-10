// Deterministic generator for the bundled 100-video sample library.
// Fictional history channel "Old Stones History". Run: node samples/generate-sample.js
// Writes samples/sample-library.csv and samples-data.js (window.SAMPLE_CSV for the demo).
// Seeded LCG — same output every run. A few hero rows are planted so the
// revival queue has a clear, explainable top: high impressions + low CTR +
// healthy retention.
'use strict';
const fs = require('fs');
const path = require('path');

let seed = 20261210;
function rand() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
function pick(arr) { return arr[Math.floor(rand() * arr.length)]; }
function between(a, b) { return a + rand() * (b - a); }
function intBetween(a, b) { return Math.round(between(a, b)); }

const PLACES = ['Ashcombe', 'Millbrook', 'Kingsmere', 'Holloway', 'Thornwick', 'Blackmoor',
  'Stonebridge', 'Ravenscar', 'Eldermere', 'Winchester', 'Corfe', 'Dunmore', 'Alnwick',
  'Hexham', 'Ludlow', 'Salisbury', 'Chester', 'Durham', 'Whitby', 'Berwick', 'Stirling',
  'Caernarfon', 'Conwy', 'Harlech', 'Bamburgh', 'Richmond', 'Knaresborough', 'Fountains',
  'Rievaulx', 'Jervaulx', 'Byland', 'Kirkstall', 'Bolton', 'Skipton', 'Middleham'];
const TOPICS = ['the Lost Village of', 'the Sealed Tomb at', 'the Vanished Abbey of',
  'the Haunted Manor at', 'the Buried Treasure of', 'the Forgotten Castle at',
  'the Cursed Well of', 'the Empty Church at', 'the Ruined Tower of',
  'the Royal Prison at', 'the Ancient Road to', 'the Hidden Crypt of',
  'the Stolen Crown of', 'the Locked Gate at', 'the Ghost of'];
const SUFFIX = ['', '', '', ': What the Records Show', ' Explained', ', Part One',
  ' — The Full Story', ': A Walking Tour', ' Revisited'];

function dateStr(year, month, day) {
  return year + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
}
function randomDate() {
  // Spread 2022-01 .. 2026-11; newest video lands in Nov 2026 (recency reference).
  const months = intBetween(0, 58);
  const y = 2022 + Math.floor(months / 12);
  const m = 1 + (months % 12);
  return dateStr(y, m, intBetween(1, 28));
}

const rows = [];
function add(title, publishDate, impressions, ctr, avgViewPct, hasChapters, descLen) {
  const views = Math.max(1, Math.round(impressions * ctr / 100 * between(1.02, 1.35)));
  rows.push({ title, publishDate, impressions, ctr: Math.round(ctr * 10) / 10, views, avgViewPct: Math.round(avgViewPct * 10) / 10, hasChapters, descLen });
}

// Planted heroes: clear revival candidates (packaging leak) and clear leave-alones.
add('The Lost Village of Ashcombe', '2026-08-14', 184200, 2.1, 58.4, 'n', 96);       // #1 candidate
add('Kings, Castles and a Vanished Crown', '2026-05-02', 142750, 2.6, 55.1, 'n', 140); // quoted-comma title
add('The Sealed Tomb at Blackmoor', '2025-11-19', 118400, 2.9, 52.7, 'y', 640);
add('The Haunted Manor at Ravenscar', '2026-09-27', 96500, 3.2, 61.3, 'n', 88);
add('The Buried Treasure of Thornwick', '2025-06-08', 87300, 3.0, 49.6, 'y', 210);
add('Inside Bamburgh Castle: The Full Story', '2026-10-11', 156000, 6.8, 57.9, 'y', 820); // healthy
add('Why Roman Roads Still Shape Britain', '2026-03-15', 203500, 7.4, 54.2, 'y', 910);    // healthy
add('A Quiet Walk Around Eldermere', '2023-02-10', 640, 1.8, 44.0, 'n', 60);              // hopeless: impressions
add('The Empty Church at Holloway', '2024-04-22', 48200, 5.9, 18.5, 'y', 720);            // hopeless: retention
add('Stonebridge Market in 1900', '2022-03-05', 51200, 2.4, 51.0, 'n', 120);              // old: recency-deprioritized

// Fill to 100 with a realistic spread: most CTRs cluster near the channel
// median (~5%), a tail of low-CTR videos, a few weak-retention ones.
const usedTitles = new Set(rows.map(r => r.title));
while (rows.length < 100) {
  const title = 'The ' + pick(TOPICS).replace(/^the /, '') + ' ' + pick(PLACES) + pick(SUFFIX);
  if (usedTitles.has(title)) continue;
  usedTitles.add(title);
  const roll = rand();
  let ctr, avg;
  if (roll < 0.55) { ctr = between(4.6, 6.9); avg = between(42, 63); }       // typical
  else if (roll < 0.8) { ctr = between(2.8, 4.4); avg = between(38, 60); }    // packaging leak
  else if (roll < 0.9) { ctr = between(5.2, 8.1); avg = between(16, 30); }    // retention problem
  else { ctr = between(1.6, 3.4); avg = between(30, 52); }                    // weak all round
  const impressions = Math.round(Math.exp(between(Math.log(400), Math.log(95000))));
  add(title, randomDate(), impressions, ctr, avg, rand() < 0.55 ? 'y' : 'n', intBetween(40, 980));
}

function esc(v) {
  const s = String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
const header = 'title,publish_date,impressions,ctr,views,avg_view_pct,has_chapters,description_length';
const csv = [header].concat(rows.map(r =>
  [esc(r.title), r.publishDate, r.impressions, r.ctr, r.views, r.avgViewPct, r.hasChapters, r.descLen].join(',')
)).join('\n') + '\n';

const here = __dirname;
fs.writeFileSync(path.join(here, 'sample-library.csv'), csv);
fs.writeFileSync(path.join(here, '..', 'samples-data.js'),
  '// Bundled sample library for the browser demo (fictional "Old Stones History", 100 videos).\n' +
  '// Generated deterministically by samples/generate-sample.js — do not edit by hand.\n' +
  'window.SAMPLE_CSV = ' + JSON.stringify(csv) + ';\n');
console.log('Wrote', rows.length, 'videos');
