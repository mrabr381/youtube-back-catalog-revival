---
name: youtube-back-catalog-revival
description: Score a YouTube video library for revival ROI (impressions x CTR gap vs channel median x retention health x recency) and produce a ranked top-10 refresh queue, per-video refresh briefs (3 titles, thumbnail text, chapter/description fixes), a 14-day one-change retest plan, and a leave-alone list. Use when a creator with 50-500 videos asks which old videos to refresh, repackage, or update.
license: MIT
---

# YouTube Back Catalog Revival Kit

Turn a library CSV into a refresh queue: which old videos deserve an hour of
packaging work, what to change on each, and what to leave alone.

## Inputs

A CSV with one row per video (from YouTube Studio exports or assembled by hand):

```
title,publish_date,impressions,ctr,views,avg_view_pct,has_chapters,description_length
```

Required: `title`, `impressions`, `ctr` (%). `avg_view_pct` (average percentage
viewed) drives retention health; `publish_date` drives recency; `has_chapters`
(y/n) and `description_length` (characters) drive the fix list. Studio-style
header aliases ("Impressions click-through rate", "Average percentage viewed")
are accepted. Quoted titles with commas parse correctly.

## Scoring rule (deterministic — show your working)

```
score = (impressions / 1000) x ctrGap x retentionHealth x recencyFactor
ctrGap          = max(0, channel median CTR - video CTR)   [percentage points]
retentionHealth = min(1, avg_view_pct / 50)                [missing retention = 0.5]
recencyFactor   = 1.0 up to 180 days old, linear decay to 0.3 at 3 years, floor 0.3
                  (age measured from the newest publish date in the CSV; no date = 0.7)
```

Worked example: 184,200 impressions, CTR 2.1% vs median 5.2% (gap 3.1),
58.4% viewed (health 1.0), 102 days old (recency 1.0) →
184.2 × 3.1 × 1 × 1 = **571.02**. High score = YouTube already shows it,
viewers click it less than usual, and those who click stay → packaging is the leak.

Leave-alone rules, checked in this order:

1. `avg_view_pct < 25` → hopeless for packaging: viewers leave regardless.
2. `impressions < 1,000` → hopeless for packaging: no demand to convert.
3. `ctr >= channel median CTR` → healthy: packaging already earns its clicks.

Everything else is a candidate; rank by score, take the top 10.

## Outputs

1. **Revival queue (top 10)** — rank, score, and a one-line reason per video,
   e.g. "high impressions (184,200), CTR 2.1% vs channel median 5.2% (gap 3.1
   pts), retention healthy (58.4%) → packaging is the leak."
2. **Refresh brief per queued video** — 3 new title options (deterministic
   templates from the current title's subject; rewrite in the creator's voice,
   never promise what the video does not deliver), a thumbnail text brief
   (≤4 words, derived from the title; one focal subject, do not repeat the
   full title), and chapter/description fixes that name what is actually
   missing (missing chapters → starter outline; thin description → outline
   with hook lines, chapters, links, one comment question).
3. **14-day retest plan** — Day 0: record before metrics (impressions, CTR,
   views, avg % viewed). Day 1: change ONE element (thumbnail text first,
   title unchanged). Days 1–14: change nothing else. Day 14: compare.
   Keep if CTR improved ≥0.5 points or ≥10% relative with ≥1,000 test-window
   impressions; revert if CTR fell >0.3 points; under 1,000 impressions,
   extend 7 days — no verdict on a tiny sample.
4. **Leave-alone list** — healthy and hopeless videos, each with its reason.

## Rules for the agent

- **One change at a time.** Never advise changing title + thumbnail +
  description together; an untestable change teaches nothing. Chapters and
  description fixes come after the packaging verdict, as their own change.
- **Record before/after.** No refresh without the Day-0 numbers written down
  first, and no verdict before day 14 (or 1,000 test impressions).
- **No blind bulk edits.** Do not recommend bulk-rewriting titles or
  thumbnails across the library. Work the queue top-down, one retest at a
  time; re-score the library after each verdict.
- **Never touch healthy videos** to "improve" them — a working title/thumbnail
  at or above the channel median CTR is an asset, not a candidate.
- **Scores are triage, not predictions.** Say so. A refresh can hurt; that is
  exactly why the retest has a revert rule. Thresholds (25% retention, 1,000
  impressions, 180-day recency) are starting points, not universal benchmarks —
  healthy CTR/retention vary by niche and traffic source.
- Position this as library ROI, not weekly diagnosis: if the creator asks
  "what is wrong with my channel this week", that is Channel Doctor territory.

## Running it

- Browser demo (no install): https://mrabr381.github.io/youtube-back-catalog-revival/
- Locally: open `index.html`, or `npm test` for the known-answer suite.
- Pure logic: `revival.js` (`parseCsv`, `analyzeLibrary`, `refreshBrief`,
  `retestPlan`) — no network, no dependencies, works in Node and the browser.
