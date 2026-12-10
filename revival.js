// YouTube Back Catalog Revival Kit — pure revival-ROI logic.
// No DOM, no network. Runs in the browser (window.Revival) and in Node tests.
//
// Input: one CSV row per video. Canonical header:
//   title,publish_date,impressions,ctr,views,avg_view_pct,has_chapters,description_length
//   ctr / avg_view_pct are percentages (e.g. 4.2 or 4.2%).
//   has_chapters: y/n (yes/no/true/false/1/0 also accepted). description_length: characters.
//
// Revival ROI score (deterministic, stated in README + SKILL.md):
//   score = (impressions / 1000) x ctrGap x retentionHealth x recencyFactor
//   ctrGap          = max(0, channelMedianCtr - ctr)          [percentage points]
//   retentionHealth = min(1, avg_view_pct / 50)               [50%+ viewed = full health;
//                                                              missing retention = 0.5]
//   recencyFactor   = 1.0 up to 180 days old, then linear decay to 0.3 at 3 years,
//                     floor 0.3 after that. Age is measured from the newest publish
//                     date in the CSV, so results do not drift with the calendar.
//                     Missing/unparseable date = 0.7.
// A high score means: YouTube already shows this video a lot, viewers click it
// less than your typical video, and the viewers who do click stay — packaging
// (title/thumbnail) is the leak, so a refresh has the most upside here.
//
// Leave-alone rules (checked in this order):
//   retention < 25%      -> hopeless for packaging: viewers leave regardless.
//   impressions < 1,000  -> hopeless for packaging: no demand to convert.
//   ctr >= median CTR    -> healthy: packaging already earns its clicks.
// Everything else is a revival candidate, ranked by score. Scores are triage,
// not predictions: a refresh can hurt, so test ONE change and compare (see
// retestPlan). Thresholds are starting points, not universal benchmarks.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Revival = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var RULES = {
    HEALTHY_RETENTION: 50,     // avg % viewed at/above this = full retention health
    OK_RETENTION: 40,          // avg % viewed at/above this = retention is workable
    HOPELESS_RETENTION: 25,    // below this, packaging cannot save the video
    MIN_IMPRESSIONS: 1000,     // below this, there is no demand to convert
    HIGH_IMPRESSIONS: 50000,   // wording threshold for reasons
    SOLID_IMPRESSIONS: 10000,
    RECENT_DAYS: 180,          // full recency factor up to this age
    OLD_DAYS: 1095,            // recency floor reached at this age (3 years)
    RECENCY_FLOOR: 0.3,
    NO_DATE_RECENCY: 0.7,
    THIN_DESCRIPTION: 200,     // chars: below = thin
    SHORT_DESCRIPTION: 500,    // chars: below = could expand
    TOP_N: 10,
    MIN_TEST_IMPRESSIONS: 1000, // retest: no verdict below this in the test window
    KEEP_LIFT_PP: 0.5,          // keep if CTR improves by at least this many points...
    KEEP_LIFT_REL: 10,          // ...or this relative %
    REVERT_DROP_PP: 0.3         // revert if CTR falls by more than this many points
  };

  var HEADER_ALIASES = {
    title: ['title', 'videotitle', 'video', 'name'],
    publishDate: ['publishdate', 'publisheddate', 'date', 'published', 'uploaddate'],
    impressions: ['impressions', 'impression'],
    ctr: ['ctr', 'clickthroughrate', 'impressionsctr', 'impressionsclickthroughrate', 'clickthrough'],
    views: ['views', 'view'],
    avgViewPct: ['avgviewpct', 'averagepercentageviewed', 'avgpercentageviewed', 'averageviewdurationpct', 'retention', 'averageretention', 'avgretention', 'averageviewedpct', 'viewedpct'],
    hasChapters: ['haschapters', 'chapters', 'haschapter', 'chaptersyn'],
    descriptionLength: ['descriptionlength', 'desclength', 'descriptionchars', 'descriptioncharacters', 'desclen']
  };

  var CANONICAL_HEADER = 'title,publish_date,impressions,ctr,views,avg_view_pct,has_chapters,description_length';

  function normHeader(h) {
    return String(h == null ? '' : h).toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  // Minimal RFC-4180-style CSV split: quoted fields, commas inside quotes, "" escapes, CRLF.
  // Same approach as youtube-channel-doctor's parser.
  function splitCsv(text) {
    var rows = [], row = [], field = '', inQuotes = false, i, c;
    var s = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    for (i = 0; i < s.length; i++) {
      c = s[i];
      if (inQuotes) {
        if (c === '"') {
          if (s[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else field += c;
      } else if (c === '"') {
        inQuotes = true;
      } else if (c === ',') {
        row.push(field); field = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && s[i + 1] === '\n') i++;
        row.push(field); field = '';
        rows.push(row); row = [];
      } else field += c;
    }
    if (field.length || row.length) { row.push(field); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (f) { return String(f).trim() !== ''; }); });
  }

  function parseNum(v) {
    if (v == null) return null;
    var t = String(v).trim().replace(/%$/, '').replace(/,/g, '').replace(/\s+/g, '');
    if (t === '' || t === '-' || t.toLowerCase() === 'n/a') return null;
    var n = Number(t);
    return isFinite(n) ? n : null;
  }

  function parseBool(v) {
    if (v == null) return null;
    var t = String(v).trim().toLowerCase();
    if (t === '') return null;
    if (['y', 'yes', 'true', '1'].indexOf(t) !== -1) return true;
    if (['n', 'no', 'false', '0'].indexOf(t) !== -1) return false;
    return null;
  }

  // Parse CSV text -> { videos, warnings }. Throws Error with a clear message
  // when required columns are missing or no usable rows exist.
  function parseCsv(text) {
    var rows = splitCsv(text);
    if (!rows.length) throw new Error('No data found. Paste CSV with a header row: ' + CANONICAL_HEADER);
    var header = rows[0].map(normHeader);
    var col = {};
    Object.keys(HEADER_ALIASES).forEach(function (key) {
      col[key] = -1;
      HEADER_ALIASES[key].forEach(function (alias) {
        if (col[key] === -1) {
          var idx = header.indexOf(alias);
          if (idx !== -1) col[key] = idx;
        }
      });
    });
    var missing = [];
    if (col.title === -1) missing.push('title');
    if (col.impressions === -1) missing.push('impressions');
    if (col.ctr === -1) missing.push('ctr');
    if (missing.length) {
      throw new Error('Missing required column(s): ' + missing.join(', ') +
        '. Expected a header row like: ' + CANONICAL_HEADER);
    }
    var videos = [], warnings = [];
    for (var r = 1; r < rows.length; r++) {
      var cells = rows[r];
      function get(key) { return col[key] === -1 ? null : cells[col[key]]; }
      var title = String(get('title') == null ? '' : get('title')).trim();
      var impressions = parseNum(get('impressions'));
      var ctr = parseNum(get('ctr'));
      if (!title || impressions == null || ctr == null) {
        warnings.push('Row ' + (r + 1) + ' skipped: title, impressions and ctr must all be present numbers.');
        continue;
      }
      videos.push({
        title: title,
        publishDate: String(get('publishDate') == null ? '' : get('publishDate')).trim(),
        impressions: impressions,
        ctr: ctr,
        views: parseNum(get('views')),
        avgViewPct: parseNum(get('avgViewPct')),
        hasChapters: parseBool(get('hasChapters')),
        descriptionLength: parseNum(get('descriptionLength'))
      });
    }
    if (!videos.length) {
      throw new Error('No usable video rows found. ' + (warnings[0] || 'Check the header row: ' + CANONICAL_HEADER));
    }
    return { videos: videos, warnings: warnings };
  }

  function median(nums) {
    var clean = nums.filter(function (n) { return n != null && isFinite(n); }).slice().sort(function (a, b) { return a - b; });
    if (!clean.length) return null;
    var mid = Math.floor(clean.length / 2);
    return clean.length % 2 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
  }

  function parseDateMs(s) {
    if (!s) return null;
    var t = Date.parse(String(s).trim());
    return isFinite(t) ? t : null;
  }

  // Reference "now" for recency: newest parseable publish date in the set.
  function referenceDateMs(videos) {
    var best = null;
    videos.forEach(function (v) {
      var t = parseDateMs(v.publishDate);
      if (t != null && (best == null || t > best)) best = t;
    });
    return best;
  }

  function recencyFactor(publishDate, refMs) {
    var t = parseDateMs(publishDate);
    if (t == null || refMs == null) return RULES.NO_DATE_RECENCY;
    var ageDays = Math.max(0, (refMs - t) / 86400000);
    if (ageDays <= RULES.RECENT_DAYS) return 1;
    if (ageDays >= RULES.OLD_DAYS) return RULES.RECENCY_FLOOR;
    return 1 - (ageDays - RULES.RECENT_DAYS) * ((1 - RULES.RECENCY_FLOOR) / (RULES.OLD_DAYS - RULES.RECENT_DAYS));
  }

  function retentionHealth(avgViewPct) {
    if (avgViewPct == null) return 0.5;
    return Math.min(1, Math.max(0, avgViewPct / RULES.HEALTHY_RETENTION));
  }

  function round2(n) { return Math.round(n * 100) / 100; }

  // Score one video against the channel median CTR. Returns the score plus
  // every factor, so the UI (and a hand check) can show the working.
  function scoreVideo(v, medianCtr, refMs) {
    var gap = medianCtr == null ? 0 : Math.max(0, medianCtr - v.ctr);
    var health = retentionHealth(v.avgViewPct);
    var recency = recencyFactor(v.publishDate, refMs);
    var score = (v.impressions / 1000) * gap * health * recency;
    return {
      score: round2(score),
      ctrGap: round2(gap),
      retentionHealth: round2(health),
      recencyFactor: round2(recency)
    };
  }

  function leaveAloneReason(v, medianCtr) {
    if (v.avgViewPct != null && v.avgViewPct < RULES.HOPELESS_RETENTION) {
      return {
        kind: 'hopeless-retention',
        reason: 'Leave alone — retention is only ' + fmt(v.avgViewPct) + '%: viewers leave regardless of packaging. The fix would be the content/opening, not a title or thumbnail refresh.'
      };
    }
    if (v.impressions < RULES.MIN_IMPRESSIONS) {
      return {
        kind: 'hopeless-impressions',
        reason: 'Leave alone — only ' + fmtInt(v.impressions) + ' impressions: there is no audience being offered this video, so new packaging has nothing to convert. This is a topic/demand problem, not a refresh candidate.'
      };
    }
    if (medianCtr != null && v.ctr >= medianCtr) {
      return {
        kind: 'healthy',
        reason: 'Leave alone — healthy: CTR ' + fmt(v.ctr) + '% is at or above the channel median ' + fmt(medianCtr) + '%, so the packaging already earns its clicks. Refreshing a working title/thumbnail risks making it worse.'
      };
    }
    return null;
  }

  function queueReason(v, medianCtr, scored) {
    var impWord = v.impressions >= RULES.HIGH_IMPRESSIONS ? 'high impressions'
      : v.impressions >= RULES.SOLID_IMPRESSIONS ? 'solid impressions' : 'modest impressions';
    var retWord = v.avgViewPct == null ? 'retention unknown'
      : v.avgViewPct >= RULES.HEALTHY_RETENTION ? 'retention healthy'
      : v.avgViewPct >= RULES.OK_RETENTION ? 'retention workable' : 'retention weak but not hopeless';
    var leak = v.avgViewPct != null && v.avgViewPct >= RULES.OK_RETENTION
      ? 'packaging is the leak' : 'packaging first, then watch retention';
    return impWord + ' (' + fmtInt(v.impressions) + '), CTR ' + fmt(v.ctr) + '% vs channel median ' +
      fmt(medianCtr) + '% (gap ' + fmt(scored.ctrGap) + ' pts), ' + retWord +
      (v.avgViewPct == null ? '' : ' (' + fmt(v.avgViewPct) + '%)') + ' → ' + leak + '.';
  }

  var STOPWORDS = {
    the: 1, a: 1, an: 1, of: 1, and: 1, or: 1, to: 1, in: 1, on: 1, at: 1, for: 1,
    with: 1, from: 1, by: 1, is: 1, was: 1, were: 1, are: 1, be: 1, it: 1, its: 1,
    this: 1, that: 1, how: 1, why: 1, what: 1, when: 1, who: 1, inside: 1, story: 1,
    history: 1, untold: 1, real: 1, true: 1, secret: 1, secrets: 1, mystery: 1,
    part: 1, episode: 1, video: 1, full: 1, documentary: 1
  };

  var MYSTERY_WORDS = ['vanished', 'lost', 'hidden', 'forgotten', 'curse', 'cursed', 'ghost',
    'murder', 'secret', 'mystery', 'treasure', 'abandoned', 'disappeared', 'royal', 'ancient',
    'buried', 'haunted', 'sealed', 'missing', 'ruined', 'empty', 'locked', 'stolen', 'dead'];

  function titleWords(title) {
    return String(title || '').replace(/[^A-Za-z0-9' -]/g, ' ').split(/\s+/).filter(Boolean);
  }

  function significantWords(title) {
    return titleWords(title).filter(function (w) {
      var lw = w.toLowerCase().replace(/'/g, '');
      return lw.length >= 3 && !STOPWORDS[lw] && !/^\d+$/.test(lw);
    });
  }

  // Subject phrase for title templates: the part before ':'/'-'/'|', cleaned
  // of leading filler; falls back to the first significant words.
  function subjectOf(title) {
    var main = String(title || '').split(/[:|]|\s-\s/)[0].trim();
    main = main.replace(/^(the\s+)?(untold\s+)?(story|history|mystery|secret)\s+of\s+/i, '');
    main = main.replace(/^the\s+/i, '');
    var words = main.split(/\s+/).filter(Boolean);
    if (!words.length) return significantWords(title).slice(0, 4).join(' ') || 'This Video';
    if (words.length > 6) {
      var sig = significantWords(main).slice(0, 4);
      return sig.length ? sig.join(' ') : words.slice(0, 5).join(' ');
    }
    return main;
  }

  function titleOptions(v) {
    var subject = subjectOf(v.title);
    var opts = [
      'The Untold Story of ' + subject,
      subject + ': What the Records Actually Show',
      'Inside ' + subject + ': The Details Most People Miss'
    ];
    // Guarantee three distinct options, none identical to the current title.
    return opts.map(function (t, i) {
      if (t.toLowerCase() === String(v.title).trim().toLowerCase()) {
        return [subject + ' — The Full Story', 'What Really Happened: ' + subject, subject + ', Explained'][i];
      }
      return t;
    });
  }

  // Thumbnail text: at most 3 words here (rule: <= 4). Mystery words first,
  // then capitalised (proper-noun-looking) words, then first significant words.
  function thumbnailText(v) {
    var words = titleWords(v.title);
    var picked = [];
    function add(w) {
      var clean = w.replace(/[^A-Za-z0-9']/g, '');
      if (clean && picked.length < 3 && picked.indexOf(clean.toUpperCase()) === -1) picked.push(clean.toUpperCase());
    }
    words.forEach(function (w) { if (MYSTERY_WORDS.indexOf(w.toLowerCase()) !== -1) add(w); });
    words.forEach(function (w, i) { if (i > 0 && /^[A-Z]/.test(w) && !STOPWORDS[w.toLowerCase()]) add(w); });
    significantWords(v.title).forEach(add);
    if (!picked.length) picked.push('WATCH THIS');
    return picked.join(' ');
  }

  function chapterFix(v) {
    if (v.hasChapters === false) {
      return 'Missing chapters — add them. Starter outline: 00:00 The hook/question · 00:30 Context · then one chapter per major beat (place, person, turning point, reveal) · final chapter: what it means today. Chapter titles should use words viewers would search for.';
    }
    if (v.hasChapters === true) {
      return 'Chapters present — keep them. Check the first chapter starts at 00:00 and each title is searchable; only rewrite a chapter title if it is vague ("Part 2").';
    }
    return 'Chapters unknown (no has_chapters value) — check the video: if it has none, add a 00:00 hook chapter plus one chapter per major beat with searchable titles.';
  }

  function descriptionFix(v) {
    var n = v.descriptionLength;
    if (n == null) {
      return 'Description length unknown — check it. A refresh-worthy description: 2-sentence hook in the first two lines, chapters, 2–3 relevant links, and one question that invites a comment.';
    }
    if (n < RULES.THIN_DESCRIPTION) {
      return 'Thin description (' + fmtInt(n) + ' chars) — expand it. Outline: line 1–2 the hook/question (what is at stake) · short summary paragraph · chapters · sources/links · one comment question. Aim for at least 500 chars of real text, not keyword stuffing.';
    }
    if (n < RULES.SHORT_DESCRIPTION) {
      return 'Short description (' + fmtInt(n) + ' chars) — expand it: sharpen the first two lines into a hook, add chapters and sources/links, and end with one comment question.';
    }
    return 'Description length is fine (' + fmtInt(n) + ' chars) — keep it. Only check the first two lines read as a hook rather than a label.';
  }

  // Per-video refresh brief: 3 titles, thumbnail brief, chapter/description
  // fixes that reference what is actually missing on this video.
  function refreshBrief(v, medianCtr) {
    var thumb = thumbnailText(v);
    return {
      titles: titleOptions(v),
      thumbnail: {
        text: thumb,
        brief: 'Thumbnail text: "' + thumb + '" (' + thumb.split(' ').length + ' words — keep it to 4 or fewer). One clear focal subject, large high-contrast text, and do not repeat the full title on the thumbnail: the title and thumbnail should each add information the other does not.'
      },
      fixes: [chapterFix(v), descriptionFix(v)],
      packagingNote: 'Current CTR ' + fmt(v.ctr) + '%' + (medianCtr == null ? '' : ' vs channel median ' + fmt(medianCtr) + '%') +
        '. Test the thumbnail first (keep the title unchanged), or the title first (keep the thumbnail unchanged) — never both in the same test window.'
    };
  }

  // 14-day retest plan. `before` metrics are recorded from the CSV row;
  // the rule: change ONE element, compare at day 14, keep or revert.
  function retestPlan(v, brief) {
    var thumb = brief && brief.thumbnail ? brief.thumbnail.text : thumbnailText(v);
    var steps = [
      'Day 0 — record the before metrics (last 28 days in Studio, or the CSV row): impressions ' + fmtInt(v.impressions) +
        ', CTR ' + fmt(v.ctr) + '%, views ' + (v.views == null ? '—' : fmtInt(v.views)) +
        ', avg % viewed ' + (v.avgViewPct == null ? '—' : fmt(v.avgViewPct) + '%') + '. Screenshot or write them down before touching anything.',
      'Day 1 — change ONE element only: swap the thumbnail text to "' + thumb + '" and keep the title, description and chapters exactly as they are. (Chapters/description fixes come after this verdict, as their own change.)',
      'Days 1–14 — change nothing else on this video. No title tweaks, no description edits, no new pinned comment: one variable, or the comparison means nothing.',
      'Day 14 — compare: pull CTR, impressions, views and avg % viewed for the 14 test days and set them against the before metrics recorded on Day 0.',
      'Keep/revert rule — KEEP the change if CTR improved by at least ' + RULES.KEEP_LIFT_PP + ' points or ' + RULES.KEEP_LIFT_REL +
        '% relative, with at least ' + fmtInt(RULES.MIN_TEST_IMPRESSIONS) + ' impressions in the test window. REVERT to the old thumbnail if CTR fell by more than ' +
        RULES.REVERT_DROP_PP + ' points. If the test window had under ' + fmtInt(RULES.MIN_TEST_IMPRESSIONS) +
        ' impressions, extend 7 more days — no verdict on a tiny sample. Anything in between: keep the old packaging and test the title next, as a separate change.'
    ];
    return {
      before: { impressions: v.impressions, ctr: v.ctr, views: v.views, avgViewPct: v.avgViewPct },
      change: 'Thumbnail text → "' + thumb + '" (title unchanged)',
      steps: steps,
      text: steps.join('\n')
    };
  }

  function analyzeLibrary(videos) {
    var medianCtr = median(videos.map(function (v) { return v.ctr; }));
    var medianRetention = median(videos.map(function (v) { return v.avgViewPct; }));
    var refMs = referenceDateMs(videos);

    var scoredAll = videos.map(function (v) {
      var s = scoreVideo(v, medianCtr, refMs);
      var leave = leaveAloneReason(v, medianCtr);
      return {
        title: v.title, publishDate: v.publishDate, impressions: v.impressions,
        ctr: v.ctr, views: v.views, avgViewPct: v.avgViewPct,
        hasChapters: v.hasChapters, descriptionLength: v.descriptionLength,
        score: s.score, ctrGap: s.ctrGap, retentionHealth: s.retentionHealth, recencyFactor: s.recencyFactor,
        status: leave ? 'leave-alone' : 'candidate',
        leaveKind: leave ? leave.kind : null,
        reason: leave ? leave.reason : queueReason(v, medianCtr, s)
      };
    });

    var candidates = scoredAll.filter(function (v) { return v.status === 'candidate'; })
      .sort(function (a, b) { return b.score - a.score || b.impressions - a.impressions; });
    var queue = candidates.slice(0, RULES.TOP_N).map(function (v, i) {
      var brief = refreshBrief(v, medianCtr);
      return Object.assign({}, v, { rank: i + 1, brief: brief, retest: retestPlan(v, brief) });
    });
    var alsoCandidates = candidates.slice(RULES.TOP_N);
    var leaveAlone = scoredAll.filter(function (v) { return v.status === 'leave-alone'; })
      .sort(function (a, b) { return b.impressions - a.impressions; });

    var summary = {
      videoCount: videos.length,
      medianCtr: medianCtr,
      medianRetention: medianRetention,
      totalImpressions: videos.reduce(function (s, v) { return s + v.impressions; }, 0),
      candidateCount: candidates.length,
      leaveAloneCount: leaveAlone.length,
      healthyCount: leaveAlone.filter(function (v) { return v.leaveKind === 'healthy'; }).length,
      hopelessCount: leaveAlone.filter(function (v) { return v.leaveKind !== 'healthy'; }).length,
      referenceDate: refMs == null ? '' : new Date(refMs).toISOString().slice(0, 10)
    };

    return { summary: summary, queue: queue, alsoCandidates: alsoCandidates, leaveAlone: leaveAlone, scoredAll: scoredAll };
  }

  function fmt(n) { return n == null ? '—' : (Math.round(n * 10) / 10).toString(); }
  function fmtInt(n) { return n == null ? '—' : Math.round(n).toLocaleString('en-US'); }

  return {
    RULES: RULES,
    CANONICAL_HEADER: CANONICAL_HEADER,
    parseCsv: parseCsv,
    median: median,
    recencyFactor: recencyFactor,
    retentionHealth: retentionHealth,
    scoreVideo: scoreVideo,
    leaveAloneReason: leaveAloneReason,
    refreshBrief: refreshBrief,
    retestPlan: retestPlan,
    analyzeLibrary: analyzeLibrary,
    fmt: fmt,
    fmtInt: fmtInt
  };
});
