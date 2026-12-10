// Back Catalog Revival — UI wiring. All logic lives in revival.js (window.Revival).
(function () {
  'use strict';
  var R = window.Revival;
  var state = { result: null, selected: 0 };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function showError(msg) {
    var box = $('error-box');
    if (msg) { box.textContent = msg; box.style.display = 'block'; }
    else box.style.display = 'none';
  }
  function showWarnings(warnings) {
    var box = $('warn-box');
    if (warnings && warnings.length) {
      box.textContent = warnings.slice(0, 5).join(' ') + (warnings.length > 5 ? ' …and ' + (warnings.length - 5) + ' more.' : '');
      box.style.display = 'block';
    } else box.style.display = 'none';
  }

  function chips(v) {
    return '<span class="chips">' +
      '<span class="chip">Impressions <b>' + R.fmtInt(v.impressions) + '</b></span>' +
      '<span class="chip">CTR <b>' + R.fmt(v.ctr) + '%</b></span>' +
      '<span class="chip">Gap <b>' + R.fmt(v.ctrGap) + ' pts</b></span>' +
      '<span class="chip">Avg viewed <b>' + (v.avgViewPct == null ? '—' : R.fmt(v.avgViewPct) + '%') + '</b></span>' +
      '<span class="chip">Recency <b>×' + R.fmt(v.recencyFactor) + '</b></span>' +
      (v.publishDate ? '<span class="chip">Published <b>' + esc(v.publishDate) + '</b></span>' : '') +
      '</span>';
  }

  function renderSummary(s) {
    $('summary').innerHTML =
      '<div class="stat-row">' +
      '<div class="stat"><div class="n">' + s.videoCount + '</div><div class="l">Videos scored</div></div>' +
      '<div class="stat"><div class="n">' + R.fmt(s.medianCtr) + '%</div><div class="l">Channel median CTR</div></div>' +
      '<div class="stat"><div class="n">' + (s.medianRetention == null ? '—' : R.fmt(s.medianRetention) + '%') + '</div><div class="l">Median avg viewed</div></div>' +
      '<div class="stat"><div class="n">' + s.candidateCount + '</div><div class="l">Revival candidates</div></div>' +
      '<div class="stat"><div class="n">' + s.leaveAloneCount + '</div><div class="l">Leave alone (' + s.healthyCount + ' healthy · ' + s.hopelessCount + ' hopeless)</div></div>' +
      '</div>' +
      '<p class="hint">Total impressions in this library: ' + R.fmtInt(s.totalImpressions) +
      (s.referenceDate ? ' · recency measured from your newest video (' + esc(s.referenceDate) + ')' : '') + '.</p>';
  }

  function renderQueue() {
    var q = state.result.queue;
    var max = q.length ? q[0].score : 1;
    if (!q.length) {
      $('queue').innerHTML = '<p class="hint">No revival candidates: every video is either healthy or hopeless for packaging. See the leave-alone list below.</p>';
      $('also').innerHTML = '';
      return;
    }
    $('queue').innerHTML = q.map(function (v, i) {
      return '<button type="button" class="queue-item' + (i === state.selected ? ' active' : '') + '" data-idx="' + i + '" aria-pressed="' + (i === state.selected) + '">' +
        '<span class="top"><span class="rank">#' + v.rank + '</span><span class="t">' + esc(v.title) + '</span><span class="score">' + v.score.toFixed(2) + '</span></span>' +
        '<span class="score-bar"><div style="width:' + Math.max(2, Math.round(v.score / max * 100)) + '%"></div></span>' +
        '<span class="reason">' + esc(v.reason) + '</span>' + chips(v) +
        '</button>';
    }).join('');
    var also = state.result.alsoCandidates;
    $('also').innerHTML = also.length
      ? '<p class="hint">+' + also.length + ' more candidate' + (also.length > 1 ? 's' : '') + ' below the top 10 (next: “' + esc(also[0].title) + '”, score ' + also[0].score.toFixed(2) + '). Work the queue top-down; re-score after each retest.</p>'
      : '';
    Array.prototype.forEach.call(document.querySelectorAll('.queue-item'), function (el) {
      el.addEventListener('click', function () {
        state.selected = Number(el.getAttribute('data-idx'));
        renderQueue();
        renderBrief();
      });
    });
  }

  function renderBrief() {
    var v = state.result.queue[state.selected];
    if (!v) { $('brief').innerHTML = '<p class="hint">Pick a video from the queue.</p>'; return; }
    var b = v.brief;
    $('brief').innerHTML =
      '<div class="brief-title">#' + v.rank + ' · ' + esc(v.title) + '</div>' +
      '<div class="reason">' + esc(v.reason) + '</div>' + chips(v) +
      '<h3>3 new title options</h3>' +
      '<ol class="titles">' + b.titles.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ol>' +
      '<p class="hint">Deterministic templates built from the current title — edit them into your own voice before use; never promise what the video does not deliver.</p>' +
      '<h3>Thumbnail brief</h3>' +
      '<div class="thumb-box">' + esc(b.thumbnail.text) + '</div>' +
      '<div class="fix-box">' + esc(b.thumbnail.brief) + '</div>' +
      '<h3>Chapter &amp; description fixes</h3>' +
      b.fixes.map(function (f) { return '<div class="fix-box">' + esc(f) + '</div>'; }).join('') +
      '<div class="fix-box"><b>Packaging note:</b> ' + esc(b.packagingNote) + '</div>' +
      '<h3>14-day retest plan</h3>' +
      '<p class="hint">The one change under test: <b>' + esc(v.retest.change) + '</b></p>' +
      '<ol class="steps">' + v.retest.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
  }

  function renderLeave() {
    var list = state.result.leaveAlone;
    if (!list.length) { $('leave').innerHTML = '<p class="hint">Nothing here — every video is a candidate.</p>'; return; }
    $('leave').innerHTML = list.map(function (v) {
      var label = v.leaveKind === 'healthy' ? 'HEALTHY' : v.leaveKind === 'hopeless-retention' ? 'RETENTION TOO WEAK' : 'TOO FEW IMPRESSIONS';
      return '<div class="leave-item"><span class="t">' + esc(v.title) + '</span>' +
        '<span class="badge ' + esc(v.leaveKind) + '">' + label + '</span>' +
        '<div class="reason">' + esc(v.reason) + '</div>' + chips(v) + '</div>';
    }).join('');
  }

  function analyze() {
    showError('');
    var text = $('csv-input').value;
    var parsed;
    try {
      parsed = R.parseCsv(text);
    } catch (e) {
      showError(e.message);
      showWarnings([]);
      return;
    }
    showWarnings(parsed.warnings);
    state.result = R.analyzeLibrary(parsed.videos);
    state.selected = 0;
    renderSummary(state.result.summary);
    renderQueue();
    renderBrief();
    renderLeave();
  }

  function loadSample() {
    $('csv-input').value = window.SAMPLE_CSV || '';
    analyze();
  }

  $('analyze-btn').addEventListener('click', analyze);
  $('sample-btn').addEventListener('click', loadSample);
  $('template-btn').addEventListener('click', function () {
    var tpl = R.CANONICAL_HEADER + '\n"My Video, With a Comma",2026-01-15,50000,3.1,1650,52.4,n,180\n';
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(tpl).then(function () { $('template-btn').textContent = 'Copied ✓'; setTimeout(function () { $('template-btn').textContent = 'Copy CSV template'; }, 1600); });
    } else {
      $('csv-input').value = tpl;
    }
  });
  $('csv-file').addEventListener('change', function (ev) {
    var file = ev.target.files && ev.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () { $('csv-input').value = String(reader.result || ''); analyze(); };
    reader.readAsText(file);
  });

  loadSample();
})();
