# YouTube Back Catalog Revival Kit

![YouTube Back Catalog Revival](assets/hero.svg)

[![CI](https://github.com/mrabr381/youtube-back-catalog-revival/actions/workflows/ci.yml/badge.svg)](https://github.com/mrabr381/youtube-back-catalog-revival/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/mrabr381/youtube-back-catalog-revival?style=social)](https://github.com/mrabr381/youtube-back-catalog-revival)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-support-orange)](https://www.buymeacoffee.com/muhammadabubakar)

**Which of your old videos are actually worth refreshing?** Paste your video-library numbers and get a ranked revival queue scored by revival ROI — impressions × CTR gap × retention health × recency — with a refresh brief per video, a 14-day retest plan, and an honest leave-alone list. Free, local, no account, no upload.

**▶ Live demo:** https://mrabr381.github.io/youtube-back-catalog-revival/

![Demo: 100-video sample library scored, queue clicked, refresh brief shown](assets/demo.gif)

## What you get

1. **Ranked revival queue (top 10)** — every video scored, top 10 with a one-line reason, e.g. *"high impressions (184,200), CTR 2.1% vs channel median 5.2% (gap 3.1 pts), retention healthy (58.4%) → packaging is the leak."*
2. **Per-video refresh brief** — 3 new title options built from the current title, a thumbnail text brief (≤4 words, derived from the title), and chapter/description fixes that name what is actually missing on that video (missing chapters → starter outline; thin description → hook/chapters/links outline).
3. **14-day retest plan** — record the before metrics, change ONE element, compare at day 14, keep or revert by a stated rule. No blind bulk edits.
4. **Leave-alone list** — healthy videos whose packaging already works (don't risk them) and hopeless ones (too few impressions to convert, or retention too weak for packaging to save), each with its reason.

## Real sample output

Bundled demo: a fictional 100-video history channel ("Old Stones History", 2,474,435 total impressions, channel median CTR 5.2%). The top of its queue:

| # | Video | Score | Why |
|---|---|---|---|
| 1 | The Lost Village of Ashcombe | 571.02 | high impressions (184,200), CTR 2.1% vs channel median 5.2% (gap 3.1 pts), retention healthy (58.4%) → packaging is the leak |
| 2 | Kings, Castles and a Vanished Crown | 363.77 | high impressions (142,750), CTR 2.6% vs channel median 5.2% (gap 2.6 pts), retention healthy (55.1%) → packaging is the leak |
| 3 | The Sealed Tomb at Blackmoor | 232.74 | high impressions (118,400), CTR 2.9% vs channel median 5.2% (gap 2.3 pts), retention healthy (52.7%) → packaging is the leak |

38 of the 100 videos are revival candidates; 62 are left alone (39 healthy, 23 hopeless). #1's brief suggests thumbnail text **"LOST VILLAGE ASHCOMBE"**, flags its missing chapters and 96-char description, and its retest plan changes only the thumbnail, compares at day 14, and reverts if CTR falls more than 0.3 points. Try it in the demo: raise #1's CTR in the CSV to 5.2% and re-analyse — it leaves the queue and joins the healthy list.

## The scoring formula

```
score = (impressions ÷ 1,000) × CTR gap × retention health × recency factor

CTR gap          = max(0, channel median CTR − video CTR)   [percentage points]
retention health = min(1, avg % viewed ÷ 50)                [missing retention = 0.5]
recency factor   = 1.0 up to 180 days old, decaying linearly to 0.3 at 3 years
                   (age measured from your newest video, so scores don't drift
                   with the calendar; no date = 0.7)
```

Worked example (#1 above): 184.2 × 3.1 × 1.0 × 1.0 = **571.02**. A high score means YouTube already shows the video a lot, viewers click it less than your typical video, and the viewers who do click stay — so the title/thumbnail is the leak and a refresh has the most upside there.

Leave-alone rules, checked in order: avg % viewed < 25 → hopeless (viewers leave regardless); impressions < 1,000 → hopeless (no demand to convert); CTR at/above the channel median → healthy (packaging already earns its clicks).

## Input format

One CSV row per video (Studio-style header aliases work):

```
title,publish_date,impressions,ctr,views,avg_view_pct,has_chapters,description_length
```

Required: `title`, `impressions`, `ctr`. The rest sharpen the briefs. Quoted titles containing commas parse correctly.

## Use it as an agent skill

`SKILL.md` packages the same workflow for AI agents: library CSV in → ROI queue + briefs + retest plan out, with the rules that matter — one change at a time, record before/after, never bulk-edit blindly, never touch healthy videos.

## Honest limits

- **A refresh can hurt if done blindly.** Changing a working title/thumbnail can lose the clicks it already earns. That is why every brief ships with a one-change test and a revert rule.
- **Scores are triage, not predictions.** They rank where refresh effort has the most upside from your own numbers; they do not forecast views. Thresholds (25% retention, 1,000 impressions, 180-day recency) are starting points — healthy CTR and retention vary by niche and traffic source.
- **Title options are templates**, built deterministically from your current title. Rewrite them in your own voice, and never promise what the video does not deliver.
- **The sample channel is fictional.** Its numbers exist to make the demo explainable, not to benchmark your channel.

## Run it yourself

Open `index.html` in a browser (or serve the folder statically) — no build step, no dependencies, nothing leaves your machine. Tests: `npm test` (16 known-answer tests: hand-checked scores, median maths, recency decay, brief completeness, retest rules, CSV edge cases). The sample library regenerates deterministically with `node samples/generate-sample.js`.

## Support

If this saved you an afternoon of guessing which videos to refresh, consider starring the repo or supporting the work:

⭐ [Star on GitHub](https://github.com/mrabr381/youtube-back-catalog-revival) · ☕ [Buy Me a Coffee](https://www.buymeacoffee.com/muhammadabubakar)

MIT © Muhammad AbuBakar Azam
