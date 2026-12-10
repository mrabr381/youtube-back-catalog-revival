'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../revival.js');

const HEADER = R.CANONICAL_HEADER;
function csv(rows) { return [HEADER].concat(rows).join('\n'); }
function analyze(rows) { return R.analyzeLibrary(R.parseCsv(csv(rows)).videos); }

// Fixture channel: median CTR = 5.4 (CTRs 2.1, 2.0, 6.0, 5.4, 5.8 -> sorted 2.0, 2.1, 5.4, 5.8, 6.0).
const FIXTURE = [
  'Big Leak Video,2026-10-01,120000,2.1,2600,55,y,600',
  'Tiny Leak Video,2026-10-01,2000,2.0,45,55,n,80',
  'Healthy Video,2026-10-01,80000,6.0,4900,55,y,700',
  'Median Video,2026-10-01,80000,5.4,4400,50,y,700',
  'Above Median Video,2026-10-01,60000,5.8,3600,52,y,700'
];

test('median CTR maths: odd and even counts', () => {
  assert.equal(R.median([2.1, 2.0, 6.0, 5.4, 5.8]), 5.4);
  assert.equal(R.median([1, 2, 3, 4]), 2.5);
  assert.equal(R.median([7]), 7);
  assert.equal(R.median([]), null);
  assert.equal(R.median([null, 4, null, 6]), 5);
});

test('high impressions + low CTR + healthy retention ranks #1 with hand-checked score', () => {
  const a = analyze(FIXTURE);
  assert.equal(a.summary.medianCtr, 5.4);
  assert.equal(a.queue[0].title, 'Big Leak Video');
  // By hand: (120000/1000) x gap (5.4-2.1=3.3) x health min(1,55/50)=1 x recency 1 (age 0) = 396
  assert.equal(a.queue[0].score, 396);
  assert.equal(a.queue[0].ctrGap, 3.3);
  assert.equal(a.queue[0].retentionHealth, 1);
  assert.equal(a.queue[0].recencyFactor, 1);
  assert.match(a.queue[0].reason, /CTR 2\.1% vs channel median 5\.4%/);
  assert.match(a.queue[0].reason, /packaging is the leak/);
});

test('low impressions + low CTR ranks low (impressions dominate the score)', () => {
  const a = analyze(FIXTURE);
  const tiny = a.queue.find(v => v.title === 'Tiny Leak Video');
  // By hand: (2000/1000) x (5.4-2.0=3.4) x 1 x 1 = 6.8
  assert.equal(tiny.score, 6.8);
  assert.ok(tiny.rank > 1);
  assert.ok(a.queue[0].score > tiny.score * 50);
});

test('healthy video (CTR at/above median) goes to leave-alone, not the queue', () => {
  const a = analyze(FIXTURE);
  assert.ok(!a.queue.some(v => v.title === 'Healthy Video'));
  const h = a.leaveAlone.find(v => v.title === 'Healthy Video');
  assert.equal(h.leaveKind, 'healthy');
  assert.match(h.reason, /Leave alone — healthy/);
  // Exactly at the median is also healthy (gap would be 0).
  const m = a.leaveAlone.find(v => v.title === 'Median Video');
  assert.equal(m.leaveKind, 'healthy');
});

test('hopeless videos: too few impressions and weak retention are left alone with reasons', () => {
  const a = analyze([
    'Starved Video,2026-10-01,500,1.5,10,50,n,50',
    'Leaky Retention Video,2026-10-01,90000,6.5,6000,18,y,800',
    'Normal One,2026-10-01,50000,5.0,2600,52,y,800',
    'Normal Two,2026-10-01,50000,5.6,2900,52,y,800',
    'Normal Three,2026-10-01,50000,6.2,3200,52,y,800'
  ]);
  const starved = a.leaveAlone.find(v => v.title === 'Starved Video');
  assert.equal(starved.leaveKind, 'hopeless-impressions');
  assert.match(starved.reason, /no audience/);
  const leaky = a.leaveAlone.find(v => v.title === 'Leaky Retention Video');
  assert.equal(leaky.leaveKind, 'hopeless-retention');
  assert.match(leaky.reason, /viewers leave regardless/);
  assert.ok(!a.queue.some(v => v.title === 'Starved Video' || v.title === 'Leaky Retention Video'));
});

test('recency factor: very old video deprioritized vs identical recent video', () => {
  const ref = Date.parse('2026-10-01');
  assert.equal(R.recencyFactor('2026-09-01', ref), 1);
  assert.equal(R.recencyFactor('2026-04-04', ref), 1); // exactly 180 days
  assert.equal(R.recencyFactor('2020-01-01', ref), 0.3); // floor
  assert.equal(R.recencyFactor('', ref), 0.7);
  const a = analyze([
    'Recent Leak,2026-09-01,50000,2.0,1100,55,y,600',
    'Ancient Leak,2020-01-01,50000,2.0,1100,55,y,600',
    'Filler A,2026-10-01,40000,5.4,2200,50,y,600',
    'Filler B,2026-10-01,40000,6.0,2500,50,y,600',
    'Filler C,2026-10-01,40000,5.8,2400,50,y,600'
  ]);
  assert.equal(a.queue[0].title, 'Recent Leak');
  const ancient = a.queue.find(v => v.title === 'Ancient Leak');
  assert.equal(ancient.recencyFactor, 0.3);
  // By hand: recent 50 x 3.4 x 1 x 1 = 170; ancient 50 x 3.4 x 1 x 0.3 = 51
  assert.equal(a.queue[0].score, 170);
  assert.equal(ancient.score, 51);
});

test('retention health scales the score (weak retention halves the upside)', () => {
  assert.equal(R.retentionHealth(50), 1);
  assert.equal(R.retentionHealth(75), 1);
  assert.equal(R.retentionHealth(25), 0.5);
  assert.equal(R.retentionHealth(null), 0.5);
  const a = analyze([
    'Strong Retention Leak,2026-10-01,100000,2.0,2100,60,y,600',
    'Weak Retention Leak,2026-10-01,100000,2.0,2100,30,y,600',
    'Filler A,2026-10-01,40000,5.4,2200,50,y,600',
    'Filler B,2026-10-01,40000,6.0,2500,50,y,600',
    'Filler C,2026-10-01,40000,5.8,2400,50,y,600'
  ]);
  assert.equal(a.queue[0].title, 'Strong Retention Leak');
  assert.equal(a.queue[0].score, 340); // 100 x 3.4 x 1 x 1
  assert.equal(a.queue[1].score, 204); // 100 x 3.4 x 0.6 x 1
});

test('raising a video CTR to the median removes its gap and drops it from the top spot', () => {
  const before = analyze(FIXTURE);
  assert.equal(before.queue[0].title, 'Big Leak Video');
  const edited = FIXTURE.map(r => r.startsWith('Big Leak Video') ? r.replace(',2.1,', ',5.4,') : r);
  const after = analyze(edited);
  assert.ok(!after.queue.some(v => v.title === 'Big Leak Video'));
  assert.equal(after.leaveAlone.find(v => v.title === 'Big Leak Video').leaveKind, 'healthy');
});

test('brief completeness: 3 distinct titles, thumbnail text <= 4 words', () => {
  const a = analyze(FIXTURE);
  const b = a.queue[0].brief;
  assert.equal(b.titles.length, 3);
  assert.equal(new Set(b.titles.map(t => t.toLowerCase())).size, 3);
  b.titles.forEach(t => assert.notEqual(t.toLowerCase(), 'big leak video'));
  const words = b.thumbnail.text.split(/\s+/).filter(Boolean);
  assert.ok(words.length >= 1 && words.length <= 4, 'thumbnail words: ' + words.length);
  assert.match(b.thumbnail.brief, /4 or fewer/);
});

test('brief fixes reference the actual missing items on that video', () => {
  const missing = R.refreshBrief(
    { title: 'The Lost Village of Ashcombe', ctr: 2.1, hasChapters: false, descriptionLength: 96 }, 5.2);
  assert.match(missing.fixes[0], /Missing chapters/);
  assert.match(missing.fixes[1], /Thin description \(96 chars\)/);
  const fine = R.refreshBrief(
    { title: 'The Lost Village of Ashcombe', ctr: 2.1, hasChapters: true, descriptionLength: 820 }, 5.2);
  assert.match(fine.fixes[0], /Chapters present/);
  assert.match(fine.fixes[1], /Description length is fine \(820 chars\)/);
  const unknown = R.refreshBrief(
    { title: 'Some Video', ctr: 3.0, hasChapters: null, descriptionLength: null }, 5.0);
  assert.match(unknown.fixes[0], /Chapters unknown/);
  assert.match(unknown.fixes[1], /Description length unknown/);
});

test('title options are derived from the current title subject', () => {
  const b = R.refreshBrief(
    { title: 'The Lost Village of Ashcombe', ctr: 2.1, hasChapters: false, descriptionLength: 96 }, 5.2);
  b.titles.forEach(t => assert.match(t, /Ashcombe/));
  assert.equal(b.thumbnail.text, 'LOST VILLAGE ASHCOMBE');
});

test('retest plan: before metrics, ONE change, day-14 compare, keep/revert rule', () => {
  const a = analyze(FIXTURE);
  const p = a.queue[0].retest;
  assert.equal(p.before.ctr, 2.1);
  assert.equal(p.before.impressions, 120000);
  assert.match(p.text, /Day 0 — record the before metrics/);
  assert.match(p.text, /CTR 2\.1%/);
  assert.match(p.text, /change ONE element only/);
  assert.match(p.text, /Day 14 — compare/);
  assert.match(p.text, /Keep\/revert rule — KEEP/);
  assert.match(p.text, /REVERT/);
  assert.match(p.change, /title unchanged/);
});

test('parser: quoted commas, escaped quotes, % signs, CRLF, aliases', () => {
  const text = 'Video Title,Published,Impressions,Impressions click-through rate,Views,Average percentage viewed,Chapters,Description length\r\n' +
    '"Kings, Castles and a Vanished Crown",2026-05-02,"142,750",2.6%,3900,55.1,n,140\r\n' +
    '"He said ""never again"" at Dawn",2026-06-01,30000,4.4,1400,48,y,700\r\n';
  const { videos, warnings } = R.parseCsv(text);
  assert.equal(warnings.length, 0);
  assert.equal(videos.length, 2);
  assert.equal(videos[0].title, 'Kings, Castles and a Vanished Crown');
  assert.equal(videos[0].impressions, 142750);
  assert.equal(videos[0].ctr, 2.6);
  assert.equal(videos[0].hasChapters, false);
  assert.equal(videos[1].title, 'He said "never again" at Dawn');
  assert.equal(videos[1].hasChapters, true);
});

test('parser: missing required column and unusable rows fail clearly', () => {
  assert.throws(() => R.parseCsv('title,views\nX,10'), /Missing required column\(s\): impressions, ctr/);
  const { videos, warnings } = R.parseCsv(csv([
    'Good Video,2026-10-01,50000,3.0,1600,50,y,600',
    'Broken Video,2026-10-01,,3.0,1600,50,y,600'
  ]));
  assert.equal(videos.length, 1);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /Row 3 skipped/);
});

test('queue is capped at top 10 and sorted by score descending', () => {
  const rows = [];
  for (let i = 0; i < 20; i++) {
    rows.push('Leak ' + i + ',2026-10-01,' + (100000 - i * 1000) + ',2.0,2000,55,y,600');
  }
  for (let i = 0; i < 20; i++) {
    rows.push('Fine ' + i + ',2026-10-01,50000,6.0,3100,55,y,600');
  }
  const a = analyze(rows);
  assert.equal(a.queue.length, 10);
  for (let i = 1; i < a.queue.length; i++) assert.ok(a.queue[i - 1].score >= a.queue[i].score);
  assert.equal(a.alsoCandidates.length, 10);
});

test('bundled 100-video sample: parses clean, planted hero ranks #1', () => {
  const text = fs.readFileSync(path.join(__dirname, '..', 'samples', 'sample-library.csv'), 'utf8');
  const { videos, warnings } = R.parseCsv(text);
  assert.equal(videos.length, 100);
  assert.equal(warnings.length, 0);
  const a = R.analyzeLibrary(videos);
  assert.equal(a.queue.length, 10);
  assert.equal(a.queue[0].title, 'The Lost Village of Ashcombe');
  assert.equal(a.queue[1].title, 'Kings, Castles and a Vanished Crown');
  // Hand check #1: median CTR 5.2 -> gap 3.1; health min(1, 58.4/50)=1;
  // age 2026-08-14 -> 2026-11-24 = 102 days -> recency 1. 184.2 x 3.1 x 1 x 1 = 571.02
  assert.equal(a.summary.medianCtr, 5.2);
  assert.equal(a.queue[0].score, 571.02);
  assert.ok(a.leaveAlone.some(v => v.title === 'Why Roman Roads Still Shape Britain' && v.leaveKind === 'healthy'));
  assert.ok(a.leaveAlone.some(v => v.title === 'A Quiet Walk Around Eldermere' && v.leaveKind === 'hopeless-impressions'));
  assert.ok(a.leaveAlone.some(v => v.title === 'The Empty Church at Holloway' && v.leaveKind === 'hopeless-retention'));
});
