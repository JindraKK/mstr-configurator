/* ══════════════════════════════════════════════════════════════
   MSTR HTML Configurator — element definitions
   ══════════════════════════════════════════════════════════════ */

/* Shared number reading — injected before each element's parseNum. Inside a template literal: escape backslashes twice. */
var NUM_JS = `/* ── Numbers as MSTR shows them, in any locale: "1,105" / "1.105" / "1 105" / "1'105" = 1105,
   "1.105,5" = "1,105.5" = 1105.5. Returns the number written with a dot and no thousands separator
   (other characters such as "%", "(", ")" are kept). One separator followed by exactly three digits ("1.105",
   "1,105") is ambiguous. The page's numbers decide: "12,5", "1.105.000" or "1.105,5" show which separator is the
   decimal one (remembered in window.mstrNumDec, shared by all containers). Until such a number is seen, the
   ambiguous one counts as thousands (dashboards show counts far more often than three decimals). */
function numNorm(s) {
  s = String(s == null ? '' : s).replace(/[\\s\\u00a0\\u2007\\u2009\\u202f'\\u2019]/g, '').replace(/\\u2212/g, '-');
  var d = s.lastIndexOf('.'), c = s.lastIndexOf(',');
  function learn(dec) { if (!window.mstrNumDec) window.mstrNumDec = dec; }
  if (d >= 0 && c >= 0) {   // both: the last one is the decimal separator
    var dec = d > c ? '.' : ',', grp = dec === '.' ? ',' : '.';
    if (/[0-9]/.test(s)) learn(dec);
    return s.split(grp).join('').replace(dec, '.');
  }
  var ch = d >= 0 ? '.' : c >= 0 ? ',' : '', other = ch === '.' ? ',' : '.';
  if (!ch) return s;
  if (s.split(ch).length > 2) { if (/^[^0-9]*[0-9]{1,3}([.,][0-9]{3})+[^0-9]*$/.test(s)) learn(other); return s.split(ch).join(''); }   // "1.105.000"
  if (/^[^0-9]*[1-9][0-9]{0,2}[.,][0-9]{3}[^0-9]*$/.test(s)) return window.mstrNumDec === ch ? s.replace(ch, '.') : s.split(ch).join('');   // "1.105"
  if (/[0-9][.,][0-9]/.test(s) && !/[.,][0-9]{3}([^0-9]|$)/.test(s)) learn(ch);   // "12,5", "0.25"
  return s.replace(ch, '.');
}
`;

/* Shared MSTR grid reader — injected into elements that can read a grid visualization on the page
   (Multi-Series Trend Chart, KPI Breakdown, Last Data Update Info …). Inside a template literal: escape backslashes twice. */
var GRID_JS = `/* ── MSTR grid reader ─────────────────────────────────────────────
   Finds a grid visualization by its title (aria-label) and reads it from the DOM.
   MSTR cell classes r-cN are FORMAT indexes (each metric format gets its own N), so the
   structure is used instead: metric count from the grid model (gsi.mx), then in each row
   the last M cells = metric values and the cell before them = last attribute (label). */
function mstrGridFind(name) {
  var boxes = document.querySelectorAll('.mstrmojo-VIBox[aria-label]'), k;
  for (k = 0; k < boxes.length; k++) if (boxes[k].getAttribute('aria-label') === name) return boxes[k];
  for (k = 0; k < boxes.length; k++) if (boxes[k].getAttribute('aria-label').indexOf(name) === 0) return boxes[k];
  return null;
}
var mstrGridW = null;
function mstrGridModel(box) {
  var all = window.mstrmojo && window.mstrmojo.all;
  if (mstrGridW && mstrGridW.gridData && mstrGridW.domNode && box.contains(mstrGridW.domNode)) return mstrGridW.gridData;
  mstrGridW = null;
  if (!all) return null;
  for (var id in all) { var w = all[id]; if (w && w.gridData && w.domNode && box.contains(w.domNode)) { mstrGridW = w; return w.gridData; } }
  return null;
}
/* the data table: has grid cells and no nested table (MSTR also keeps an outer layout table and a clone of the
   grid for the fixed header); the clone may miss rows loaded later → the one with the most rows wins */
function mstrGridTable(box) {
  var tables = box.querySelectorAll('table'), tbl = null;
  for (var k = 0; k < tables.length; k++) {
    var t = tables[k];
    if (!t.querySelector('td.xtab-td') || t.querySelector('table')) continue;
    if (!tbl || (t.rows.length > tbl.rows.length && t.rows[0].textContent === tbl.rows[0].textContent)) tbl = t;
  }
  return tbl;
}
/* MSTR adds the rows of a long grid only while it is being scrolled (even with incremental fetch off). This scrolls the
   grid to the end once and back; the added rows reach the containers through mstrGridWatch. Runs again after the grid
   is re-rendered (selector / filter change). The state is kept on the grid, so several containers share one run. */
var mstrGridUsed = [];   // grids this container reads
function mstrGridLoad(box) {
  if (mstrGridUsed.indexOf(box) < 0) mstrGridUsed.push(box);
  var st = box.mstrLoadState || (box.mstrLoadState = { busy: false, row: null, rows: 0, runs: [] });
  function scroller() {
    var t = mstrGridTable(box), e = t && t.parentNode;
    var list = box.querySelectorAll('.mstrmojo-scrollNode');
    for (var k = 0; k < list.length; k++) if (list[k].clientHeight > 0 && list[k].scrollHeight > list[k].clientHeight + 4) return list[k];
    for (; e && e !== box; e = e.parentNode) if (e.clientHeight > 0 && e.scrollHeight > e.clientHeight + 4 && getComputedStyle(e).overflowY !== 'visible') return e;
    return null;
  }
  function count() { var t = mstrGridTable(box); return t ? t.rows.length : 0; }
  function firstRow() { var t = mstrGridTable(box); return t && t.rows[1] || null; }
  /* a long grid comes in blocks: a block not fetched yet is one tall empty row, e.g. <td style="height:700px"> */
  function gaps() {
    var t = mstrGridTable(box), list = [];
    for (var k = 0; t && k < t.rows.length; k++) {
      var c = t.rows[k].cells;
      if (c.length === 1 && c[0].style.height && !c[0].textContent.trim() && !c[0].getAttribute('r')) list.push(t.rows[k]);
    }
    return list;
  }
  function remember() { st.row = firstRow(); st.rows = count(); }
  /* the user clicked (filter, selector …) → a re-rendered grid is their doing, not a loop: the brake below starts over */
  if (!st.clicks) { st.clicks = true; document.addEventListener('mouseup', function(e) { if (e.isTrusted) st.runs = []; }, true); }
  if (st.busy || (st.row && st.row === firstRow() && count() === st.rows)) return;
  if (st.row && st.row === firstRow() && count() > st.rows) st.runs = [];   // rows that came after the last run = progress, not a loop → go on
  var sc = scroller(), now = Date.now();
  if (!sc) return;                                          // everything fits, or the grid is not visible yet
  st.runs = st.runs.filter(function(t) { return now - t < 60000; });
  if (st.runs.length >= 6) return;                          // safety brake: the grid keeps re-rendering
  st.runs.push(now); st.busy = true;
  var home = sc.scrollTop, before = count(), sig = '', since = now, nudged = now, bottom = 0, touched = false, aim = null, aimAt = 0, best = 0, bestAt = now, pass = 1, visits = 0, waits = [];
  /* the event is also sent by hand: browsers delay or skip it when the page is not being painted */
  function go(y) { sc.scrollTop = y; sc.dispatchEvent(new Event('scroll')); }
  function touch() { touched = true; }
  box.addEventListener('wheel', touch); box.addEventListener('mousedown', touch);
  function finish(restore) {
    box.removeEventListener('wheel', touch); box.removeEventListener('mousedown', touch);
    var full = count();
    box.mstrLoadStats = 'rows ' + before + ' -> ' + full + ' in ' + ((Date.now() - now) / 1000).toFixed(1) + ' s, ' + visits + ' block visits, ' + pass + ' pass(es)' + (touched ? ', stopped by the user' : '');
    if (waits.length) { var ws = waits.slice().sort(function(a, b) { return a - b; }), bk = [0, 0, 0, 0, 0]; ws.forEach(function(w) { bk[w < 1000 ? 0 : w < 2000 ? 1 : w < 4000 ? 2 : w < 8000 ? 3 : 4]++; }); box.mstrLoadStats += '; wait per block: median ' + (ws[ws.length >> 1] / 1000).toFixed(1) + ' s, max ' + (ws[ws.length - 1] / 1000).toFixed(1) + ' s, blocks <1 s: ' + bk[0] + ', 1-2 s: ' + bk[1] + ', 2-4 s: ' + bk[2] + ', 4-8 s: ' + bk[3] + ', >8 s: ' + bk[4]; }
    if (restore && !touched && sc.isConnected) go(home);
    setTimeout(function() {
      /* a grid that drops the rows again on the way back stays scrolled to the end */
      if (count() < full && restore && !touched && sc.isConnected && !st.stay) { st.stay = true; since = Date.now(); sig = ''; step(); return; }
      remember(); st.busy = false;
      if (window.console && full > before) console.info('[MSTR grid] "' + box.getAttribute('aria-label') + '": rows loaded by scrolling ' + before + ' -> ' + full);
    }, 400);
  }
  function step() {
    if (!document.body.contains(sc)) { sc = scroller(); if (!sc) { st.busy = false; return; } }
    var max = sc.scrollHeight - sc.clientHeight, t = Date.now(), cur = sc.scrollHeight + '|' + count();
    if (cur !== sig) { sig = cur; since = t; }
    /* first every block that is still missing: MSTR fetches it only while the scroll position rests on it */
    var miss = gaps(), gap = null, key = now + '.' + pass;
    for (var k = 0; k < miss.length && !gap; k++) if (miss[k].mstrSkip !== key) gap = miss[k];
    if (!gap && miss.length && pass < 3) { pass++; aim = null; bestAt = t; gap = miss[0]; key = now + '.' + pass; }   // once more for those that did not come
    if (miss.length < best || !best) { best = miss.length; bestAt = t; }
    if (gap && t - bestAt < 60000) {                          // gives up when blocks stop arriving
      var y = sc.scrollTop + gap.getBoundingClientRect().top - sc.getBoundingClientRect().top + (pass - 1) * 200;   // a retry rests elsewhere in the block
      if (gap !== aim) { if (aim && !aim.isConnected) waits.push(t - aimAt); aim = gap; aimAt = nudged = t; visits++; go(y); }
      else if (t - aimAt > 10000) gap.mstrSkip = key;         // this one does not come → the others first
      else if (t - nudged > 2000) { nudged = t; go(y + 20); go(y); }
      since = t; bottom = 0;
      if (touched || t - now > 600000) { finish(false); return; }
      setTimeout(step, 60); return;
    }
    if (sc.scrollTop < max - 2) go(Math.min(max, sc.scrollTop + Math.max(40, sc.clientHeight * 0.9)));
    else if (bottom && t - Math.max(since, bottom) > 4000) { finish(!st.stay); return; }   // waited 4 s at the end and nothing new came
    else if (t - nudged > 700) { nudged = t; go(max - 20); go(max); }   // a request made too early may have been ignored → ask again
    bottom = sc.scrollTop < max - 2 ? 0 : bottom || t;        // when the end was reached (the server may need seconds from then)
    if (touched || t - now > 600000) { finish(false); return; }
    setTimeout(step, 60);
  }
  step();
}
/* returns { cols: [metric column headers], attrCols: [attribute column headers], rows: [{ label, attrs: [], vals: [] }], warn }
   — or null when the grid is not on the page. attrs = one value per attribute column; merged (row-spanned) cells
   are carried down from the row above, a col-spanned cell (e.g. "Total") fills every column it covers. */
function mstrGridRead(name, emptyZero, hide) {
  var box = mstrGridFind(name), k, r;
  if (!box) return null;
  if (hide && box.style.visibility !== 'hidden') box.style.visibility = 'hidden';
  var tbl = mstrGridTable(box);
  try { mstrGridLoad(box); } catch (e) {}
  if (!tbl || tbl.rows.length < 2) return { cols: [], rows: [], warn: 'Grid "' + name + '" has no rows' };
  function txt(cell) { return cell.textContent.replace(/\\s+/g, ' ').trim(); }
  var gd = null; try { gd = mstrGridModel(box); } catch (e) {}
  var M = gd && gd.gsi && gd.gsi.mx ? gd.gsi.mx.length : 0;
  if (!M) {  /* no model → metric count = trailing numeric/empty columns */
    var NUMERIC = /^[-(]?[0-9.,\\s\\u00a0%]*[)]?$/;
    M = Infinity;
    for (r = 1; r < tbl.rows.length; r++) {
      var cs = tbl.rows[r].cells, tr = 0;
      while (tr < cs.length && NUMERIC.test(txt(cs[cs.length - 1 - tr]))) tr++;
      M = Math.min(M, tr);
    }
    if (!isFinite(M) || M < 1) M = 1;
  }
  var hdr = tbl.rows[0].cells, cols = [], attrCols = [], rows = [], prev = [], s;
  for (k = 0; k < M; k++) { var hc = hdr[hdr.length - M + k]; cols.push(hc ? txt(hc) : (gd && gd.gsi.mx[k] ? gd.gsi.mx[k].n : '')); }
  for (k = 0; k < hdr.length - M; k++) for (s = 0; s < (hdr[k].colSpan || 1); s++) attrCols.push(txt(hdr[k]));
  for (r = 1; r < tbl.rows.length; r++) {
    var cells = tbl.rows[r].cells, vals = [];
    if (cells.length < M) continue;
    for (k = 0; k < M; k++) { var v = txt(cells[cells.length - M + k]); vals.push(v === '' && emptyZero ? '0' : v); }
    /* attribute cells fill the attribute columns from the right; missing leading ones = merged cells from above */
    var attrs = prev.slice(), pos = attrCols.length - 1;
    for (k = cells.length - M - 1; k >= 0 && pos >= 0; k--) for (s = 0; s < (cells[k].colSpan || 1) && pos >= 0; s++) attrs[pos--] = txt(cells[k]);
    prev = attrs;
    rows.push({ label: cells.length > M ? txt(cells[cells.length - M - 1]) : '', attrs: attrs, vals: vals });
  }
  return { cols: cols, attrCols: attrCols, rows: rows, warn: '' };
}
/* column index by header name (case-insensitive), -1 = not in the grid */
function mstrGridCol(cols, name) {
  var n = String(name).trim().toLowerCase();
  for (var k = 0; k < cols.length; k++) if (cols[k].toLowerCase() === n) return k;
  return -1;
}
/* small "Loading data" badge in the card (class ownClass) while a grid it reads is being scrolled for its remaining rows */
function mstrGridBadge(ownClass) {
  var badge = null, text = null, gone = 0;
  var timer = setInterval(function() {
    var card = document.querySelector('.' + ownClass);
    if (!card) { if (++gone > 100) clearInterval(timer); return; }
    gone = 0;
    var busy = mstrGridUsed.some(function(b) { return document.body.contains(b) && b.mstrLoadState && b.mstrLoadState.busy; });
    if (!busy) { if (badge && badge.parentNode) badge.parentNode.removeChild(badge); return; }
    if (!badge) {
      badge = document.createElement('div'); badge.title = 'Loading data\\u2026';
      badge.style.cssText = 'position:absolute;right:8px;bottom:6px;z-index:50;display:flex;align-items:center;gap:6px;padding:3px 7px;border-radius:10px;background:rgba(20,20,20,0.85);color:#B8C2D2;font:11px/1 Tahoma,Arial,sans-serif;letter-spacing:normal;text-transform:none;white-space:nowrap;pointer-events:none';
      var spin = document.createElement('span');
      spin.style.cssText = 'width:12px;height:12px;box-sizing:border-box;border:2px solid rgba(145,159,180,0.3);border-top-color:#E20074;border-radius:50%';
      if (spin.animate) spin.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 800, iterations: Infinity });
      text = document.createElement('span'); text.textContent = 'Loading data\\u2026';
      badge.appendChild(spin); badge.appendChild(text);
    }
    if (badge.parentNode !== card) {
      if (getComputedStyle(card).position === 'static') card.style.position = 'relative';
      card.appendChild(badge);
    }
    text.style.display = card.clientWidth < 220 ? 'none' : '';
  }, 300);
}
/* calls fn (debounced) whenever a grid on the page re-renders — e.g. after a page selector change */
function mstrGridWatch(fn, ownClass, ownBadge) {
  if (!ownBadge) mstrGridBadge(ownClass);   // ownBadge = the element shows its own loading state
  if (!window.MutationObserver) return;
  var timer = 0, last = 0;
  function run() { timer = 0; last = Date.now(); fn(); }
  new MutationObserver(function(muts) {
    for (var q = 0; q < muts.length; q++) {
      var tg = muts[q].target; if (tg.nodeType !== 1) tg = tg.parentNode;
      if (!tg || !tg.closest || tg.closest('.' + ownClass) || !tg.closest('.mstrmojo-VIBox')) continue;
      /* while a grid is being loaded it changes all the time: read it every 2 s (not after every change), reading and drawing thousands of rows would slow the loading itself */
      if (mstrGridUsed.some(function(b) { return b.mstrLoadState && b.mstrLoadState.busy; })) { if (!timer) timer = setTimeout(run, Math.max(250, 2000 - (Date.now() - last))); return; }
      clearTimeout(timer); timer = setTimeout(run, 250); return;
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}`;

/* Shared period filler — injected into Trend Line Chart and Multi-Series Trend Chart. Escape backslashes twice. */
var PERIOD_JS = `/* ── Missing periods ──────────────────────────────────────────────
   Label <-> running number of the period, so a gap in the numbers = missing periods.
   Known formats: 2026-W40 (ISO weeks, 52/53 per year), 2026-10, 2026-10-03, 2026-Q4, 2026. */
function periodParse(l) {
  var m, D = 86400000;
  function p2(x) { return (x < 10 ? '0' : '') + x; }
  if ((m = /^([0-9]{4})([- ]?)W([0-9]{1,2})$/i.exec(l))) {
    var pad = m[3].length === 2, sep = m[2], j4 = Date.UTC(+m[1], 0, 4);
    var mon = j4 - ((new Date(j4).getUTCDay() + 6) % 7) * D;          // Monday of ISO week 1
    return { kind: 'w', no: Math.round((mon - Date.UTC(1970, 0, 5)) / D / 7) + (+m[3] - 1), fmt: function(no) {
      var th = new Date(Date.UTC(1970, 0, 8) + no * 7 * D), y = th.getUTCFullYear();  // Thursday decides the ISO year
      var w = Math.floor((th.getTime() - Date.UTC(y, 0, 1)) / D / 7) + 1;
      return y + sep + 'W' + (pad ? p2(w) : w);
    } };
  }
  if ((m = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(l))) return { kind: 'd', no: Math.round(Date.UTC(+m[1], m[2] - 1, +m[3]) / D), fmt: function(no) { return new Date(no * D).toISOString().slice(0, 10); } };
  if ((m = /^([0-9]{4})([- ]?)Q([1-4])$/i.exec(l))) { var qs = m[2]; return { kind: 'q', no: m[1] * 4 + (m[3] - 1), fmt: function(no) { return Math.floor(no / 4) + qs + 'Q' + (no % 4 + 1); } }; }
  if ((m = /^([0-9]{4})-([0-9]{2})$/.exec(l))) return { kind: 'm', no: m[1] * 12 + (m[2] - 1), fmt: function(no) { return Math.floor(no / 12) + '-' + p2(no % 12 + 1); } };
  if (/^[0-9]{4}$/.test(l)) return { kind: 'y', no: +l, fmt: function(no) { return '' + no; } };
  return null;
}
/* inserts the periods missing between the first and the last label; cols = value arrays parallel to rawX, missing = value for an added period.
   Returns { rawX, cols, warn } — unchanged (with a warning) when the labels are not a clean ascending time axis. */
function periodFill(rawX, cols, missing) {
  function skip(why) { return { rawX: rawX, cols: cols, warn: 'Missing periods not filled: ' + why }; }
  if (rawX.length < 2) return { rawX: rawX, cols: cols, warn: '' };
  if (cols.some(function(c) { return c.length && c.length !== rawX.length; })) return skip('number of values and labels differs');
  var ps = [], k;
  for (k = 0; k < rawX.length; k++) {
    var p = periodParse(rawX[k]);
    if (!p || p.fmt(p.no).toUpperCase() !== rawX[k].toUpperCase()) return skip('unknown period "' + rawX[k] + '"');
    if (k && p.kind !== ps[0].kind) return skip('mixed period formats');
    if (k && p.no <= ps[k - 1].no) return skip('labels are not ascending or repeat ("' + rawX[k] + '")');
    ps.push(p);
  }
  if (ps[ps.length - 1].no - ps[0].no > 3000) return skip('range too long');
  var ox = [], oc = cols.map(function() { return []; });
  ps.forEach(function(p, i) {
    for (var no = i ? ps[i - 1].no + 1 : p.no; no < p.no; no++) { ox.push(p.fmt(no)); oc.forEach(function(c, q) { if (cols[q].length) c.push(missing); }); }
    ox.push(rawX[i]); oc.forEach(function(c, q) { if (cols[q].length) c.push(cols[q][i]); });
  });
  return { rawX: ox, cols: oc, warn: '' };
}`;

/* Shared today helper — needs PERIOD_JS. Injected into the charts that can open centered on today and into Grid Table. No backslashes. */
var TODAY_JS = `/* ── Today ───────────────────────────────────────────────────────
   Running number (the kind periodParse uses) of the period that contains today; index of that period (or the nearest) in a list of labels. */
function periodNow(kind) {
  var d = new Date(), D = 86400000, y = d.getFullYear(), mo = d.getMonth(), days = Math.floor(Date.UTC(y, mo, d.getDate()) / D);
  return kind === 'd' ? days : kind === 'w' ? Math.floor((days - 4) / 7) : kind === 'm' ? y * 12 + mo : kind === 'q' ? y * 4 + Math.floor(mo / 3) : y;
}
/* -1 = the labels are not periods of one kind */
function periodTodayIndex(labels) {
  var kind = '', best = -1, bd = Infinity, now = 0;
  for (var i = 0; i < labels.length; i++) {
    var p = periodParse(String(labels[i]).trim());
    if (!p) continue;
    if (!kind) { kind = p.kind; now = periodNow(kind); }
    if (p.kind !== kind) return -1;
    var dist = Math.abs(p.no - now);
    if (dist < bd) { bd = dist; best = i; }
  }
  return best;
}`;

var ELEMENTS = [

// ══════════════════════════════════════════════════════════════
// 1. KPI BOX
// ══════════════════════════════════════════════════════════════
{
  id: 'kpi-box',
  name: 'KPI Box',
  hasPreview: true,
  description: 'KPI card with a bar or line sparkline, trend indicator (▲/▼) and info popup window. Data from separator-joined concats OR straight from a grid on the page (page selectors work).',
  groups: [
    { name: 'Basic', open: true, fields: [
      { key: 'title',          label: 'Title',                     type: 'text',    default: 'Overall Index' },
      { key: 'valueDecimals',  label: 'Value decimal places',      type: 'number',  default: 1, min: 0, max: 4 },
      { key: 'valueIsPercent', label: 'Value is ratio (×100, append %)', type: 'boolean', default: false },
      { key: 'thousandSep',    label: 'Thousands separator (empty = none)', type: 'text', default: '' },
      { key: 'changeDecimals', label: 'Change % decimal places',   type: 'number',  default: 1, min: 0, max: 4 },
      { key: 'separator',      label: 'Data separator (MSTR concat)', type: 'text', default: ';' },
      { key: 'helpId',         label: 'Help Overlay ID (leave empty to skip)', type: 'text', default: '' },
    ]},
    { name: 'Data source', open: true, fields: [
      { key: 'dataSource',     label: 'Read data from',            type: 'select',  default: 'concat', options: [{v:'concat',l:'MSTR concat metrics (spans below)'},{v:'grid',l:'Grid visualization on the page'}] },
      { key: 'gridName',       label: 'Grid: title (aria-label)',  type: 'text',    default: 'Visualization 1' },
      { key: 'gridColumn',     label: 'Grid: value column (header name; empty = 1st metric column)', type: 'text', default: '' },
      { key: 'gridRowAttr',    label: 'Grid: use only rows where this attribute column (header; empty = all rows) …', type: 'text', default: '' },
      { key: 'gridRowValue',   label: '… has this value, e.g. Netflix (a period present only with other values counts as 0)', type: 'text', default: '' },
      { key: 'gridTotalLabel', label: 'Grid: skip rows labelled (Total row; empty = keep all)', type: 'text', default: 'Total' },
      { key: 'gridEmptyZero',  label: 'Grid: empty cells count as 0', type: 'boolean', default: true },
      { key: 'gridHide',       label: 'Grid: hide it (stays on the page as data source)', type: 'boolean', default: false },
    ]},
    { name: 'Title & value look', open: false, fields: [
      { key: 'markerStyle',    label: 'Color marker before title', type: 'select',  default: 'none', options: [{v:'none',l:'None'},{v:'square',l:'Square'},{v:'dot',l:'Dot'}] },
      { key: 'markerColor',    label: 'Marker color',              type: 'color',   default: '#FF7F27' },
      { key: 'titleColor',     label: 'Title color',               type: 'color',   default: '#919FB4' },
      { key: 'titleFontSize',  label: 'Title font size (px)',      type: 'number',  default: 11, min: 8, max: 24 },
      { key: 'valueColor',     label: 'Value color',               type: 'color',   default: '#F4F4F4' },
      { key: 'valueFontSize',  label: 'Value font size (px)',      type: 'number',  default: 34, min: 14, max: 80 },
      { key: 'bgColor',        label: 'Background',                type: 'color',   default: '#16161E' },
      { key: 'bgTransparent',  label: 'Transparent background',    type: 'boolean', default: false },
      { key: 'borderShow',     label: 'Show border',               type: 'boolean', default: true },
      { key: 'borderColor',    label: 'Border color',              type: 'color',   default: '#393D52' },
      { key: 'hoverGlow',      label: 'Glow around the card on hover', type: 'boolean', default: true },
    ]},
    { name: 'Change', open: true, fields: [
      { key: 'changeMode',     label: 'Show change as',            type: 'select',  default: 'percent', options: [{v:'percent',l:'Percent (+3.1%)'},{v:'abs',l:'Difference (+13)'},{v:'none',l:'Do not show'}] },
      { key: 'changeLag',      label: 'Compare with how many points back', type: 'number', default: 1, min: 1, max: 400 },
      { key: 'changeArrow',    label: 'Show arrow ▲ / ▼',          type: 'boolean', default: true },
      { key: 'changePosition', label: 'Position',                  type: 'select',  default: 'next', options: [{v:'next',l:'Next to the value'},{v:'right',l:'Right edge'}] },
      { key: 'changeColoring', label: 'Change color',              type: 'select',  default: 'direction', options: [{v:'direction',l:'By direction (up / down)'},{v:'single',l:'One color'}] },
      { key: 'changeColor',    label: 'One color',                 type: 'color',   default: '#DEDEDE' },
      { key: 'extraText',      label: 'Text before the change, e.g. share — text, {[MSTR field]} or [[Grid column]]; empty = none', type: 'text', default: '' },
      { key: 'extraColor',     label: 'Text before the change: color', type: 'color', default: '#A0A0A0' },
    ]},
    { name: 'Info icon', open: true, fields: [
      { key: 'infoShow',       label: 'Show info icon (ⓘ)',        type: 'boolean', default: true },
      { key: 'infoPosition',   label: 'Icon position',             type: 'select',  default: 'top-right', options: [{v:'top-right',l:'Top right'},{v:'bottom-left',l:'Bottom left (status row)'}] },
    ]},
    { name: 'Status row', open: true, fields: [
      { key: 'statusShow',     label: 'Show status row',           type: 'boolean', default: false },
      { key: 'statusTextShow', label: 'Show status text',          type: 'boolean', default: true },
    ]},
    { name: 'Category icon', open: true, fields: [
      { key: 'iconShow',       label: 'Show category icon',        type: 'boolean', default: true },
      { key: 'iconSvg',        label: 'Icon SVG (use currentColor)', type: 'svg-input', default: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960" width="100%" height="100%" fill="currentColor"><path d="M120-425v-355q0-24 18-42t42-18h270v415H120Zm270-60Zm120-355h270q24 0 42 18t18 42v185H510v-245Zm0 720v-415h330v355q0 24-18 42t-42 18H510ZM120-365h330v245H180q-24 0-42-18t-18-42v-185Zm270 60Zm180-350Zm0 180Zm-390-10h210v-295H180v295Zm390-170h210v-125H570v125Zm0 180v295h210v-295H570ZM180-305v125h210v-125H180Z"/></svg>' },
    ]},
    { name: 'Sparkline', open: true, fields: [
      { key: 'chartType',       label: 'Chart type',               type: 'select', default: 'bars', options: [{v:'bars',l:'Bars'},{v:'line',l:'Line'}] },
      { key: 'lineColor',       label: 'Line: color',              type: 'color',  default: '#FF7F27' },
      { key: 'lineWidth',       label: 'Line: width (px)',         type: 'number', default: 2.5, min: 1, max: 8, step: 0.5 },
      { key: 'smooth',          label: 'Line: smooth curve',       type: 'boolean', default: true },
      { key: 'lineGlow',        label: 'Line: glow',               type: 'boolean', default: true },
      { key: 'areaFill',        label: 'Line: gradient area below', type: 'boolean', default: false },
      { key: 'lineFromZero',    label: 'Line: scale starts at 0 (off = lowest value)', type: 'boolean', default: false },
      { key: 'barColorDefault', label: 'Default bar color',        type: 'color',  default: '#3E112F' },
      { key: 'barColorLast',    label: 'Last bar color',           type: 'color',  default: '#E20074' },
      { key: 'barRadius',       label: 'Bar corner radius (px)',   type: 'number', default: 1, min: 0, max: 10 },
      { key: 'barGap',          label: 'Gap between bars (px)',    type: 'number', default: 3, min: 0, max: 20 },
    ]},
    { name: 'Info popup', open: false, fields: [
      { key: 'popupTitle',      label: 'Popup title',              type: 'text',    default: 'OVERALL INDEX' },
      { key: 'popupTitleColor', label: 'Title color',              type: 'color',   default: '#FAD47F' },
      { key: 'popupTitleIcon',  label: 'Title icon (emoji)',       type: 'text',    default: '' },
      { key: 'popupWidth',      label: 'Popup width',              type: 'text',    default: '400px' },
      { key: 'popupBodyHtml',   label: 'Body HTML',                type: 'textarea',default: 'Combining <strong>width of engagement</strong> (50%), <strong>depth of engagement</strong> (25%) and <strong>retention</strong> (25%) weighted scores.<br><br>Scaled to 100 = baseline; higher values indicate better performance.' },
      { key: 'popupBodyColor',  label: 'Body text color',          type: 'color',   default: '#DEDEDE' },
      { key: 'popupDivider',    label: 'Show section divider',     type: 'boolean', default: false },
      { key: 'popupSectionShow',label: 'Show secondary section',   type: 'boolean', default: false },
      { key: 'popupSectionTitle',label:'Secondary section title',  type: 'text',    default: 'Reason for actual status' },
      { key: 'popupSectionTitleColor',label:'Secondary title color',type:'color',   default: '#C9A227' },
      { key: 'popupLinkShow',   label: 'Show detail link',         type: 'boolean', default: true },
      { key: 'popupLinkText',   label: 'Link text',                type: 'text',    default: 'Detail View →' },
      { key: 'popupLinkTooltip',label: 'Link tooltip',             type: 'text',    default: 'See detail KPI behind the Overall Index' },
      { key: 'popupLinkTarget', label: 'MSTR hasLink element text',type: 'text',    default: 'Link - Overall Index - Linear TV' },
      { key: 'popupLinkColor',  label: 'Link color',               type: 'color',   default: '#4a9ebb' },
      { key: 'popupLinkHoverColor',label:'Link hover color',       type: 'color',   default: '#7ec8e3' },
    ]},
  ],
  mstrVars: [
    { key: 'yData',      label: 'Metric values — Y-axis (separator-joined numbers)',  default: 'Overall Service Health Index Concat - Linear TV, Is Last Twenty Complete', fakeValue: '72;75;73;78;80;82;79;84;86;88;85;90' },
    { key: 'xData',      label: 'Time labels — X-axis (separator-joined strings)',    default: 'Timeinterval Concat - Is Complete',                                        fakeValue: 'W1;W2;W3;W4;W5;W6;W7;W8;W9;W10;W11;W12' },
    { key: 'statusData', label: 'Status text (shown in status row and popup section)', default: 'Overall Service Health Index Info - Linear TV, Is Last Complete',         fakeValue: 'Service performing above baseline.' },
  ],
  generateCode(c, v) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style id="style-INSTANCE">
/* ═══════════════════════════════════════════════════════════════
   KPI BOX — MicroStrategy HTML Container
   Styles are scoped via INSTANCE placeholder (replaced at runtime).
   ═══════════════════════════════════════════════════════════════ */
.kpi-card-INSTANCE {
border-radius: 8px;
padding: 12px 14px 10px 14px;
font-family: Tahoma, Arial, sans-serif;
color: #fff;
position: absolute;
top: 5px; left: 5px; right: 5px; bottom: 5px;
width: auto; height: auto;
box-sizing: border-box;
display: flex; flex-direction: column;
overflow: hidden; min-height: 0;
transition: box-shadow 0.3s ease;
}
.kpi-hover-INSTANCE:hover { box-shadow: 0 0 14px 3px rgba(255,255,255,0.18); }
.kpi-header-INSTANCE { display:flex; align-items:center; justify-content:space-between; margin-bottom:4px; flex-shrink:0; }
.kpi-title-INSTANCE { letter-spacing:1.2px; text-transform:uppercase; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.kpi-cat-icon-INSTANCE { width:24px; height:24px; flex-shrink:0; color:#919FB4; display:flex; align-items:center; justify-content:center; opacity:0.7; }
.kpi-value-row-INSTANCE { display:flex; align-items:baseline; gap:10px; margin-bottom:10px; flex-shrink:0; }
.kpi-value-INSTANCE { white-space:nowrap; font-weight:bold; line-height:1.1; }
.kpi-side-INSTANCE { font-size:13px; white-space:nowrap; }
.kpi-side-right-INSTANCE { margin-left:auto; }
.kpi-marker-INSTANCE { width:0.95em; height:0.95em; flex-shrink:0; margin-right:8px; }
.kpi-warn-INSTANCE { font-size:11px; color:#D9A441; line-height:1.3; overflow-wrap:anywhere; flex-shrink:0; }
.kpi-change-INSTANCE { font-weight:600; }
.kpi-change-pos-INSTANCE { color:#0A769C; }
.kpi-change-neg-INSTANCE { color:#666699; }
.kpi-change-flat-INSTANCE { color:#8A9BB0; }
.kpi-sparkline-INSTANCE { flex:1; min-height:0; position:relative; margin:0 10px; overflow:hidden; }
.kpi-spark-tip-INSTANCE { position:fixed; background:#151E2B; border:1px solid rgba(74,158,191,0.3); border-radius:5px; padding:5px 9px; font-family:Tahoma,Arial,sans-serif; font-size:11px; color:#DEDEDE; white-space:nowrap; pointer-events:none; opacity:0; transition:opacity 0.15s ease; z-index:10000; box-shadow:0 4px 12px rgba(0,0,0,0.4); }
.kpi-spark-tip-val-INSTANCE { font-weight:bold; color:#FFFFFF; }
.kpi-spark-tip-lbl-INSTANCE { color:#8A9BB0; margin-right:6px; }
.kpi-status-row-INSTANCE { display:flex; align-items:center; gap:8px; margin:0 10px; padding-top:6px; flex-shrink:0; }
.kpi-divider-INSTANCE { border-top:1px solid rgba(255,255,255,0.08); margin-top:6px; flex-shrink:0; }
.kpi-status-text-INSTANCE { font-size:11px; color:#919FB4; line-height:1.3; flex:1; }
.kpi-info-btn-INSTANCE { width:18px; height:18px; border-radius:50%; background:transparent; color:#A7C4E5; cursor:pointer; display:flex; align-items:center; justify-content:center; transition:color 0.2s ease,box-shadow 0.2s ease; user-select:none; padding:0; box-sizing:border-box; flex-shrink:0; }
.kpi-info-btn-INSTANCE:hover { color:#D0E6F7; box-shadow:0 0 8px 2px rgba(74,158,187,0.45); }
.kpi-info-btn-INSTANCE.kpi-info-active-INSTANCE { color:#7EB3D8; box-shadow:0 0 8px 2px rgba(36,219,201,0.45); }
</style>
</head>
<body>
<!-- [INPUT][DATA] Metric — Y-axis sparkline values (separator-joined numbers), e.g. "72;75;80" -->
<span id="mstr-data-y-INSTANCE" style="display:none">{[${v.yData}]}</span>
<!-- [INPUT][DATA] Attribute — X-axis time labels (separator-joined strings), e.g. "W1;W2;W3" -->
<span id="mstr-data-x-INSTANCE" style="display:none">{[${v.xData}]}</span>
<!-- [INPUT][DATA] Metric or Attribute — status/reason text shown in status row and popup section -->
<span id="mstr-data-status-INSTANCE" style="display:none">{[${v.statusData}]}</span>
<!-- [INPUT] Text before the change — plain text, MSTR field or [[Grid column]] -->
<span id="mstr-data-extra-INSTANCE" style="display:none">${c.extraText}</span>
<div id="kpi-root-INSTANCE"></div>
<script>
(function() {
/* ═══════════════════════════════════════════════════════════════
   CONFIGURATION — edit values below
   ═══════════════════════════════════════════════════════════════ */
var CONFIG = {
  title:          ${JSON.stringify(c.title)},
  valueDecimals:  ${c.valueDecimals},
  valueIsPercent: ${c.valueIsPercent},   // true = multiply by 100 and append %
  thousandSep:    ${JSON.stringify(c.thousandSep)},   // "" = none, " " = space, "," etc.
  changeDecimals: ${c.changeDecimals},
  separator:      ${JSON.stringify(c.separator)},
  dataSource:     ${JSON.stringify(c.dataSource)},   // 'concat' | 'grid'
  gridName:       ${JSON.stringify(c.gridName)},
  gridColumn:     ${JSON.stringify(c.gridColumn)},
  gridRowAttr:    ${JSON.stringify(c.gridRowAttr)},
  gridRowValue:   ${JSON.stringify(c.gridRowValue)},
  gridTotalLabel: ${JSON.stringify(c.gridTotalLabel)},
  gridEmptyZero:  ${c.gridEmptyZero},
  gridHide:       ${c.gridHide},
  markerStyle:    ${JSON.stringify(c.markerStyle)},   // 'none' | 'square' | 'dot'
  markerColor:    ${JSON.stringify(c.markerColor)},
  titleColor:     ${JSON.stringify(c.titleColor)},
  titleFontSize:  ${c.titleFontSize},
  valueColor:     ${JSON.stringify(c.valueColor)},
  valueFontSize:  ${c.valueFontSize},
  bgColor:        ${JSON.stringify(c.bgColor)},
  bgTransparent:  ${c.bgTransparent},
  borderShow:     ${c.borderShow},
  borderColor:    ${JSON.stringify(c.borderColor)},
  hoverGlow:      ${c.hoverGlow},   // glow around the card on mouse-over
  changeMode:     ${JSON.stringify(c.changeMode)},   // 'percent' | 'abs' | 'none'
  changeLag:      ${c.changeLag},
  changeArrow:    ${c.changeArrow},
  changePosition: ${JSON.stringify(c.changePosition)},   // 'next' | 'right'
  changeColoring: ${JSON.stringify(c.changeColoring)},   // 'direction' | 'single'
  changeColor:    ${JSON.stringify(c.changeColor)},
  extraColor:     ${JSON.stringify(c.extraColor)},
  chartType:      ${JSON.stringify(c.chartType)},   // 'bars' | 'line'
  lineColor:      ${JSON.stringify(c.lineColor)},
  lineWidth:      ${c.lineWidth},
  smooth:         ${c.smooth},
  lineGlow:       ${c.lineGlow},
  areaFill:       ${c.areaFill},
  lineFromZero:   ${c.lineFromZero},
  iconShow:       ${c.iconShow},
  iconSvg:        ${JSON.stringify(c.iconSvg)},
  barColorDefault: ${JSON.stringify(c.barColorDefault)},
  barColorLast:    ${JSON.stringify(c.barColorLast)},
  barRadius:       ${c.barRadius},
  barGap:          ${c.barGap},
  statusShow:      ${c.statusShow},
  statusTextShow:  ${c.statusTextShow},
  infoShow:        ${c.infoShow},
  infoPosition:    ${JSON.stringify(c.infoPosition)},
popup: {
width: ${JSON.stringify(c.popupWidth)},
titleIcon: ${JSON.stringify(c.popupTitleIcon)},
title: ${JSON.stringify(c.popupTitle)},
titleColor: ${JSON.stringify(c.popupTitleColor)},
titleFont: "Tahoma, Arial, sans-serif",
titleSize: "13px",
bodyHtml: ${JSON.stringify(c.popupBodyHtml)},
bodyFont: "Tahoma, Arial, sans-serif",
bodySize: "12px",
bodyColor: ${JSON.stringify(c.popupBodyColor)},
divider: ${c.popupDivider},
sectionShow: ${c.popupSectionShow},
sectionTitle: ${JSON.stringify(c.popupSectionTitle)},
sectionTitleColor: ${JSON.stringify(c.popupSectionTitleColor)},
sectionTitleSize: "12px",
sectionHtml: '<span style="font-family:monospace;font-size:11px;color:#9AABB8;white-space:pre-wrap;">{VALUE}</span>',
linkShow: ${c.popupLinkShow},
linkText: ${JSON.stringify(c.popupLinkText)},
linkTooltip: ${JSON.stringify(c.popupLinkTooltip)},
linkTargetText: ${JSON.stringify(c.popupLinkTarget)},
linkColor: ${JSON.stringify(c.popupLinkColor)},
linkHoverColor: ${JSON.stringify(c.popupLinkHoverColor)},
},
};
/* ═══════════════════════════════════════════════════════════════ */
var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
var styleEl = document.getElementById('style-INSTANCE');
if (styleEl) { styleEl.id = 'style-' + uid; styleEl.textContent = styleEl.textContent.split('INSTANCE').join(uid); }
['mstr-data-y-INSTANCE','mstr-data-x-INSTANCE','mstr-data-status-INSTANCE','mstr-data-extra-INSTANCE'].forEach(function(id) { var el = document.getElementById(id); if (el) el.id = el.id.split('INSTANCE').join(uid); });
var rootEl = document.getElementById('kpi-root-INSTANCE');
if (rootEl) rootEl.id = 'kpi-root-' + uid;
var rawValues = (document.getElementById('mstr-data-y-' + uid) || {}).textContent || '';
var rawLabels = (document.getElementById('mstr-data-x-' + uid) || {}).textContent || '';
var statusText = (document.getElementById('mstr-data-status-' + uid) || {}).textContent || '';
var extraText = ((document.getElementById('mstr-data-extra-' + uid) || {}).textContent || '').trim();

/* ── Data: concat spans or a grid → { values, labels, rows (grid rows, null = no row), warn } ── */
${GRID_JS}
${PERIOD_JS}
function readConcat() {
  var vals = rawValues.split(CONFIG.separator).map(function(v) { return parseFloat(v.trim()); }).filter(function(v) { return !isNaN(v); });
  var lbls = rawLabels.split(CONFIG.separator).map(function(v) { return v.trim(); }).filter(function(v) { return v.length > 0; });
  return { values: vals, labels: lbls.length > vals.length ? lbls.slice(lbls.length - vals.length) : lbls, rows: [], warn: '' };
}
${NUM_JS}
function gridNum(s) {
  var pct = s.indexOf('%') >= 0;
  s = s.replace(/[\\s\\u00a0%]/g, '').replace(/\\u2212/g, '-').replace(/^\\((.*)\\)$/, '-$1');
  s = numNorm(s);
  if (!/^[-+]?([0-9]+([.][0-9]*)?|[.][0-9]+)$/.test(s)) return NaN;
  return pct && CONFIG.valueIsPercent ? parseFloat(s) / 100 : parseFloat(s);  // "28.1%" is already x100
}
function readGrid() {
  function fail(why) { return { values: [], labels: [], rows: [], warn: why }; }
  var g = mstrGridRead(CONFIG.gridName, CONFIG.gridEmptyZero, CONFIG.gridHide);
  if (!g) {
    if (!window.mstrmojo) return readConcat();  // configurator preview → sample data
    return fail('Grid "' + CONFIG.gridName + '" not found on this page \\u2014 check its title');
  }
  if (!g.rows.length) return fail(g.warn || 'Grid "' + CONFIG.gridName + '" has no rows');
  var idx = CONFIG.gridColumn ? mstrGridCol(g.cols, CONFIG.gridColumn) : 0;
  if (idx < 0) return fail('Column "' + CONFIG.gridColumn + '" not in grid "' + CONFIG.gridName + '" (has: ' + g.cols.join(', ') + ')');
  var ac = g.attrCols || [], li = ac.length - 1, ai = -1, warn = g.warn || '';
  if (CONFIG.gridRowAttr) {
    ai = mstrGridCol(ac, CONFIG.gridRowAttr);
    if (ai < 0) return fail('Attribute "' + CONFIG.gridRowAttr + '" not in grid "' + CONFIG.gridName + '" (has: ' + ac.join(', ') + ')');
    if (li === ai) li--;  // labels = last attribute column other than the filtered one
  }
  var want = String(CONFIG.gridRowValue).trim().toLowerCase(), tot = String(CONFIG.gridTotalLabel || '').trim().toLowerCase();
  var pts = [], seen = {}, hits = 0, dup = '';
  g.rows.forEach(function(r) {
    var lbl = li >= 0 ? r.attrs[li] || '' : '', av = ai >= 0 ? (r.attrs[ai] || '').toLowerCase() : '';
    if (tot && (lbl.toLowerCase() === tot || (ai >= 0 && av === tot && want !== tot))) return;
    var key = 'k' + lbl, pt = seen[key];
    if (!pt) { pt = seen[key] = { x: lbl, p: periodParse(lbl), row: null }; pts.push(pt); }
    if (ai >= 0 && av !== want) return;
    if (pt.row) { dup = lbl; return; }
    pt.row = r; hits++;
  });
  if (!hits) return fail(ai >= 0 ? 'No row with ' + CONFIG.gridRowAttr + ' = "' + CONFIG.gridRowValue + '" in grid "' + CONFIG.gridName + '"' : 'Grid "' + CONFIG.gridName + '" has no data rows');
  if (dup) warn += (warn ? ' | ' : '') + 'More rows for "' + dup + '" \\u2014 only the first one is used; set the row filter';
  /* recognised periods → always oldest to newest, whatever the grid sort is */
  if (pts.every(function(q) { return q.p && q.p.kind === pts[0].p.kind; })) pts.sort(function(a, b) { return a.p.no - b.p.no; });
  var out = { values: [], labels: [], rows: [], cols: g.cols, attrCols: ac, warn: warn };
  pts.forEach(function(q) {
    var v = q.row ? gridNum(q.row.vals[idx]) : 0;
    if (isNaN(v)) return;
    out.values.push(v); out.labels.push(q.x); out.rows.push(q.row);
  });
  if (!out.values.length) out.warn = 'Column "' + g.cols[idx] + '" in grid "' + CONFIG.gridName + '" has no numeric values';
  return out;
}
/* [[Column]] in the text before the change → value from the newest row */
function fillExtra(d) {
  return extraText.replace(/\\[\\[([^\\]]+)\\]\\]/g, function(m, col) {
    col = col.trim();
    if (!d.cols) return window.mstrmojo ? '\\u2014' : col;  // configurator preview: column name
    var row = d.rows[d.rows.length - 1], k = mstrGridCol(d.cols, col);
    if (!row) return '\\u2014';
    if (k >= 0) return row.vals[k];
    k = mstrGridCol(d.attrCols, col);
    return k >= 0 ? row.attrs[k] : '\\u2014';
  });
}
var values = [], labels = [];
function fmtVal(v) {
  if (v === null || v === undefined) return '—';
  var str = (CONFIG.valueIsPercent ? v * 100 : v).toFixed(CONFIG.valueDecimals);
  if (CONFIG.thousandSep) { var parts = str.split('.'); parts[0] = parts[0].replace(/\\B(?=(\\d{3})+(?!\\d))/g, CONFIG.thousandSep); str = parts.join('.'); }
  return str + (CONFIG.valueIsPercent ? '%' : '');
}
var INFO_SVG = '<svg viewBox="0 0 22 22" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><circle cx="11" cy="11" r="10" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="11" cy="7" r="1.2" fill="currentColor"/><rect x="10" y="9.8" width="2" height="6" rx="1" fill="currentColor"/></svg>';
var card = document.createElement('div'); card.className = 'kpi-card-' + uid + (CONFIG.hoverGlow ? ' kpi-hover-' + uid : '');
card.style.background = CONFIG.bgTransparent ? 'transparent' : CONFIG.bgColor;
card.style.border = CONFIG.borderShow ? '1px solid ' + CONFIG.borderColor : 'none';
${c.helpId ? `card.setAttribute('data-help-id', ${JSON.stringify(c.helpId)});` : ''}
var infoBtn = null;
if (CONFIG.infoShow && CONFIG.infoPosition === 'top-right') {
  infoBtn = document.createElement('div'); infoBtn.className = 'kpi-info-btn-' + uid;
  infoBtn.style.cssText = 'position:absolute;top:10px;right:10px;width:20px;height:20px;';
  infoBtn.innerHTML = INFO_SVG; card.appendChild(infoBtn);
}
var header = document.createElement('div'); header.className = 'kpi-header-' + uid;
if (CONFIG.infoShow && CONFIG.infoPosition === 'top-right') header.style.justifyContent = 'flex-start';
if (CONFIG.markerStyle !== 'none') {
  header.style.justifyContent = 'flex-start';
  var marker = document.createElement('span'); marker.className = 'kpi-marker-' + uid;
  marker.style.cssText = 'font-size:' + CONFIG.titleFontSize + 'px;background:' + CONFIG.markerColor + ';border-radius:' + (CONFIG.markerStyle === 'dot' ? '50%' : '3px') + ';';
  header.appendChild(marker);
}
var title = document.createElement('div'); title.className = 'kpi-title-' + uid; title.textContent = CONFIG.title; title.style.fontSize = CONFIG.titleFontSize + 'px'; title.style.color = CONFIG.titleColor; header.appendChild(title);
if (CONFIG.iconShow && CONFIG.iconSvg) {
  var catIcon = document.createElement('div'); catIcon.className = 'kpi-cat-icon-' + uid; catIcon.innerHTML = CONFIG.iconSvg;
  if (CONFIG.infoShow && CONFIG.infoPosition === 'top-right') catIcon.style.cssText = 'margin-left:10px;margin-right:30px;flex-shrink:0;';
  else if (CONFIG.markerStyle !== 'none') catIcon.style.marginLeft = 'auto';
  header.appendChild(catIcon);
}
card.appendChild(header);
var valueRow = document.createElement('div'); valueRow.className = 'kpi-value-row-' + uid;
var valueEl = document.createElement('span'); valueEl.className = 'kpi-value-' + uid; valueEl.style.fontSize = CONFIG.valueFontSize + 'px'; valueEl.style.color = CONFIG.valueColor; valueRow.appendChild(valueEl);
var sideEl = document.createElement('span'); sideEl.className = 'kpi-side-' + uid + (CONFIG.changePosition === 'right' ? ' kpi-side-right-' + uid : ''); valueRow.appendChild(sideEl);
var warnEl = document.createElement('div'); warnEl.className = 'kpi-warn-' + uid; warnEl.style.display = 'none';
card.appendChild(valueRow); card.appendChild(warnEl);
var sparkWrap = document.createElement('div'); sparkWrap.className = 'kpi-sparkline-' + uid; if (CONFIG.chartType === 'line') sparkWrap.style.margin = '0';
var sparkSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); sparkSvg.setAttribute('width','100%'); sparkSvg.setAttribute('height','100%'); sparkSvg.setAttribute('preserveAspectRatio','none'); sparkWrap.appendChild(sparkSvg); card.appendChild(sparkWrap);
if (CONFIG.statusShow) {
  var statusDivider = document.createElement('div'); statusDivider.className = 'kpi-divider-' + uid; card.appendChild(statusDivider);
  var statusRow = document.createElement('div'); statusRow.className = 'kpi-status-row-' + uid;
  if (CONFIG.infoShow && CONFIG.infoPosition === 'bottom-left') {
    infoBtn = document.createElement('div'); infoBtn.className = 'kpi-info-btn-' + uid; infoBtn.innerHTML = INFO_SVG; statusRow.appendChild(infoBtn);
  }
  if (CONFIG.statusTextShow && statusText) { var statusEl = document.createElement('div'); statusEl.className = 'kpi-status-text-' + uid; statusEl.textContent = statusText; statusRow.appendChild(statusEl); }
  card.appendChild(statusRow);
}
rootEl.appendChild(card);
var sparkTip = document.createElement('div'); sparkTip.className = 'kpi-spark-tip-' + uid; document.body.appendChild(sparkTip);
function renderSide(d) {
  var n = values.length, lag = Math.max(1, Math.round(CONFIG.changeLag) || 1);
  var last = n ? values[n - 1] : null, prev = n > lag ? values[n - 1 - lag] : null, diff = null, text = '';
  if (prev !== null && CONFIG.changeMode === 'percent' && prev !== 0) { diff = (last - prev) / Math.abs(prev) * 100; text = diff.toFixed(CONFIG.changeDecimals) + '%'; }
  if (prev !== null && CONFIG.changeMode === 'abs') { diff = last - prev; text = fmtVal(diff); if (CONFIG.valueIsPercent) text = text.replace('%', ' pp'); }
  sideEl.textContent = '';
  var extra = fillExtra(d);
  if (extra) { var ex = document.createElement('span'); ex.textContent = extra + (diff !== null ? ' \\u00b7 ' : ''); ex.style.color = CONFIG.extraColor; ex.style.whiteSpace = 'pre'; sideEl.appendChild(ex); }
  if (diff === null) return;
  var ch = document.createElement('span'); ch.className = 'kpi-change-' + uid + ' ' + (diff > 0 ? 'kpi-change-pos-' : diff < 0 ? 'kpi-change-neg-' : 'kpi-change-flat-') + uid;
  ch.textContent = (CONFIG.changeArrow ? (diff > 0 ? '▲ ' : diff < 0 ? '▼ ' : '■ ') : '') + (diff >= 0 ? '+' : '') + text;
  if (CONFIG.changeColoring === 'single') ch.style.color = CONFIG.changeColor;
  sideEl.appendChild(ch);
}
function linePath(p) {
  var d = 'M' + p[0].x + ',' + p[0].y, k;
  if (!CONFIG.smooth || p.length < 3) { for (k = 1; k < p.length; k++) d += 'L' + p[k].x + ',' + p[k].y; return d; }
  /* monotone cubic (Fritsch–Carlson) — smooth, never overshoots the data */
  var m = [], tg = [], len = p.length;
  for (k = 0; k < len - 1; k++) m[k] = (p[k + 1].y - p[k].y) / (p[k + 1].x - p[k].x);
  tg[0] = m[0]; tg[len - 1] = m[len - 2];
  for (k = 1; k < len - 1; k++) tg[k] = m[k - 1] * m[k] <= 0 ? 0 : (m[k - 1] + m[k]) / 2;
  for (k = 0; k < len - 1; k++) {
    if (m[k] === 0) { tg[k] = 0; tg[k + 1] = 0; continue; }
    var a = tg[k] / m[k], b = tg[k + 1] / m[k], s = a * a + b * b;
    if (s > 9) { var q = 3 / Math.sqrt(s); tg[k] = q * a * m[k]; tg[k + 1] = q * b * m[k]; }
  }
  for (k = 0; k < len - 1; k++) {
    var h = (p[k + 1].x - p[k].x) / 3;
    d += 'C' + (p[k].x + h) + ',' + (p[k].y + tg[k] * h) + ',' + (p[k + 1].x - h) + ',' + (p[k + 1].y - tg[k + 1] * h) + ',' + p[k + 1].x + ',' + p[k + 1].y;
  }
  return d;
}
var w = 200, h = 36, barMeta = [], linePts = [], hoverDot = null;
function drawLine() {
  var lo = Math.min.apply(null, values), hi = Math.max.apply(null, values), n = values.length;
  if (CONFIG.lineFromZero) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
  var padX = CONFIG.lineWidth / 2 + 3, padY = CONFIG.lineWidth / 2 + (CONFIG.lineGlow ? 8 : 4), inW = Math.max(1, w - 2 * padX), inH = Math.max(1, h - 2 * padY);
  linePts = values.map(function(v, i) { return { x: n > 1 ? padX + inW * i / (n - 1) : w / 2, y: hi > lo ? padY + inH * (hi - v) / (hi - lo) : h / 2 }; });
  var col = CONFIG.lineColor, glow = CONFIG.lineGlow ? 'filter:drop-shadow(0 0 5px ' + col + ');' : '', out = '';
  var path = linePath(linePts);
  if (CONFIG.areaFill && n > 1) out += '<defs><linearGradient id="kpi-grad-' + uid + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + col + '" stop-opacity="0.35"/><stop offset="1" stop-color="' + col + '" stop-opacity="0"/></linearGradient></defs><path d="' + path + 'L' + linePts[n - 1].x + ',' + h + 'L' + linePts[0].x + ',' + h + 'Z" fill="url(#kpi-grad-' + uid + ')"/>';
  if (n > 1) out += '<path d="' + path + '" fill="none" stroke="' + col + '" stroke-width="' + CONFIG.lineWidth + '" stroke-linecap="round" stroke-linejoin="round" style="' + glow + '"/>';
  out += '<circle cx="' + linePts[n - 1].x + '" cy="' + linePts[n - 1].y + '" r="' + (CONFIG.lineWidth / 2 + 2) + '" fill="' + col + '" style="' + (n > 1 ? 'opacity:0' : glow) + '"/>';
  out += '<rect x="0" y="0" width="' + w + '" height="' + h + '" fill="transparent"/>';  // hover works anywhere in the chart
  sparkSvg.innerHTML = out;
  hoverDot = n > 1 ? sparkSvg.querySelector('circle') : null;
  linePts.forEach(function(p, i) {
    var left = i ? (linePts[i - 1].x + p.x) / 2 : 0, right = i < n - 1 ? (p.x + linePts[i + 1].x) / 2 : w;
    barMeta.push({ x: left, w: right - left, cx: p.x });
  });
}
function draw() {
  hideTip(); barMeta = []; hoverDot = null; sparkSvg.innerHTML = '';
  if (values.length === 0) return;
  w = sparkWrap.clientWidth || 200; h = sparkWrap.clientHeight || 36;
  sparkSvg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
  if (CONFIG.chartType === 'line') { drawLine(); return; }
  var maxV = Math.max.apply(null, values), range = maxV || 1, slotW = w / values.length, barW = Math.max(2, slotW - CONFIG.barGap), svgContent = '';
  for (var i = 0; i < values.length; i++) {
    var barH = (values[i] / range) * (h - 2) + 2, slotX = i * slotW, x = slotX + (slotW - barW) / 2;
    var fill = i === values.length - 1 ? CONFIG.barColorLast : CONFIG.barColorDefault;
    svgContent += '<rect x="' + x + '" y="' + (h - barH) + '" width="' + barW + '" height="' + barH + '" fill="' + fill + '" rx="' + CONFIG.barRadius + '" style="cursor:pointer"/>';
    barMeta.push({ x: slotX, w: slotW, cx: slotX + slotW / 2 });
  }
  sparkSvg.innerHTML = svgContent;
}
function hideTip() { sparkTip.style.opacity = '0'; activeIdx = -1; if (hoverDot) hoverDot.style.opacity = '0'; }
var activeIdx = -1;
sparkSvg.addEventListener('mousemove', function(e) {
var rect = sparkSvg.getBoundingClientRect(); var scaleX = w / rect.width; var mouseX = (e.clientX - rect.left) * scaleX;
var idx = -1; for (var j = 0; j < barMeta.length; j++) { if (mouseX >= barMeta[j].x && mouseX <= barMeta[j].x + barMeta[j].w) { idx = j; break; } }
if (idx < 0 || idx === activeIdx) return; activeIdx = idx;
if (hoverDot) { hoverDot.setAttribute('cx', linePts[idx].x); hoverDot.setAttribute('cy', linePts[idx].y); hoverDot.style.opacity = '1'; }
var lbl = labels[idx] || ''; var val = fmtVal(values[idx]);
sparkTip.innerHTML = '<span class="kpi-spark-tip-lbl-' + uid + '">' + lbl + '</span><span class="kpi-spark-tip-val-' + uid + '">' + val + '</span>';
sparkTip.style.opacity = '1';
var wrapRect = sparkWrap.getBoundingClientRect(); var barCenterPx = barMeta[idx].cx / scaleX;
var tipW = sparkTip.offsetWidth; var tipH = sparkTip.offsetHeight; var tipLeft = wrapRect.left + barCenterPx - tipW / 2;
if (tipLeft < 4) tipLeft = 4; if (tipLeft + tipW > window.innerWidth - 4) tipLeft = window.innerWidth - tipW - 4;
sparkTip.style.left = tipLeft + 'px'; sparkTip.style.top = (wrapRect.top - tipH - 6) + 'px';
});
sparkSvg.addEventListener('mouseleave', hideTip);

/* ── Load data, re-load when the source grid re-renders (page selector / filter change) ── */
var lastSig = null, rafId = 0;
function schedule() { cancelAnimationFrame(rafId); rafId = requestAnimationFrame(draw); }
function load() {
  var d = CONFIG.dataSource === 'grid' ? readGrid() : readConcat(), sig = JSON.stringify(d);
  if (sig === lastSig) return;
  lastSig = sig;
  values = d.values; labels = d.labels;
  valueEl.textContent = fmtVal(values.length ? values[values.length - 1] : null);
  renderSide(d);
  warnEl.textContent = d.warn; warnEl.style.display = d.warn ? '' : 'none';
  if (d.warn && window.console) console.warn('[KPI Box] ' + d.warn);
  schedule();
}
load();
if (CONFIG.dataSource === 'grid') mstrGridWatch(load, 'kpi-card-' + uid);
if (window.ResizeObserver) new ResizeObserver(schedule).observe(sparkWrap); else window.addEventListener('resize', schedule);
if (CONFIG.infoShow && infoBtn) {
var P = CONFIG.popup;
var popup = document.createElement('div');
popup.style.cssText = 'position:fixed;background:#0f1b2d;border:1px solid #2e3f55;box-shadow:0 6px 24px rgba(0,0,0,0.6);border-radius:8px;padding:14px 16px;width:' + P.width + ';max-width:90vw;white-space:normal;line-height:1.5;pointer-events:auto;z-index:9999;display:none;box-sizing:border-box;';
var popHeader = document.createElement('div'); popHeader.style.cssText = 'display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;gap:8px;';
var titleWrap = document.createElement('div'); titleWrap.style.cssText = 'display:flex;align-items:center;gap:6px;';
if (P.titleIcon) { var iconSpan = document.createElement('span'); iconSpan.textContent = P.titleIcon; iconSpan.style.fontSize = '15px'; titleWrap.appendChild(iconSpan); }
var titleEl = document.createElement('span'); titleEl.textContent = P.title; titleEl.style.cssText = 'font-family:' + P.titleFont + ';font-size:' + P.titleSize + ';font-weight:bold;color:' + P.titleColor + ';letter-spacing:0.03em;'; titleWrap.appendChild(titleEl); popHeader.appendChild(titleWrap);
var closeBtn = document.createElement('span'); closeBtn.textContent = '\u00d7'; closeBtn.style.cssText = 'margin-left:auto;flex-shrink:0;cursor:pointer;font-size:18px;line-height:1;color:#4a6080;padding:0 0 0 8px;transition:color 0.15s ease;'; closeBtn.addEventListener('mouseover', function() { closeBtn.style.color = '#DEDEDE'; }); closeBtn.addEventListener('mouseout', function() { closeBtn.style.color = '#4a6080'; }); closeBtn.addEventListener('click', function(e) { e.stopPropagation(); closePopup(); }); popHeader.appendChild(closeBtn); popup.appendChild(popHeader);
var popBody = document.createElement('div'); popBody.innerHTML = P.bodyHtml; popBody.style.cssText = 'font-family:' + P.bodyFont + ';font-size:' + P.bodySize + ';color:' + P.bodyColor + ';'; popup.appendChild(popBody);
if (P.divider && P.sectionShow) { var div2 = document.createElement('div'); div2.style.cssText = 'border-top:1px solid #2e3f55;margin:12px 0;'; popup.appendChild(div2); var secTitle = document.createElement('div'); secTitle.textContent = P.sectionTitle; secTitle.style.cssText = 'font-family:Tahoma,Arial,sans-serif;font-size:' + P.sectionTitleSize + ';color:' + P.sectionTitleColor + ';font-weight:bold;margin-bottom:6px;'; popup.appendChild(secTitle); var secBody = document.createElement('div'); secBody.innerHTML = P.sectionHtml.replace('{VALUE}', statusText || '\u2014'); popup.appendChild(secBody); }
if (P.linkShow) { var footer = document.createElement('div'); footer.style.cssText = 'margin-top:12px;display:flex;justify-content:flex-end;'; var linkEl = document.createElement('span'); linkEl.textContent = P.linkText; linkEl.style.cssText = 'font-family:Tahoma,Arial,sans-serif;font-size:11px;color:' + P.linkColor + ';white-space:nowrap;cursor:pointer;'; var linkTip = document.createElement('div'); linkTip.textContent = P.linkTooltip; linkTip.style.cssText = 'position:fixed;background:#0f1b2d;border:1px solid #2e3f55;border-radius:4px;padding:5px 9px;font-family:Tahoma,Arial,sans-serif;font-size:11px;color:#9AABB8;pointer-events:none;opacity:0;transition:opacity 0.15s ease;z-index:10000;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.5);'; document.body.appendChild(linkTip); linkEl.addEventListener('mousemove', function(e) { linkTip.style.left = (e.clientX+14)+'px'; linkTip.style.top = (e.clientY+14)+'px'; linkTip.style.opacity = '1'; }); linkEl.addEventListener('mouseleave', function() { linkTip.style.opacity = '0'; linkEl.style.color = P.linkColor; }); linkEl.addEventListener('mouseover', function() { linkEl.style.color = P.linkHoverColor; }); footer.appendChild(linkEl); popup.appendChild(footer); }
document.body.appendChild(popup);
var isOpen = false;
function openPopup() { var rect = infoBtn.getBoundingClientRect(); var popupW = parseInt(P.width); var left = rect.right + 8; if (left + popupW > window.innerWidth - 8) left = rect.left - popupW - 8; popup.style.left = left + 'px'; if (CONFIG.infoPosition === 'top-right') { popup.style.top = (rect.bottom + 8) + 'px'; popup.style.bottom = 'auto'; } else { popup.style.top = 'auto'; popup.style.bottom = (window.innerHeight - rect.top + 8) + 'px'; popup.style.display = 'block'; var popRect = popup.getBoundingClientRect(); if (popRect.top < 8) { popup.style.bottom = 'auto'; popup.style.top = (rect.bottom + 8) + 'px'; } } popup.style.display = 'block'; infoBtn.classList.add('kpi-info-active-' + uid); isOpen = true; }
function closePopup() { popup.style.display = 'none'; infoBtn.classList.remove('kpi-info-active-' + uid); isOpen = false; }
infoBtn.addEventListener('click', function(e) { e.stopPropagation(); isOpen ? closePopup() : openPopup(); });
document.addEventListener('click', function(e) { if (isOpen && !popup.contains(e.target)) closePopup(); });
}
})();
<\/script>
</body>
</html>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 2. BOX WITH HEADER
// ══════════════════════════════════════════════════════════════
{
  id: 'box-with-header',
  name: 'Box with Header',
  hasPreview: true,
  description: 'Container with a styled header bar (can be hidden) and an empty body. The header supports MSTR variables, [[Grid column]] values read from a grid on the page (follow page selectors), and HTML formatting.',
  groups: [
    { name: 'Header — text', open: true, fields: [
      { key: 'headerShow', label: 'Show header', type: 'boolean', default: true },
      { key: 'headline', label: 'Header text (HTML) — {[MSTR field]} or [[Grid column]]', type: 'html-textarea', default: 'Total Platform Users  <b style=\'color:#F4F4F4\'>{[UAA - Total]}</b> | <i>4W Change  <span style=\'color:#F4F4F4\'>{[Uaa 4w Change Pct - Total]}</span></i>' },
      { key: 'helpId',   label: 'Help Overlay ID (leave empty to skip)', type: 'text', default: '' },
    ]},
    { name: 'Header — grid values', open: false, fields: [
      { key: 'gridName', label: 'Grid for [[Column]] values: title (aria-label)', type: 'text',   default: 'DS Customers KPI' },
      { key: 'gridRow',  label: 'Grid: which row',                              type: 'select', default: 'last', options: [{v:'last',l:'Last row (one-row grid, or Total at the bottom)'},{v:'first',l:'First row (Total at the top)'}] },
      { key: 'gridHide', label: 'Grid: hide it (stays on the page as data source)', type: 'boolean', default: false },
    ]},
    { name: 'Header — appearance', open: true, fields: [
      { key: 'headerBgColor',    label: 'Header background color', type: 'color',  default: '#313131' },
      { key: 'headerBgOpacity',  label: 'Header opacity',          type: 'number', default: 1, min: 0, max: 1, step: 0.05 },
      { key: 'headerHeight',     label: 'Header height',           type: 'text',   default: '60px' },
      { key: 'headerFontColor',  label: 'Text color',              type: 'color',  default: '#C8C8C8' },
      { key: 'headerFontFamily', label: 'Font family',             type: 'text',   default: "'Segoe UI', sans-serif" },
      { key: 'headerFontSize',   label: 'Font size',               type: 'text',   default: '30px' },
      { key: 'headerFontWeight', label: 'Font weight',             type: 'number', default: 400, min: 100, max: 900, step: 100 },
      { key: 'headerFontOffset', label: 'Text vertical offset',    type: 'text',   default: '0px' },
    ]},
    { name: 'Body', open: true, fields: [
      { key: 'bodyBgColor',   label: 'Body background color', type: 'color',  default: '#1A1A1A' },
      { key: 'bodyBgOpacity', label: 'Body opacity',          type: 'number', default: 1, min: 0, max: 1, step: 0.05 },
    ]},
    { name: 'Border', open: false, fields: [
      { key: 'borderColor',        label: 'Border color',       type: 'color',  default: '#35383A' },
      { key: 'borderWidth',        label: 'Border width',       type: 'text',   default: '1px' },
      { key: 'borderRadiusPreset', label: 'Corner rounding',    type: 'select', default: 'top-only', options: [{v:'none',l:'None'},{v:'top-only',l:'Top only'},{v:'all',l:'All corners'}] },
      { key: 'borderRadiusSize',   label: 'Corner radius size', type: 'text',   default: '8px' },
    ]},
    { name: 'Header divider', open: false, fields: [
      { key: 'dividerColor',  label: 'Divider color',  type: 'color', default: '#555555' },
      { key: 'dividerWidth',  label: 'Divider width',  type: 'text',  default: '1px' },
      { key: 'dividerHeight', label: 'Divider height', type: 'text',  default: '60%' },
    ]},
  ],
  mstrVars: [],
  generateCode(c) {
    /* sizes typed as a bare number ("90") would be invalid CSS → add the unit */
    function unit(v, u) { v = String(v).trim(); return /^-?[0-9]+([.][0-9]+)?$/.test(v) ? v + (u || 'px') : v; }
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>MSTR Container</title>
  <style id="mstr-config-INSTANCE">
    /* ═══════════════════════════════════════════════════════════════
       CONFIGURATION — edit CSS variables below to customise appearance.
       For headline text, edit the data-headline attribute on the div
       in the HTML body below.
       Use "|" in data-headline to insert a vertical divider.
       Standard HTML tags are supported; use single quotes inside.
       [[Column name]] in data-headline = value of that column in the grid
       named in GRID below (MSTR formatting kept; follows page selectors).
       ═══════════════════════════════════════════════════════════════ */
    .mstr-container-INSTANCE {

      /* Header background */
      --header-bg-color:          ${c.headerBgColor};
      --header-bg-opacity:        ${c.headerBgOpacity};      /* 0–1 */

      /* Body background */
      --body-bg-color:            ${c.bodyBgColor};
      --body-bg-opacity:          ${c.bodyBgOpacity};        /* 0–1 */

      /* Border */
      --border-color:             ${c.borderColor};
      --border-width:             ${unit(c.borderWidth)};

      /* Border-radius preset: "none" | "top-only" | "all" */
      --border-radius-preset:     "${c.borderRadiusPreset}";
      --border-radius-size:       ${unit(c.borderRadiusSize)};

      /* Layout */
      --header-height:            ${unit(c.headerHeight)};
      --container-width:          100%;

      /* Header typography */
      --header-font-family:       ${c.headerFontFamily};
      --header-font-size:         ${unit(c.headerFontSize)};
      --header-font-weight:       ${c.headerFontWeight};
      --header-font-offset:       ${unit(c.headerFontOffset)};     /* fine-tune vertical text position */
      --header-font-color:        ${c.headerFontColor};

      /* Header divider — vertical line inserted where "|" appears in data-headline */
      --header-divider-color:     ${c.dividerColor};
      --header-divider-width:     ${unit(c.dividerWidth)};
      --header-divider-height:    ${unit(c.dividerHeight, '%')};        /* relative to header height */

      box-sizing: border-box;
      width: var(--container-width);
      height: 100%;
      display: flex;
      flex-direction: column;
      border: var(--border-width) solid var(--border-color);
      overflow: hidden;
      border-radius: 0;
    }
    .mstr-header-INSTANCE {
      height: var(--header-height);
      display: flex; align-items: center; padding: 0 14px; overflow: hidden;
      background-color: var(--header-bg-color);
    }
    .mstr-title-INSTANCE {
      height: 100%; margin-top: var(--header-font-offset);
      font-size: var(--header-font-size); font-family: var(--header-font-family);
      font-weight: var(--header-font-weight); color: var(--header-font-color);
      letter-spacing: 0.02em; white-space: nowrap; text-overflow: ellipsis;
      display: flex; align-items: center;
    }
    .mstr-part-INSTANCE { white-space: nowrap; }
    .mstr-divider-INSTANCE {
      display: inline-block; width: var(--header-divider-width);
      height: var(--header-divider-height); background-color: var(--header-divider-color);
      margin: 0 14px; flex-shrink: 0; vertical-align: middle;
    }
    .mstr-body-INSTANCE { flex: 1; box-sizing: border-box; background-color: rgba(255,255,255,0.10); }
  </style>
</head>
<body>
  <!-- [INPUT][DATA] Headline text — MSTR {[Variable]} tokens are substituted here.
       Use "|" to insert a divider. HTML formatting supported (single quotes only).
       Wrap values in <span data-help-id="..."> to target them from Help Overlay. -->
  <div class="mstr-container-INSTANCE"
       data-headline="${c.headline}">
    <div class="mstr-header-INSTANCE"${c.headerShow ? '' : ' style="display:none"'}>
      <div class="mstr-title-INSTANCE"></div>
    </div>
    <div class="mstr-body-INSTANCE"></div>
  </div>
  <script>
    (function () {
      /* ═══ CONFIGURATION ═══ */
      var HEADER_SHOW = ${c.headerShow};   // false = no header bar, the body fills the whole box
      var GRID = {                       // source of [[Column]] values in the headline
        name: ${JSON.stringify(c.gridName)},
        row:  ${JSON.stringify(c.gridRow)},   // 'last' | 'first'
        hide: ${c.gridHide},
      };
      /* ═════════════════════ */
      var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      var styleEl = document.getElementById('mstr-config-INSTANCE');
      styleEl.id  = 'mstr-config-' + uid;
      styleEl.textContent = styleEl.textContent.split('INSTANCE').join(uid);
      document.querySelectorAll('[class*="INSTANCE"]').forEach(function (el) {
        var updated = Array.from(el.classList).map(function (cls) { return cls.split('INSTANCE').join(uid); });
        el.className = updated.join(' ');
      });
      function hexToRgba(hex, opacity) {
        var h = hex.replace('#', ''); var r = parseInt(h.substring(0,2),16); var g = parseInt(h.substring(2,4),16); var b = parseInt(h.substring(4,6),16);
        return 'rgba(' + r + ',' + g + ',' + b + ',' + opacity + ')';
      }
      var container = document.querySelector('.mstr-container-' + uid);
      var header    = container.querySelector('.mstr-header-' + uid);
      ${c.helpId ? `header.setAttribute('data-help-id', ${JSON.stringify(c.helpId)});` : ''}
      var headline  = container.querySelector('.mstr-title-' + uid);
      var body      = container.querySelector('.mstr-body-' + uid);
      var styles    = getComputedStyle(container);
      var str = function (prop) { return styles.getPropertyValue(prop).trim().replace(/^["']|["']$/g, ''); };
      var num = function (prop) { return parseFloat(styles.getPropertyValue(prop).trim()); };
      var rawHeadline = container.getAttribute('data-headline') || '';
      /* MSTR re-indents saved HTML, inserting line breaks into the attribute:
         collapse any whitespace run containing a newline to one space, then keep
         intentional multiple spaces as non-breaking spaces. */
      rawHeadline = rawHeadline.replace(/\\s*[\\r\\n]\\s*/g, ' ')
        .replace(/ {2,}/g, function (m) { return new Array(m.length).join('\\u00a0') + ' '; });
      var dividerSpan = '<span class="mstr-divider-' + uid + '"></span>';
      header.style.display = HEADER_SHOW ? '' : 'none';
${GRID_JS.replace(/^/gm, '      ')}
      /* [[Column]] tokens → value of that column in the grid row (re-read when the grid re-renders) */
      var TOKEN = /\\[\\[([^\\]]+)\\]\\]/g, hasTokens = TOKEN.test(rawHeadline), lastHtml = null;
      function esc(s) { return String(s).split('&').join('&amp;').split('<').join('&lt;').split('>').join('&gt;'); }
      function fill(text) {
        if (!hasTokens) return text;
        var g = mstrGridRead(GRID.name, false, GRID.hide), row = g && g.rows.length ? g.rows[GRID.row === 'first' ? 0 : g.rows.length - 1] : null;
        return text.replace(TOKEN, function (m, col) {
          col = col.trim();
          if (!g) return window.mstrmojo ? '<span title="Grid &quot;' + esc(GRID.name) + '&quot; not found on this page">\u2014</span>'
            : '<span style="border-bottom:1px dotted currentColor" title="Grid value (preview)">' + esc(col) + '</span>';  // configurator preview
          var k = mstrGridCol(g.cols, col);
          if (k < 0 || !row) return '<span title="Column &quot;' + esc(col) + '&quot; not in grid &quot;' + esc(GRID.name) + '&quot;">\u2014</span>';
          return esc(row.vals[k]);
        });
      }
      function renderHeadline() {
        var html = rawHeadline.split('|').map(function (part) {
          return '<span class="mstr-part-' + uid + '">' + fill(part.trim()) + '</span>';
        }).join(dividerSpan);
        if (html !== lastHtml) { lastHtml = html; headline.innerHTML = html; }
      }
      renderHeadline();
      if (hasTokens) mstrGridWatch(renderHeadline, 'mstr-container-' + uid);
      header.style.backgroundColor = hexToRgba(str('--header-bg-color'), num('--header-bg-opacity'));
      body.style.backgroundColor   = hexToRgba(str('--body-bg-color'),   num('--body-bg-opacity'));
      var preset = str('--border-radius-preset'); var radius = str('--border-radius-size');
      if (preset === 'none') { container.style.borderRadius = '0'; }
      else if (preset === 'top-only') { container.style.borderRadius = radius + ' ' + radius + ' 0 0'; header.style.borderRadius = 'calc(' + radius + ' - 1px) calc(' + radius + ' - 1px) 0 0'; }
      else if (preset === 'all') { container.style.borderRadius = radius; header.style.borderRadius = 'calc(' + radius + ' - 1px) calc(' + radius + ' - 1px) 0 0'; }
    })();
  <\/script>
</body>
</html>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 3. TITLE WITH GLOW UP DOT
// ══════════════════════════════════════════════════════════════
{
  id: 'title-glow-dot',
  name: 'Title with Glow Dot',
  hasPreview: true,
  description: 'Label with an optional coloured dot, an optional ⓘ icon in the top-right corner and a hover tooltip (e.g. to explain a text or selector). The dot lights up with a glow effect on mouse-over.',
  groups: [
    { name: 'Basic', open: true, fields: [
      { key: 'text',      label: 'Label text',      type: 'text',    default: 'LINEAR TV' },
      { key: 'dotShow',   label: 'Show dot',        type: 'boolean', default: true },
      { key: 'dotColor',  label: 'Dot color',       type: 'color',   default: '#24DBC9' },
      { key: 'textColor', label: 'Text color',      type: 'color',   default: '#DEDEDE' },
      { key: 'fontSize',  label: 'Font size',       type: 'text',    default: '14px' },
      { key: 'font',      label: 'Font family',     type: 'text',    default: 'Tahoma, Arial, sans-serif' },
      { key: 'align',     label: 'Alignment',       type: 'select',  default: 'right', options: [{v:'left',l:'Left'},{v:'right',l:'Right'}] },
      { key: 'tooltip',   label: 'Show tooltip',    type: 'boolean', default: true },
      { key: 'infoShow',  label: 'Show ⓘ icon (top right of the label)', type: 'boolean', default: false },
      { key: 'infoColor', label: 'ⓘ icon color',    type: 'color',   default: '#919FB4' },
    ]},
    { name: 'Tooltip', open: false, fields: [
      { key: 'tooltipHtml',      label: 'Tooltip body (HTML)', type: 'textarea', default: 'Linear TV users create <strong style="color:#24DBC9;">{VALUE}</strong> of all Total Platform users.' },
      { key: 'tooltipFont',      label: 'Tooltip font',        type: 'text',     default: 'Tahoma, Arial, sans-serif' },
      { key: 'tooltipFontSize',  label: 'Tooltip font size',   type: 'text',     default: '12px' },
      { key: 'tooltipTextColor', label: 'Tooltip text color',  type: 'color',    default: '#b0bec5' },
      { key: 'tooltipWidth',     label: 'Tooltip max width',   type: 'text',     default: '280px' },
    ]},
  ],
  mstrVars: [
    { key: 'metricValue', label: 'Metric value (shown in tooltip as {VALUE})', default: 'UAA - Linear TV %', fakeValue: '34%' },
  ],
  generateCode(c, v) {
    return `<!DOCTYPE html>
<html>
<head>
<style id="style-INSTANCE">
  .root-INSTANCE { display:flex; width:100%; }
  .wrap-INSTANCE { position:relative; display:inline-flex; align-items:center; gap:10px; cursor:default; user-select:none; padding:8px 0 0 10px; }
  .dot-INSTANCE  { flex-shrink:0; border-radius:50%; transition:filter 0.2s ease,box-shadow 0.2s ease; }
  .wrap-INSTANCE:hover .dot-INSTANCE { filter:brightness(1.45); box-shadow:0 0 6px 2px var(--dot-color-INSTANCE); }
  .wrap-INSTANCE:hover .info-INSTANCE { filter:brightness(1.5); }
  .label-INSTANCE { white-space:nowrap; }
</style>
</head>
<body>
<!-- [INPUT][DATA] Metric — percentage value shown in tooltip as {VALUE}, e.g. "34%" -->
<span id="val-metric-INSTANCE" style="display:none">{[${v.metricValue}]}</span>
<div id="root-INSTANCE"></div>
<script>
(function () {
  /* ═══════════════════════════════════════════════════════════════
     CONFIGURATION — edit values below
     ═══════════════════════════════════════════════════════════════ */
  var CONFIG = {
    text:      ${JSON.stringify(c.text)},
    font:      ${JSON.stringify(c.font)},
    fontSize:  ${JSON.stringify(c.fontSize)},
    textColor: ${JSON.stringify(c.textColor)},
    dotColor:  ${JSON.stringify(c.dotColor)},
    align:     ${JSON.stringify(c.align)},
    tooltip:   ${c.tooltip},
    dotShow:   ${c.dotShow},
    infoShow:  ${c.infoShow},
    infoColor: ${JSON.stringify(c.infoColor)},
  };
  var TOOLTIP = {
    html:      ${JSON.stringify(c.tooltipHtml)},  /* {VALUE} is replaced by the metric value */
    font:      ${JSON.stringify(c.tooltipFont)},
    fontSize:  ${JSON.stringify(c.tooltipFontSize)},
    textColor: ${JSON.stringify(c.tooltipTextColor)},
    width:     ${JSON.stringify(c.tooltipWidth)},
  };
  /* ═══════════════════════════════════════════════════════════════ */
  var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  var styleEl = document.getElementById('style-INSTANCE'); styleEl.id = 'style-' + uid; styleEl.textContent = styleEl.textContent.split('INSTANCE').join(uid);
  var valEl = document.getElementById('val-metric-INSTANCE'); valEl.id = 'val-metric-' + uid;
  var rootEl = document.getElementById('root-INSTANCE'); rootEl.id = 'root-' + uid; rootEl.className = 'root-' + uid;
  rootEl.style.justifyContent = CONFIG.align === 'right' ? 'flex-end' : 'flex-start';
  var metricValue = document.getElementById('val-metric-' + uid).textContent.trim();
  var fs = parseFloat(CONFIG.fontSize); var unit = CONFIG.fontSize.replace(/[\\d.]/g, '') || 'px'; var dotSize = (fs * 0.6).toFixed(1) + unit;
  var wrap = document.createElement('div'); wrap.className = 'wrap-' + uid; wrap.style.setProperty('--dot-color-' + uid, CONFIG.dotColor);
  var dot = document.createElement('span'); dot.className = 'dot-' + uid; dot.style.cssText = 'width:' + dotSize + ';height:' + dotSize + ';background-color:' + CONFIG.dotColor + ';';
  var label = document.createElement('span'); label.className = 'label-' + uid; label.textContent = CONFIG.text; label.style.cssText = 'font-family:' + CONFIG.font + ';font-size:' + CONFIG.fontSize + ';color:' + CONFIG.textColor + ';line-height:1;';
  if (CONFIG.dotShow) wrap.appendChild(dot);
  wrap.appendChild(label);
  if (CONFIG.infoShow) {
    var info = document.createElement('span'); info.className = 'info-' + uid; var isz = Math.max(9, fs * 0.75).toFixed(1) + unit;
    info.style.cssText = 'display:inline-flex;align-self:flex-start;margin:-3px 0 0 -4px;width:' + isz + ';height:' + isz + ';color:' + CONFIG.infoColor + ';';
    info.innerHTML = '<svg viewBox="0 0 22 22" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><circle cx="11" cy="11" r="9.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="11" cy="7.2" r="1.5" fill="currentColor"/><rect x="9.8" y="10" width="2.4" height="6" rx="1.1" fill="currentColor"/></svg>';
    wrap.appendChild(info);
  }
  rootEl.appendChild(wrap);
  if (CONFIG.tooltip) {
    var tipHtml = TOOLTIP.html.replace('{VALUE}', metricValue);
    var tip = document.createElement('div');
    tip.style.cssText = 'position:fixed;background:#1a2535;border:1px solid #2e3f55;box-shadow:0 4px 16px rgba(0,0,0,0.45);border-radius:6px;padding:10px 13px;min-width:200px;max-width:' + TOOLTIP.width + ';white-space:normal;line-height:1.5;pointer-events:none;opacity:0;transition:opacity 0.15s ease;z-index:9999;font-family:' + TOOLTIP.font + ';font-size:' + TOOLTIP.fontSize + ';color:' + TOOLTIP.textColor + ';';
    tip.innerHTML = tipHtml; document.body.appendChild(tip);
    wrap.addEventListener('mousemove', function (e) {
      var tw = tip.offsetWidth, th = tip.offsetHeight, ox = 14, oy = 14;
      var px = e.clientX + ox; var py = e.clientY + oy;
      if (px + tw > window.innerWidth)  px = e.clientX - tw - ox;
      if (py + th > window.innerHeight) py = e.clientY - th - oy;
      tip.style.left = px + 'px'; tip.style.top = py + 'px'; tip.style.opacity = '1';
    });
    wrap.addEventListener('mouseleave', function () { tip.style.opacity = '0'; });
  }
})();
<\/script>
</body>
</html>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 4. MGTV LOGO
// ══════════════════════════════════════════════════════════════
{
  id: 'mgtv-logo',
  name: 'MGTV Logo',
  hasPreview: true,
  description: 'Banner with the Deutsche Telekom T logo, a Magenta TV title, and a subtitle. In MSTR, paste only the content inside <body>.',
  groups: [
    { name: 'Text', open: true, fields: [
      { key: 'title',           label: 'Title (uppercase)',    type: 'text',     default: 'MAGENTA TV' },
      { key: 'subtitle',        label: 'Subtitle (HTML)',      type: 'textarea', default: 'Overall Platform<br>Performance' },
      { key: 'titleColor',      label: 'Title color',         type: 'color',    default: '#e20074' },
      { key: 'subtitleColor',   label: 'Subtitle color',      type: 'color',    default: '#5C6B81' },
      { key: 'titleFontSize',   label: 'Title font size',     type: 'text',     default: '20px' },
      { key: 'subtitleFontSize',label: 'Subtitle font size',  type: 'text',     default: '12px' },
    ]},
    { name: 'Logo', open: false, fields: [
      { key: 'logoColor', label: 'Logo T color',      type: 'color', default: '#ffffff' },
      { key: 'logoSize',  label: 'Logo size',         type: 'text',  default: '40px' },
      { key: 'padding',   label: 'Container padding', type: 'text',  default: '12px 18px' },
      { key: 'gap',       label: 'Logo–text gap',     type: 'text',  default: '12px' },
    ]},
  ],
  mstrVars: [],
  generateCode(c) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style>html,body{margin:0;padding:0;height:100%;background:transparent;overflow:hidden;}</style>
<style id="style-INSTANCE">
/* ═══════════════════════════════════════════════════════════════
   MGTV LOGO — MicroStrategy HTML Container
   Edit CONFIG in the <script> block below to customise appearance.
   ═══════════════════════════════════════════════════════════════ */
.header-INSTANCE { display:flex; align-items:center; gap:${c.gap}; background:transparent; padding:${c.padding}; width:100%; box-sizing:border-box; font-family:Tahoma,Geneva,sans-serif; }
.logo-INSTANCE { flex:0 0 ${c.logoSize}; width:${c.logoSize}; height:calc(${c.logoSize} * 1.2); display:flex; align-items:center; justify-content:center; }
.logo-INSTANCE svg { display:block; width:100%; height:100%; }
.text-block-INSTANCE { display:flex; flex-direction:column; gap:0; min-width:0; }
.title-INSTANCE { color:${c.titleColor}; font-size:${c.titleFontSize}; font-weight:700; letter-spacing:2px; line-height:1.2; white-space:nowrap; }
.subtitle-INSTANCE { color:${c.subtitleColor}; font-size:${c.subtitleFontSize}; font-weight:500; letter-spacing:0.3px; line-height:1.35; }
</style>
</head>
<body>
<div class="header-INSTANCE">
  <div class="logo-INSTANCE">
    <svg viewBox="0 0 76.728 91.282" xmlns="http://www.w3.org/2000/svg">
      <g transform="matrix(.2857 0 0 .2857 71.408 28.262)" fill="${c.logoColor}">
        <path d="m-33.599 218.73v-22.192h-15.256c-26.315 0-38.393-15.643-38.393-38.665v-232.6h4.5246c49.283 0 80.582 32.707 80.582 80.797v4.3092h18.745v-107.3h-264.58v107.3h18.745v-4.3092c0-48.09 31.298-80.797 80.582-80.797h4.5246v232.6c0 23.022-12.078 38.665-38.393 38.665h-15.256v22.192z"/>
        <path d="m16.603 111.43h-62.914v-63.129h62.914z"/>
        <path d="m-185.07 111.43h-62.914v-63.129h62.914z"/>
      </g>
    </svg>
  </div>
  <div class="text-block-INSTANCE">
    <div class="title-INSTANCE">${c.title}</div>
    <div class="subtitle-INSTANCE">${c.subtitle}</div>
  </div>
</div>
<script>
(function() {
  var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4);
  var styleEl = document.getElementById('style-INSTANCE');
  if (styleEl) { styleEl.id = 'style-' + uid; styleEl.textContent = styleEl.textContent.split('INSTANCE').join(uid); }
  document.querySelectorAll('[class*="INSTANCE"]').forEach(function(el) { el.className = el.className.split('INSTANCE').join(uid); });
})();
<\/script>
</body>
</html>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 5. INFO ICON POPUP WINDOW
// ══════════════════════════════════════════════════════════════
{
  id: 'info-icon-popup',
  name: 'Info Icon Popup',
  hasPreview: true,
  description: 'Clickable ⓘ icon that opens an information popup with body text, an optional secondary section, and a detail link.',
  groups: [
    { name: 'Icon', open: true, fields: [
      { key: 'iconSize', label: 'Icon size', type: 'text', default: '22px' },
    ]},
    { name: 'Popup', open: true, fields: [
      { key: 'popupWidth',     label: 'Popup width',          type: 'text',    default: '400px' },
      { key: 'titleShow',      label: 'Show title',           type: 'boolean', default: true },
      { key: 'title',          label: 'Title',                type: 'text',    default: 'USER RETENTION' },
      { key: 'titleColor',     label: 'Title color',          type: 'color',   default: '#FAD47F' },
      { key: 'titleIcon',      label: 'Title icon (emoji)',   type: 'text',    default: '' },
      { key: 'bodyHtml',       label: 'Body HTML',            type: 'textarea',default: 'Description of the metric calculation methodology or additional context for the displayed data.' },
      { key: 'bodyColor',      label: 'Body text color',      type: 'color',   default: '#DEDEDE' },
      { key: 'bodySize',       label: 'Body font size',       type: 'text',    default: '12px' },
      { key: 'divider',        label: 'Show divider',         type: 'boolean', default: false },
      { key: 'sectionShow',    label: 'Show secondary section', type: 'boolean', default: false },
      { key: 'sectionTitle',   label: 'Secondary section title', type: 'text', default: 'Reason for actual status' },
      { key: 'sectionTitleColor',label:'Secondary title color', type:'color',  default: '#C9A227' },
      { key: 'linkShow',       label: 'Show detail link',     type: 'boolean', default: false },
      { key: 'linkText',       label: 'Link text',            type: 'text',    default: 'Detail View →' },
      { key: 'linkTooltip',    label: 'Link tooltip',         type: 'text',    default: '' },
      { key: 'linkTarget',     label: 'MSTR hasLink element text', type: 'text', default: '' },
      { key: 'linkColor',      label: 'Link color',           type: 'color',   default: '#4a9ebb' },
      { key: 'linkHoverColor', label: 'Link hover color',     type: 'color',   default: '#7ec8e3' },
    ]},
  ],
  mstrVars: [
    { key: 'reasonValue', label: 'Status/reason text (shown in secondary section)', default: 'Health Status Info Reason - FTV, Linear TV, Is Last Complete', fakeValue: 'Above baseline performance.' },
  ],
  generateCode(c, v) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style id="style-INSTANCE">
  .root-INSTANCE { display:inline-block; position:relative; padding:6px 0 0 6px; }
  .icon-btn-INSTANCE { width:${c.iconSize}; height:${c.iconSize}; border-radius:50%; background:transparent; color:#A7C4E5; cursor:pointer; display:flex; align-items:center; justify-content:center; transition:color 0.2s ease,box-shadow 0.2s ease; user-select:none; padding:0; box-sizing:border-box; }
  .icon-btn-INSTANCE:hover { color:#D0E6F7; box-shadow:0 0 8px 2px rgba(167,196,229,0.5); border-radius:50%; }
  .icon-btn-INSTANCE.active-INSTANCE { color:#7EB3D8; box-shadow:0 0 8px 2px rgba(36,219,201,0.45); border-radius:50%; }
</style>
</head>
<body>
<!-- [INPUT][DATA] Attribute — single string shown in the secondary section, e.g. "Above baseline performance." -->
<span id="val-reason-INSTANCE" style="display:none">{[${v.reasonValue}]}</span>
<div id="root-INSTANCE"></div>
<script>
(function () {
  /* ═══════════════════════════════════════════════════════════════
     CONFIGURATION — edit values below
     ═══════════════════════════════════════════════════════════════ */
  var CONFIG = { size: ${JSON.stringify(c.iconSize)} };
  var POPUP = {
    width: ${JSON.stringify(c.popupWidth)},
    titleShow: ${c.titleShow}, titleIcon: ${JSON.stringify(c.titleIcon)}, title: ${JSON.stringify(c.title)},
    titleColor: ${JSON.stringify(c.titleColor)}, titleFont: "Tahoma, Arial, sans-serif", titleSize: "13px",
    bodyHtml: ${JSON.stringify(c.bodyHtml)}, bodyFont: "Tahoma, Arial, sans-serif",
    bodySize: ${JSON.stringify(c.bodySize)}, bodyColor: ${JSON.stringify(c.bodyColor)},
    divider: ${c.divider}, sectionShow: ${c.sectionShow},
    sectionTitle: ${JSON.stringify(c.sectionTitle)}, sectionTitleColor: ${JSON.stringify(c.sectionTitleColor)}, sectionTitleSize: "12px",
    sectionHtml: '<span style="font-family:monospace;font-size:11px;color:#9AABB8;white-space:pre-wrap;">{VALUE}</span>',
    linkShow: ${c.linkShow}, linkText: ${JSON.stringify(c.linkText)}, linkTooltip: ${JSON.stringify(c.linkTooltip)},
    linkTargetText: ${JSON.stringify(c.linkTarget)},  /* exact innerText of the hidden MSTR hasLink element */
    linkColor: ${JSON.stringify(c.linkColor)}, linkHoverColor: ${JSON.stringify(c.linkHoverColor)},
  };
  /* ═══════════════════════════════════════════════════════════════ */
  var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  var styleEl = document.getElementById('style-INSTANCE'); styleEl.id = 'style-' + uid; styleEl.textContent = styleEl.textContent.split('INSTANCE').join(uid);
  var valSpan = document.getElementById('val-reason-INSTANCE'); valSpan.id = 'val-reason-' + uid;
  var rootEl = document.getElementById('root-INSTANCE'); rootEl.id = 'root-' + uid;
  var reasonValue = document.getElementById('val-reason-' + uid).textContent.trim();
  var btn = document.createElement('div'); btn.className = 'icon-btn-' + uid; btn.style.width = CONFIG.size; btn.style.height = CONFIG.size; btn.style.margin = '6px 0 0 6px';
  btn.innerHTML = '<svg viewBox="0 0 22 22" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><circle cx="11" cy="11" r="9.5" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="11" cy="7.2" r="1.4" fill="currentColor"/><rect x="9.8" y="10.0" width="2.4" height="5.8" rx="1.1" fill="currentColor"/></svg>';
  rootEl.appendChild(btn);
  var popup = document.createElement('div');
  popup.style.cssText = 'position:fixed;background:#0f1b2d;border:1px solid #2e3f55;box-shadow:0 6px 24px rgba(0,0,0,0.6);border-radius:8px;padding:14px 16px;width:' + POPUP.width + ';max-width:90vw;white-space:normal;line-height:1.5;pointer-events:auto;z-index:9999;display:none;box-sizing:border-box;';
  if (POPUP.titleShow) {
    var header = document.createElement('div'); header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;gap:8px;';
    var titleWrap = document.createElement('div'); titleWrap.style.cssText = 'display:flex;align-items:center;gap:6px;';
    if (POPUP.titleIcon) { var iconSpan = document.createElement('span'); iconSpan.textContent = POPUP.titleIcon; iconSpan.style.fontSize = '15px'; titleWrap.appendChild(iconSpan); }
    var titleEl = document.createElement('span'); titleEl.textContent = POPUP.title; titleEl.style.cssText = 'font-family:' + POPUP.titleFont + ';font-size:' + POPUP.titleSize + ';font-weight:bold;color:' + POPUP.titleColor + ';letter-spacing:0.03em;'; titleWrap.appendChild(titleEl); header.appendChild(titleWrap); popup.appendChild(header);
  }
  var closeBtn = document.createElement('div'); closeBtn.textContent = '\u00d7'; closeBtn.style.cssText = 'position:absolute;top:10px;right:12px;cursor:pointer;font-size:18px;line-height:1;color:#4a6080;transition:color 0.15s ease;'; closeBtn.addEventListener('mouseover', function () { closeBtn.style.color = '#DEDEDE'; }); closeBtn.addEventListener('mouseout', function () { closeBtn.style.color = '#4a6080'; }); closeBtn.addEventListener('click', function (e) { e.stopPropagation(); closePopup(); }); popup.appendChild(closeBtn);
  var body = document.createElement('div'); body.innerHTML = POPUP.bodyHtml; body.style.cssText = 'font-family:' + POPUP.bodyFont + ';font-size:' + POPUP.bodySize + ';color:' + POPUP.bodyColor + ';'; popup.appendChild(body);
  if (POPUP.divider && POPUP.sectionShow) { var divEl = document.createElement('div'); divEl.style.cssText = 'border-top:1px solid #2e3f55;margin:12px 0;'; popup.appendChild(divEl); var secTitle = document.createElement('div'); secTitle.textContent = POPUP.sectionTitle; secTitle.style.cssText = 'font-family:Tahoma,Arial,sans-serif;font-size:' + POPUP.sectionTitleSize + ';color:' + POPUP.sectionTitleColor + ';font-weight:bold;margin-bottom:6px;'; popup.appendChild(secTitle); var secBody = document.createElement('div'); secBody.innerHTML = POPUP.sectionHtml.replace('{VALUE}', reasonValue || '\u2014'); popup.appendChild(secBody); }
  if (POPUP.linkShow) { var footer = document.createElement('div'); footer.style.cssText = 'margin-top:12px;display:flex;justify-content:flex-end;'; var link = document.createElement('span'); link.textContent = POPUP.linkText; link.style.cssText = 'font-family:Tahoma,Arial,sans-serif;font-size:11px;color:' + POPUP.linkColor + ';white-space:nowrap;cursor:pointer;'; link.addEventListener('mouseover', function () { link.style.color = POPUP.linkHoverColor; }); link.addEventListener('mouseleave', function () { link.style.color = POPUP.linkColor; }); footer.appendChild(link); popup.appendChild(footer); }
  document.body.appendChild(popup);
  var isOpen = false;
  function openPopup() { var rect = btn.getBoundingClientRect(); var popupW = parseInt(POPUP.width); var left = rect.right + 8; if (left + popupW > window.innerWidth - 8) left = rect.left - popupW - 8; var top = rect.top; if (top + 300 > window.innerHeight - 8) top = window.innerHeight - 310; popup.style.left = left + 'px'; popup.style.top = top + 'px'; popup.style.display = 'block'; btn.classList.add('active-' + uid); isOpen = true; }
  function closePopup() { popup.style.display = 'none'; btn.classList.remove('active-' + uid); isOpen = false; }
  btn.addEventListener('click', function (e) { e.stopPropagation(); isOpen ? closePopup() : openPopup(); });
  document.addEventListener('click', function (e) { if (isOpen && !popup.contains(e.target)) closePopup(); });
})();
<\/script>
</body>
</html>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 6. TIME INTERVAL SELECTOR
// ══════════════════════════════════════════════════════════════
{
  id: 'time-interval-selector',
  name: 'Time Interval Selector',
  hasPreview: true,
  description: 'Row of buttons for selecting a time interval. Each click drives hidden MSTR selectors (Is 1w, Is 1m, …).',
  groups: [
    { name: 'Buttons', open: true, fields: [
      { key: 'buttons', label: 'Buttons', type: 'array-panels',
        default: [
          { label: 'All',  selector: '' },
          { label: '1W',   selector: 'Is 1w' },
          { label: '1M',   selector: 'Is 1m' },
          { label: '3M',   selector: 'Is 3m' },
          { label: 'YTD',  selector: 'Is Ytd' },
          { label: '1Y',   selector: 'Is 1y' },
        ],
        col1: 'Label', col2: 'MSTR selector name (empty = All)',
      },
      { key: 'defaultLabel',  label: 'Default active',     type: 'text', default: 'All' },
      { key: 'storageKey',    label: 'localStorage key',   type: 'text', default: 'mstr_timesel_value' },
    ]},
    { name: 'Appearance', open: true, fields: [
      { key: 'activeColor',   label: 'Active color',   type: 'color', default: '#e20074' },
      { key: 'inactiveColor', label: 'Inactive color', type: 'color', default: '#999999' },
      { key: 'hoverColor',    label: 'Hover color',    type: 'color', default: '#ffffff' },
      { key: 'fontSize',      label: 'Font size',      type: 'text',  default: '12px' },
      { key: 'fontFamily',    label: 'Font family',    type: 'text',  default: 'Arial, sans-serif' },
      { key: 'gap',           label: 'Gap between buttons', type: 'text', default: '16px' },
    ]},
  ],
  mstrVars: [],
  generateCode(c) {
    const btns = c.buttons || [];
    const allSelectors = btns.filter(b => b.selector).map(b => JSON.stringify(b.selector));
    const btnsDef = btns.map(b => `    { label: ${JSON.stringify(b.label)}, selector: ${b.selector ? JSON.stringify(b.selector) : 'null'} }`).join(',\n');
    return `<div id="ts-root-INSTANCE">
  <div class="ts-wrap-INSTANCE" id="ts-buttons-INSTANCE"></div>
</div>
<script>
(function() {
  /* ═══════════════════════════════════════════════════════════════
     CONFIGURATION — edit values below
     ═══════════════════════════════════════════════════════════════ */
  /* [INPUT] Button definitions — label: displayed text; selector: MSTR attribute value (empty/null = All) */
  var BUTTONS = [
${btnsDef}
  ];
  /* [INPUT] All non-All selector values — used to reset filters when "All" is selected */
  var ALL_SELECTORS    = [${allSelectors.join(', ')}];
  /* [INPUT] Label of button active on first load */
  var DEFAULT_LABEL    = ${JSON.stringify(c.defaultLabel)};
  var STORAGE_KEY      = ${JSON.stringify(c.storageKey)};
  var INIT_DELAY_MS    = 1500;
  var WAIT_POLL_MS     = 300;
  var WAIT_TIMEOUT_MS  = 10000;
  /* ═══════════════════════════════════════════════════════════════ */
  var busy = false;
  var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  var styleEl = document.createElement('style'); styleEl.id = 'ts-style-' + uid; styleEl.textContent = ['.ts-wrap-' + uid + '{display:flex;align-items:center;justify-content:flex-end;gap:${c.gap};padding:4px 0;font-family:${c.fontFamily};font-size:${c.fontSize};}', '.ts-btn-' + uid + '{padding:4px 2px 6px;border:none;border-bottom:2px solid transparent;background:none;color:${c.inactiveColor};cursor:pointer;transition:color 0.15s,border-color 0.15s;user-select:none;letter-spacing:0.3px;}', '.ts-btn-' + uid + ':hover{color:${c.hoverColor};}', '.ts-btn-' + uid + '.ts-active-' + uid + '{color:${c.activeColor};border-bottom-color:${c.activeColor};}', '.ts-btn-' + uid + '.ts-busy-' + uid + '{opacity:0.4;pointer-events:none;}'].join(''); document.head.appendChild(styleEl);
  var rootEl = document.querySelector('[id="ts-root-INSTANCE"]:not([data-ts-claimed])'); if (rootEl) { rootEl.setAttribute('data-ts-claimed', '1'); rootEl.id = 'ts-root-' + uid; }
  var btnBar = document.querySelector('[id="ts-buttons-INSTANCE"]:not([data-ts-claimed])'); if (btnBar) { btnBar.setAttribute('data-ts-claimed', '1'); btnBar.id = 'ts-buttons-' + uid; btnBar.className = btnBar.className.split('INSTANCE').join(uid); }
  BUTTONS.forEach(function(def) { var btn = document.createElement('div'); btn.className = 'ts-btn-' + uid; btn.textContent = def.label; btn.setAttribute('data-label', def.label); btnBar.appendChild(btn); });
  btnBar.addEventListener('click', function(e) { var btn = e.target.closest('[data-label]'); if (!btn || busy) return; applySelection(btn.getAttribute('data-label')); });
  function applySelection(label) {
    setActiveButton(label); saveValue(label);
    var btnDef = null; for (var i = 0; i < BUTTONS.length; i++) { if (BUTTONS[i].label === label) { btnDef = BUTTONS[i]; break; } }
    if (!btnDef) return;
    var desiredState = {}; ALL_SELECTORS.forEach(function(selName) { desiredState[selName] = btnDef.selector === null ? '(All)' : (selName === btnDef.selector ? '1' : '(All)'); });
    var changes = []; ALL_SELECTORS.forEach(function(selName) { var current = readMstrSelectorValue(selName); var desired = desiredState[selName]; if (current === null) return; if (current !== desired) changes.push({ selector: selName, value: desired }); });
    if (changes.length === 0) return;
    changes.sort(function(a, b) { if (a.value === '1' && b.value !== '1') return -1; if (a.value !== '1' && b.value === '1') return 1; return 0; });
    setBusy(true); executeSequential(changes, 0);
  }
  function executeSequential(changes, index) { if (index >= changes.length) { setBusy(false); return; } var change = changes[index]; clickMstrSelector(change.selector, change.value); if (index + 1 < changes.length) { waitForIdle(function() { executeSequential(changes, index + 1); }); } else { setTimeout(function() { setBusy(false); }, 500); } }
  function setBusy(state) { busy = state; var allBtns = btnBar.querySelectorAll('[data-label]'); for (var i = 0; i < allBtns.length; i++) { if (state) { allBtns[i].classList.add('ts-busy-' + uid); } else { allBtns[i].classList.remove('ts-busy-' + uid); } } }
  function waitForIdle(cb) { var started = Date.now(); setTimeout(function poll() { if (Date.now() - started > WAIT_TIMEOUT_MS) { cb(); return; } isMstrLoading() ? setTimeout(poll, WAIT_POLL_MS) : setTimeout(cb, 300); }, 800); }
  function isMstrLoading() { var ind = document.querySelectorAll('[class*="loading"],[class*="Loading"],[class*="spinner"],[class*="Spinner"],[class*="progress"],[class*="Progress"],[class*="wait"],[class*="Wait"],.mstrmojo-LoadingDialog,.mstrmojo-WaitBox,[class*="mstrmojo"][class*="load"]'); for (var i = 0; i < ind.length; i++) { if (ind[i].offsetParent !== null || ind[i].offsetWidth > 0 || ind[i].offsetHeight > 0) return true; } return false; }
  function setActiveButton(label) { var allBtns = btnBar.querySelectorAll('[data-label]'); for (var i = 0; i < allBtns.length; i++) { var isA = allBtns[i].getAttribute('data-label') === label; allBtns[i].className = 'ts-btn-' + uid + (isA ? ' ts-active-' + uid : ''); } }
  function saveValue(label) { try { localStorage.setItem(STORAGE_KEY, label); } catch(e) {} }
  function readMstrSelectorValue(selectorName) { var c = findMstrContainer(selectorName); if (!c) return null; var items = c.querySelectorAll('[role="radio"],[role="checkbox"]'); for (var i = 0; i < items.length; i++) { if (items[i].getAttribute('aria-checked') === 'true') return items[i].innerText.trim(); } return null; }
  function clickMstrSelector(selectorName, value) { try { var c = findMstrContainer(selectorName); if (!c) return false; var items = c.querySelectorAll('[role="radio"],[role="checkbox"],[role="option"]'); var target = null; for (var i = 0; i < items.length; i++) { if (items[i].innerText.trim() === value) target = items[i]; } if (target) { simulateClick(target); return true; } return false; } catch(e) { return false; } }
  function findMstrContainer(name) { var cands = document.querySelectorAll('[class*="title"],[class*="Title"],[class*="label"],[class*="Label"],[class*="titlebar"],[class*="Titlebar"]'); var matched = null; for (var i = 0; i < cands.length; i++) { if (cands[i].innerText.trim() === name) matched = cands[i]; } if (!matched) { var all = document.querySelectorAll('*'); for (var j = 0; j < all.length; j++) { if (all[j].children.length < 3 && all[j].innerText.trim() === name) matched = all[j]; } } if (!matched) return null; var el = matched; var maxUp = 15; while (el && maxUp-- > 0) { if (el.querySelector && el.querySelector('[role="radio"],[role="checkbox"],[role="option"]')) return el; el = el.parentElement; } return null; }
  function simulateClick(el) { ['mousedown','mouseup','click'].forEach(function(t) { el.dispatchEvent(new MouseEvent(t, { bubbles:true, cancelable:true, view:window })); }); }
  function loadSavedValue() { try { return localStorage.getItem(STORAGE_KEY); } catch(err) { return null; } }
  setTimeout(function() { var saved = loadSavedValue(); var validLabels = BUTTONS.map(function(b) { return b.label; }); var initLabel = (saved && validLabels.indexOf(saved) >= 0) ? saved : DEFAULT_LABEL; applySelection(initLabel); }, INIT_DELAY_MS);
})();
<\/script>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 7. PANEL SELECTOR
// ══════════════════════════════════════════════════════════════
{
  id: 'panel-selector',
  name: 'Panel Selector',
  hasPreview: true,
  effectDescription: 'Replaces the native MSTR Panel Selector with custom styled tabs aligned to the right. Clicking a tab finds the corresponding native button in the DOM and simulates a click — MSTR switches the Panel Stack. A MutationObserver keeps tab state in sync when switching occurs externally (bookmarks, URL).',
  groups: [
    { name: 'Panels', open: true, fields: [
      { key: 'panels', label: 'Panels', type: 'array-panels',
        default: [
          { label: 'Total Users',     selector: 'Total Users' },
          { label: 'Duration',        selector: 'Duration' },
          { label: 'Duration Median', selector: 'Duration Median' },
        ],
        col1: 'MSTR Panel Name', col2: 'Button Label', colSwap: true,
      },
      { key: 'defaultPanel', label: 'Default panel index', type: 'number', default: 0, min: 0 },
    ]},
    { name: 'Appearance', open: true, fields: [
      { key: 'activeColor',   label: 'Active tab color',    type: 'color', default: '#e20074' },
      { key: 'inactiveColor', label: 'Inactive tab color',  type: 'color', default: '#888888' },
      { key: 'hoverColor',    label: 'Tab hover color',     type: 'color', default: '#cccccc' },
      { key: 'separatorColor',label: 'Separator line color', type: 'color', default: '#35383A' },
      { key: 'fontSize',      label: 'Font size',           type: 'text',  default: '13px' },
      { key: 'fontFamily',    label: 'Font family',         type: 'text',  default: "'Segoe UI', Arial, sans-serif" },
    ]},
  ],
  mstrVars: [],
  generateCode(c) {
    const panels = c.panels || [];
    const panelsDef = panels.map(p => `    { native: ${JSON.stringify(p.selector)}, label: ${JSON.stringify(p.label)} }`).join(',\n');
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style id="style-INSTANCE">
  .INSTANCE-bar { position:relative; width:100%; box-sizing:border-box; display:flex; align-items:center; overflow:hidden; background:transparent; font-family:${c.fontFamily}; }
  .INSTANCE-tabs { position:relative; display:flex; gap:0; margin-left:auto; }
  .INSTANCE-tabs::before { content:''; position:absolute; bottom:0; right:10px; left:-9999px; height:1px; background:${c.separatorColor}; }
  .INSTANCE-tab { position:relative; padding:6px 20px 8px 20px; font-size:${c.fontSize}; font-weight:400; letter-spacing:0.5px; color:${c.inactiveColor}; cursor:pointer; user-select:none; white-space:nowrap; transition:color 0.2s ease; text-transform:uppercase; }
  .INSTANCE-tab::after { content:''; position:absolute; bottom:0; left:10px; right:10px; height:1px; background:${c.activeColor}; opacity:0; transition:opacity 0.25s ease; }
  .INSTANCE-tab.INSTANCE-active { color:#fff; font-weight:700; }
  .INSTANCE-tab.INSTANCE-active::after { opacity:1; }
  .INSTANCE-tab:not(.INSTANCE-active):hover { color:${c.hoverColor}; }
</style>
</head>
<body>
<div class="INSTANCE-bar">
  <div class="INSTANCE-tabs" id="tabs-INSTANCE"></div>
</div>
<script>
(function() {
  /* ═══════════════════════════════════════════════════════════════
     CONFIGURATION — edit values below
     ═══════════════════════════════════════════════════════════════ */
  /* [INPUT] Panel definitions — native: exact MSTR Panel name; label: button text */
  var PANELS = [
${panelsDef}
  ];
  /* [INPUT] Index of the panel active on first load (0 = first) */
  var DEFAULT_PANEL = ${c.defaultPanel};
  /* ═══════════════════════════════════════════════════════════════ */
  var MAX_RETRIES = 15; var RETRY_MS = 500;
  var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  var styleEl = document.getElementById('style-INSTANCE'); if (styleEl) { styleEl.id = 'style-' + uid; styleEl.textContent = styleEl.textContent.split('INSTANCE').join(uid); }
  var allEls = document.querySelectorAll('[class*="INSTANCE"]'); for (var i = 0; i < allEls.length; i++) { allEls[i].className = allEls[i].className.split('INSTANCE').join(uid); }
  var tabsContainer = document.getElementById('tabs-INSTANCE'); if (tabsContainer) tabsContainer.id = 'tabs-' + uid;
  var tabs = document.getElementById('tabs-' + uid); var tabElements = [];
  PANELS.forEach(function(panel, idx) { var tab = document.createElement('div'); tab.className = uid + '-tab'; tab.textContent = panel.label; if (idx === DEFAULT_PANEL) tab.className += ' ' + uid + '-active'; tab.addEventListener('click', function() { onTabClick(idx); }); tabs.appendChild(tab); tabElements.push(tab); });
  function onTabClick(idx) { setActiveTab(idx); clickNativeButton(PANELS[idx].native); }
  function setActiveTab(idx) { var activeCls = uid + '-active'; tabElements.forEach(function(el, i) { if (i === idx) { if (el.className.indexOf(activeCls) === -1) el.className += ' ' + activeCls; } else { el.className = el.className.split(' ' + activeCls).join('').split(activeCls).join(''); } }); }
  function findNativeButton(name) { var all = Array.from(document.querySelectorAll('div.item.equal-width')); var matches = all.filter(function(el) { return el.textContent.trim().toLowerCase() === name.toLowerCase(); }); return matches.length > 0 ? matches[matches.length - 1] : null; }
  function clickNativeButton(name) { var btn = findNativeButton(name); if (!btn) return; ['mousedown','mouseup','click'].forEach(function(evtType) { btn.dispatchEvent(new MouseEvent(evtType, { bubbles:true, cancelable:true, view:window })); }); }
  function syncFromNative() { var observer = new MutationObserver(function(mutations) { mutations.forEach(function(m) { if (m.type !== 'attributes' || m.attributeName !== 'class') return; var hadSelected = (m.oldValue || '').split(' ').indexOf('selected') !== -1; if (hadSelected) return; var el = m.target; if (el.tagName !== 'DIV') return; var cls = el.classList; if (!cls.contains('item') || !cls.contains('equal-width') || !cls.contains('selected')) return; var name = el.textContent.trim().toLowerCase(); PANELS.forEach(function(panel, idx) { if (panel.native.toLowerCase() === name) setActiveTab(idx); }); }); }); observer.observe(document.documentElement, { subtree:true, attributes:true, attributeFilter:['class'], attributeOldValue:true }); }
  var retries = 0;
  function init() { var firstBtn = findNativeButton(PANELS[0].native); if (!firstBtn && retries < MAX_RETRIES) { retries++; setTimeout(init, RETRY_MS); return; } PANELS.forEach(function(panel, idx) { var btn = findNativeButton(panel.native); if (btn && btn.classList.contains('selected')) setActiveTab(idx); }); syncFromNative(); }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', function() { setTimeout(init, 800); }); } else { setTimeout(init, 800); }
})();
<\/script>
</body>
</html>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 8. HOVER OVERRIDE
// ══════════════════════════════════════════════════════════════
{
  id: 'hover-override',
  name: 'Hover Override',
  hasPreview: false,
  effectDescription: 'CSS override for MSTR grid (Xtab) elements. Removes the default white/coloured cell highlight on hover and replaces it with a subtle text-shadow glow effect. Scoped to visualizations whose MSTR name starts with the configured prefix (default "KPI:") — all other grids are unaffected. Charts and HTML containers are never affected.',
  groups: [
    { name: 'Scope', open: true, fields: [
      { key: 'kpiPrefix', label: 'Grid name prefix (MSTR viz name must start with this)', type: 'text', default: 'KPI:' },
    ]},
    { name: 'Glow effect', open: true, fields: [
      { key: 'glowColorOuter', label: 'Glow color',              type: 'color',  default: '#ffffff' },
      { key: 'glowAlpha1',     label: 'Glow opacity 1 (0–1)',    type: 'number', default: 0.5, min: 0, max: 1, step: 0.05 },
      { key: 'glowAlpha2',     label: 'Glow opacity 2 (0–1)',    type: 'number', default: 0.15, min: 0, max: 1, step: 0.05 },
      { key: 'glowRadius1',    label: 'Glow radius 1 (px)',      type: 'number', default: 8, min: 0, max: 40 },
      { key: 'glowRadius2',    label: 'Glow radius 2 (px)',      type: 'number', default: 20, min: 0, max: 80 },
      { key: 'disableGlow',    label: 'Disable glow (remove highlight only)', type: 'boolean', default: false },
    ]},
  ],
  mstrVars: [],
  generateCode(c) {
    const uid = 'INSTANCE';
    const p = c.kpiPrefix;
    const glowRule = c.disableGlow ? '' : `
  .mstrmojo-UnitContainer-root.mstrmojo-VIBox[aria-label^="${p}"]:hover td.xtab-td {
    text-shadow: 0 0 ${c.glowRadius1}px rgba(255,255,255,${c.glowAlpha1}),
                 0 0 ${c.glowRadius2}px rgba(255,255,255,${c.glowAlpha2}) !important;
    transition: text-shadow 0.3s ease !important;
  }`;
    return `<!--
  MSTR HTML Container: Grid Hover Override
  SCOPE: targets MSTR grids whose aria-label starts with "${p}".
  To retarget after pasting, update the [aria-label^="..."] prefix in every CSS selector below.
-->
<div id="hover-override-${uid}">
  <div id="hover-info-${uid}">
    <b>Grid Hover Override</b><br>
    Removes MSTR default hover highlight and adds a text glow on grids whose MSTR name starts with "${p}".
  </div>
</div>
<style id="hover-style-${uid}">
  #hover-info-${uid} { font-family:'Segoe UI',Tahoma,sans-serif; font-size:10px; color:#8899aa; line-height:1.5; padding:6px 8px; border-left:2px solid #4A9EBF; margin:2px 0; background:rgba(74,158,191,0.05); border-radius:0 3px 3px 0; }
  #hover-info-${uid} b { color:#4A9EBF; }
  .mstrmojo-VIBox[aria-label^="${p}"] td.xtab-td:hover { background-color:transparent !important; background:transparent !important; }
  .mstrmojo-VIBox[aria-label^="${p}"] .mstrmojo-XtabZone:hover { background-color:transparent !important; background:transparent !important; }
  .mstrmojo-VIBox[aria-label^="${p}"] .mstrmojo-Xtab:hover { background-color:transparent !important; background:transparent !important; }
  .mstrmojo-VIBox[aria-label^="${p}"] .mstrmojo-Xtab-content:hover { background-color:transparent !important; background:transparent !important; }
  .mstrmojo-VIBox[aria-label^="${p}"] .mstrmojo-Xtab .mstrmojo-scrollNode:hover { background-color:transparent !important; background:transparent !important; }
  .mstrmojo-UnitContainer-root.mstrmojo-VIBox[aria-label^="${p}"]:hover { background-color:transparent !important; background:transparent !important; }
  .mstrmojo-UnitContainer-root.mstrmojo-VIBox[aria-label^="${p}"]:hover > .mstrmojo-UnitContainer-SplitterHost { background-color:transparent !important; background:transparent !important; }
  .mstrmojo-UnitContainer-root.mstrmojo-VIBox[aria-label^="${p}"]:hover .mstrmojo-UnitContainer-ContentBox { background-color:transparent !important; background:transparent !important; }
  .mstrmojo-UnitContainer-root.mstrmojo-VIBox[aria-label^="${p}"]:hover .mstrmojo-UnitContainer-content { background-color:transparent !important; background:transparent !important; }
  .mstrmojo-VIBox[aria-label^="${p}"] .mstrmojo-UnitContainer-titlebar:hover { background-color:transparent !important; background:transparent !important; }${glowRule}
</style>
<script>
(function() {
  var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  var styleEl = document.getElementById('hover-style-${uid}');
  if (styleEl) { styleEl.id = styleEl.id.split('${uid}').join(uid); styleEl.textContent = styleEl.textContent.split('${uid}').join(uid); }
  var root = document.getElementById('hover-override-${uid}');
  if (root) { var allEls = root.querySelectorAll('*'); for (var i = 0; i < allEls.length; i++) { if (allEls[i].id) allEls[i].id = allEls[i].id.split('${uid}').join(uid); } root.id = root.id.split('${uid}').join(uid); }
})();
<\/script>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 9. SELECTOR RESTYLER
// ══════════════════════════════════════════════════════════════
{
  id: 'selector-restyler',
  name: 'Selector Restyler',
  hasPreview: false,
  effectDescription: 'Overrides MSTR DocSelector (filter) CSS for a dark dashboard. Restyled: search box, checkboxes and radio buttons (SVG sprite → CSS shapes), search result highlighting, and drop-down selectors (box + opened list; multi-select list gets checkboxes and dark OK / Cancel). Only affects selectors inside the dashboard area (.mstrmojo-FilterBox); the filter side-panel is not touched.',
  groups: [
    { name: 'Colors', open: true, fields: [
      { key: 'searchBoxBg',        label: 'Search box background',  type: 'color', default: '#313131' },
      { key: 'searchBoxBorder',    label: 'Search box border',       type: 'color', default: '#35383A' },
      { key: 'checkboxBg',         label: 'Checkbox / radio background',type: 'color', default: '#313131' },
      { key: 'checkboxBorder',     label: 'Checkbox / radio border',    type: 'color', default: '#35383A' },
      { key: 'checkboxCheckedBg',  label: 'Checked fill',             type: 'color', default: '#E20074' },
      { key: 'checkboxHoverBorder',label: 'Hover border',            type: 'color', default: '#505456' },
      { key: 'searchHighlight',    label: 'Search highlight color',  type: 'color', default: '#E0A030' },
      { key: 'inputTextColor',     label: 'Input text color',        type: 'color', default: '#FFFFFF' },
    ]},
    { name: 'Drop-down', open: true, fields: [
      { key: 'dropdownBg',         label: 'Drop-down background',    type: 'color', default: '#313131' },
      { key: 'dropdownBorder',     label: 'Drop-down border',        type: 'color', default: '#35383A' },
      { key: 'dropdownText',       label: 'Drop-down text',          type: 'color', default: '#E0E0E0' },
      { key: 'dropdownHoverBg',    label: 'List item hover',         type: 'color', default: '#3C4043' },
    ]},
  ],
  mstrVars: [],
  generateCode(c) {
    return `<!--
  MSTR HTML Container: Selector Restyler
  Overrides MSTR DocSelector styling to match dark dashboard theme.
  Colors are baked in at generation time — use the web configurator to regenerate with different values.
-->
<div id="selectorRestylerDoc_INSTANCE" style="background:#141C28;color:#8A95A5;font-family:Consolas,monospace;font-size:10px;padding:8px 10px;line-height:1.5;border-radius:4px;border:1px solid #2A3A50;">
<strong style="color:#E0E0E0;font-size:11px;">SELECTOR RESTYLER</strong><br><br>
<strong style="color:#BCBCBC;">WHAT:</strong> Overrides MSTR DocSelector styling to match dark dashboard theme.<br>
<strong style="color:#BCBCBC;">SCOPE:</strong> Only affects DocSelectors inside .mstrmojo-FilterBox.
</div>
<script>
(function() {
  var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  var STYLE_ID = 'selectorRestyler_style_' + uid;
  var M = 'jk-dash-selector';
  var docPanel = document.getElementById('selectorRestylerDoc_INSTANCE');
  if (docPanel) docPanel.id = 'selectorRestylerDoc_' + uid;
  var R = M + '-radio';
  /* Checkbox items; search-rebuilt items (no role) count as checkboxes unless the selector is a radio list */
  var CB      = function(st, pe) { return '.' + M + ' div.item' + st + '[role="checkbox"] > span.icon' + pe + ', .' + M + ':not(.' + R + ') div.item' + st + ':not([role]) > span.icon' + pe; };
  /* Radio items; search-rebuilt items in a selector marked as radio list */
  var RB      = function(st, pe) { return '.' + M + ' div.item' + st + '[role="radio"] > span.icon' + pe + ', .' + M + '.' + R + ' div.item' + st + ':not([role]) > span.icon' + pe; };
  var RB_SEL  = function(pe) { return RB('.selected', pe) + ', .' + M + ' div.item[role="radio"][aria-checked="true"] > span.icon' + pe; };
  /* Drop-down (pulldown) selector box and its popup list */
  var P = M + '-popup';
  var PD = '.' + M + ' .mstrmojo-ui-Pulldown';
  /* Popup list (MSTR moves it out of the selector when opened) - high specificity + inline !important paint in paintPopups() */
  var PL = function(sfx) { return sfx.split(',').map(function(x) { return '.' + P + '.' + P + x; }).join(', '); };
  var CL = function(sfx) { return '.' + P + '.' + P + '.mstrmojo-ui-CheckList' + sfx; };
  var W = M + '-popwidget', B = M + '-popbtn', OK = M + '-popok';
  var css = [
    '.' + M + ' .mstrmojo-ui-SearchBox { background-color:${c.searchBoxBg} !important; border:1px solid ${c.searchBoxBorder} !important; border-radius:3px !important; }',
    '.' + M + ' .mstrmojo-ui-sb-input { color:${c.inputTextColor} !important; caret-color:${c.inputTextColor} !important; }',
    '.' + M + ' .mstrmojo-ui-sb-input::placeholder { color:#7A7D80 !important; opacity:1 !important; }',
    '.' + M + ' .mstrmojo-ui-sb-btn { opacity:0.6 !important; }',
    CB('', '') + ' { background-image:none !important; background-color:${c.checkboxBg} !important; border:2px solid ${c.checkboxBorder} !important; border-radius:3px !important; width:14px !important; height:14px !important; display:inline-block !important; vertical-align:middle !important; position:relative !important; box-sizing:border-box !important; }',
    CB('.selected', '') + ' { background-color:${c.checkboxCheckedBg} !important; border-color:${c.checkboxCheckedBg} !important; }',
    CB('.selected', '::after') + ' { content:"" !important; position:absolute !important; left:2px !important; top:-3px !important; width:5px !important; height:9px !important; border:solid #FFFFFF !important; border-width:0 2px 2px 0 !important; transform:rotate(45deg) !important; display:block !important; }',
    CB(':hover', '') + ' { border-color:${c.checkboxHoverBorder} !important; }',
    RB('', '') + ' { background-image:none !important; background-color:${c.checkboxBg} !important; border:2px solid ${c.checkboxBorder} !important; border-radius:50% !important; width:14px !important; height:14px !important; display:inline-block !important; vertical-align:middle !important; position:relative !important; box-sizing:border-box !important; }',
    RB(':hover', '') + ' { border-color:${c.checkboxHoverBorder} !important; }',
    RB_SEL('') + ' { background-color:${c.checkboxCheckedBg} !important; border-color:${c.checkboxCheckedBg} !important; }',
    RB_SEL('::after') + ' { content:"" !important; position:absolute !important; left:50% !important; top:50% !important; width:4px !important; height:4px !important; margin:-2px 0 0 -2px !important; border-radius:50% !important; background:#FFFFFF !important; display:block !important; }',
    '.' + M + ' div.item span.text em { background-color:transparent !important; background:transparent !important; color:${c.searchHighlight} !important; font-style:normal !important; text-decoration:none !important; }',
    /* Drop-down selector: closed box (native arrow hidden, own chevron instead) */
    PD + ', .' + M + ' select { background-color:${c.dropdownBg} !important; background-image:none !important; border:1px solid ${c.dropdownBorder} !important; border-radius:3px !important; color:${c.dropdownText} !important; box-shadow:none !important; position:relative !important; }',
    PD + ' * { background-color:transparent !important; background-image:none !important; color:${c.dropdownText} !important; border-color:transparent !important; box-shadow:none !important; caret-color:${c.dropdownText} !important; }',
    PD + '::before, ' + PD + ' *::before, ' + PD + ' *::after { display:none !important; background-image:none !important; }',
    PD + ' svg, ' + PD + ' svg * { fill:${c.dropdownText} !important; stroke:${c.dropdownText} !important; }',
    PD + '::after { content:"" !important; display:block !important; position:absolute !important; right:12px !important; top:50% !important; width:6px !important; height:6px !important; margin-top:-5px !important; background:none !important; border:solid ${c.dropdownText} !important; border-width:0 1.5px 1.5px 0 !important; transform:rotate(45deg) !important; pointer-events:none !important; }',
    PD + ' ::selection, ' + PD + '::selection { background-color:transparent !important; color:${c.dropdownText} !important; }',
    PD + ':hover, .' + M + ' select:hover { border-color:${c.checkboxHoverBorder} !important; }',
    '.' + M + ' select option { background-color:${c.dropdownBg} !important; color:${c.dropdownText} !important; }',
    /* Drop-down popup list */
    PL('') + ' { background-color:${c.dropdownBg} !important; background-image:none !important; border:1px solid ${c.dropdownBorder} !important; color:${c.dropdownText} !important; box-shadow:0 4px 12px rgba(0,0,0,0.5) !important; }',
    PL(' *') + ' { color:${c.dropdownText} !important; border-color:${c.dropdownBorder} !important; }',
    PL(' .item') + ' { background-color:transparent !important; background-image:none !important; }',
    PL(' .item:hover') + ' { background-color:${c.dropdownHoverBg} !important; }',
    PL(' .item.selected') + ' { background-color:${c.checkboxCheckedBg} !important; color:#FFFFFF !important; }',
    /* Multi-select drop-down: checklist with checkboxes instead of highlighted rows */
    CL(' .item') + ' { position:relative !important; }',
    CL(' .item.selected') + ' { background-color:transparent !important; color:${c.dropdownText} !important; }',
    CL(' .item:hover') + ' { background-color:${c.dropdownHoverBg} !important; }',
    CL(' .item::before') + ' { content:"" !important; display:inline-block !important; position:static !important; vertical-align:middle !important; width:14px !important; height:14px !important; margin:-2px 8px 0 0 !important; box-sizing:border-box !important; background:${c.checkboxBg} none no-repeat center / 10px 10px !important; border:2px solid ${c.checkboxHoverBorder} !important; border-radius:3px !important; }',
    CL(' .item.selected::before') + ' { background-color:${c.checkboxCheckedBg} !important; background-image:url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 10 10%27%3E%3Cpath d=%27M1.8 5.2l2.2 2.2L8.4 2.8%27 fill=%27none%27 stroke=%27%23ffffff%27 stroke-width=%271.6%27/%3E%3C/svg%3E") !important; border-color:${c.checkboxCheckedBg} !important; }',
    /* Multi-select popup frame (list + OK / Cancel) */
    '.' + W + '.' + W + ' { background-color:${c.dropdownBg} !important; border:1px solid ${c.dropdownBorder} !important; box-shadow:0 4px 12px rgba(0,0,0,0.5) !important; }',
    '.' + W + '.' + W + ' .mstrmojo-Label { color:${c.dropdownText} !important; }',
    '.' + W + '.' + W + ' *:not(.' + B + '):not(.' + P + ') { background-color:transparent !important; }',
    '.' + B + '.' + B + ' { background:${c.dropdownHoverBg} !important; color:${c.dropdownText} !important; border:1px solid ${c.checkboxHoverBorder} !important; box-shadow:none !important; opacity:1 !important; }',
    '.' + B + '.' + B + ' * { color:inherit !important; opacity:1 !important; }',
    '.' + B + '.' + B + ':hover { border-color:${c.dropdownText} !important; }',
    '.' + B + '.' + B + '.' + OK + ' { background:${c.checkboxCheckedBg} !important; border-color:${c.checkboxCheckedBg} !important; color:#FFFFFF !important; }',
  ].join('\\n');
  function markDashboardSelectors() { var selectors = document.querySelectorAll('.mstrmojo-DocSelector'); selectors.forEach(function(el) { if (!el.classList.contains(M)) { if (!el.closest('.mstrmojo-FilterBox')) return; el.classList.add(M); } if (!el.classList.contains(R) && el.querySelector('div.item[role="radio"]')) el.classList.add(R); }); markPopups(); }
  /* Each pulldown points to its popup list via aria-owns: mark it and paint the list inline (an MSTR !important rule otherwise keeps it white) */
  function paintPopups() { var owners = document.querySelectorAll('.' + M + ' .mstrmojo-ui-Pulldown [aria-owns]'); for (var i = 0; i < owners.length; i++) { var p = document.getElementById(owners[i].getAttribute('aria-owns')); if (!p) continue; if (!p.classList.contains(P)) p.classList.add(P); if (p.style.getPropertyPriority('background-color') !== 'important') { p.style.setProperty('background-color', '${c.dropdownBg}', 'important'); p.style.setProperty('border-color', '${c.dropdownBorder}', 'important'); } paintWidget(p); } }
  /* Multi-select: the list sits in a PopupWidget frame together with OK / Cancel buttons */
  /* Innermost button-like elements with text (a wrapper bar holding both buttons is skipped) */
  function pickButtons(w, p, sel) { var cands = Array.prototype.slice.call(w.querySelectorAll(sel)).filter(function(el) { return !p.contains(el) && el.textContent.trim(); }); return cands.filter(function(el) { return !cands.some(function(o) { return o !== el && el.contains(o); }); }); }
  function paintWidget(p) { var w = p.closest('.mstrmojo-ui-PopupWidget'); if (!w) return; if (!w.classList.contains(W)) w.classList.add(W); if (w.style.getPropertyPriority('background-color') !== 'important') { w.style.setProperty('background-color', '${c.dropdownBg}', 'important'); w.style.setProperty('border-color', '${c.dropdownBorder}', 'important'); } var btns = pickButtons(w, p, 'button, [role="button"], .mstrmojo-Button, .mstrmojo-WebButton'); if (!btns.length) btns = pickButtons(w, p, '[class*="btn"], [class*="Button"]'); btns.forEach(function(el, idx) { el.classList.add(B); var ok = idx === 0 || /^(ok|apply|použít)$/i.test(el.textContent.trim()); if (ok) el.classList.add(OK); var col = ok ? '#FFFFFF' : '${c.dropdownText}'; [el].concat(Array.prototype.slice.call(el.querySelectorAll('*'))).forEach(function(n) { n.style.setProperty('color', col, 'important'); n.style.setProperty('opacity', '1', 'important'); n.style.setProperty('filter', 'none', 'important'); }); }); }
  function markPopups() { paintPopups(); }
  document.addEventListener('mousedown', function(e) { var t = e.target; if (t && t.closest && t.closest('.' + M + ' .mstrmojo-ui-Pulldown')) { setTimeout(paintPopups, 0); setTimeout(paintPopups, 50); setTimeout(paintPopups, 300); } }, true);
  function injectCSS(doc) { if (doc.getElementById(STYLE_ID)) return; var tag = doc.createElement('style'); tag.id = STYLE_ID; tag.type = 'text/css'; tag.textContent = css; doc.head.appendChild(tag); }
  function injectToAllFrames() { injectCSS(document); try { if (window.parent && window.parent.document !== document) injectCSS(window.parent.document); } catch(e) {} try { if (window.top && window.top.document !== document) injectCSS(window.top.document); } catch(e) {} }
  function init() { injectToAllFrames(); markDashboardSelectors(); }
  init(); setTimeout(init, 1000); setTimeout(init, 2000); setTimeout(init, 4000);
  var debounceTimer = null;
  var observer = new MutationObserver(function() { if (debounceTimer) clearTimeout(debounceTimer); debounceTimer = setTimeout(markDashboardSelectors, 100); });
  observer.observe(document.body, { childList:true, subtree:true });
  setInterval(markDashboardSelectors, 2000);
})();
<\/script>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 10. AUTOMATIC INFO OVERLAY
// ══════════════════════════════════════════════════════════════
{
  id: 'auto-info-overlay',
  name: 'Automatic Info Overlay',
  hasPreview: false,
  effectDescription: 'Automatic animation when navigating to a specific dashboard page: shows a dark overlay with cutouts around KPI boxes and informational popups. First show: cutouts + popups; second show: cutouts only. Clicking anywhere closes the animation. The container must be named KPI_OVERLAY and positioned at X:0 Y:0 W:100 H:100.',
  groups: [
    { name: 'Basic', open: true, fields: [
      { key: 'mode',               label: 'Mode', type: 'select', default: 'informal', options: [{v:'informal',l:'Informal (popups on 1st show)'},{v:'standard',l:'Standard (cutouts only, no popups)'}] },
      { key: 'triggerPageId',      label: 'MSTR page ID (trigger)',  type: 'text',   default: 'W55F213CB2D2A4A40A2AEE585EDC76A10--K46' },
      { key: 'containerAriaLabel', label: 'Container aria-label',    type: 'text',   default: 'KPI_OVERLAY' },
      { key: 'maxShowsPerSession', label: 'Max shows per session',   type: 'number', default: 2, min: 1, max: 10 },
    ]},
    { name: 'KPI objects', open: true, fields: [
      { key: 'kpiConfigs', label: 'KPI entries', type: 'array-kpi',
        default: [
          { name: 'Total User Linear TV',  title: 'Linear TV — Total Users',       info: 'Unique users who watched Linear TV in the selected period.' },
          { name: 'Total User Live TV',    title: 'Live TV — Total Users',          info: 'Unique users who watched Live TV.' },
          { name: 'Total User IR',         title: 'Instant Restart — Total Users',  info: 'Unique users who used the Instant Restart feature.' },
          { name: 'Total User TS',         title: 'Timeshift — Total Users',        info: 'Unique users who watched time-shifted content.' },
          { name: 'Total User Rec',        title: 'Recordings — Total Users',       info: 'Unique users who played back personal recordings.' },
          { name: 'Duration Median',       title: 'Median Duration per User',       info: 'The middle value of total viewing duration across all users.' },
        ],
        col1: 'MSTR aria-label', col2: 'Popup title', col3: 'Popup text',
      },
    ]},
    { name: 'Overlay appearance', open: false, fields: [
      { key: 'dimColor',      label: 'Overlay color',        type: 'color',  default: '#06080e' },
      { key: 'dimAlpha',      label: 'Overlay opacity',      type: 'number', default: 0.68, min: 0, max: 1, step: 0.05 },
      { key: 'cutoutPadding', label: 'Cutout padding (px)',  type: 'number', default: 6, min: 0, max: 30 },
      { key: 'edgeBlur',      label: 'Edge blur (px)',       type: 'number', default: 10, min: 0, max: 40 },
      { key: 'cornerR',       label: 'Cutout corner radius (px)', type: 'number', default: 6, min: 0, max: 20 },
    ]},
    { name: 'Timing (ms)', open: false, fields: [
      { key: 'initDelay',      label: 'Startup delay',        type: 'number', default: 2000 },
      { key: 'dimFadeIn',      label: 'Overlay fade-in',      type: 'number', default: 600 },
      { key: 'cutoutStagger',  label: 'Cutout stagger delay', type: 'number', default: 350 },
      { key: 'allVisibleHold', label: 'Hold duration',        type: 'number', default: 900 },
      { key: 'finalFadeOut',   label: 'Overlay fade-out',     type: 'number', default: 700 },
    ]},
  ],
  mstrVars: [],
  generateCode(c) {
    const kpiConfigs = (c.kpiConfigs || []).map(k =>
      `  { name: ${JSON.stringify(k.name)}, title: ${JSON.stringify(k.title)}, info: ${JSON.stringify(k.info)} }`
    ).join(',\n');
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style>
  html, body { margin:0; padding:0; width:100%; height:100%; overflow:hidden; background:transparent; }
</style>
</head>
<body>
<script>
/* ═══════════════════════════════════════════════════════════════
   CONFIGURATION — edit values below
   ═══════════════════════════════════════════════════════════════ */
const MODE = ${JSON.stringify(c.mode)};
/* [INPUT][DATA] KPI objects — name: exact MSTR aria-label; title/info: popup content */
const KPI_CONFIG = [
${kpiConfigs}
];
const CUTOUT_PADDING = ${c.cutoutPadding};
const EDGE_BLUR      = ${c.edgeBlur};
const CORNER_R       = ${c.cornerR};
const DIM_COLOR      = 'rgba(${parseInt(c.dimColor.slice(1,3),16)},${parseInt(c.dimColor.slice(3,5),16)},${parseInt(c.dimColor.slice(5,7),16)},${c.dimAlpha})';
const POPUP_WIDTH        = 220;
const POPUP_MARGIN       = 16;
const POPUP_CORNER_R     = 8;
const POPUP_ACCENT_H     = 3;
const POPUP_ACCENT_COLOR = 'rgba(255,255,255,0.55)';
const POPUP_BG           = 'rgba(255,255,255,0.13)';
const POPUP_BORDER       = 'rgba(255,255,255,0.28)';
const POPUP_TITLE_COLOR  = 'rgba(255,255,255,0.97)';
const POPUP_TEXT_COLOR   = 'rgba(255,255,255,0.75)';
const LINE_COLOR = 'rgba(255,255,255,0.25)';
const LINE_WIDTH = 1;
const LINE_DOT_R = 3;
const TIMING = {
  initDelay: ${c.initDelay}, dimFadeIn: ${c.dimFadeIn}, dimHold: 200,
  cutoutStagger: ${c.cutoutStagger}, popupDelay: 120, allVisibleHold: ${c.allVisibleHold},
  dismissStagger: 220, finalFadeOut: ${c.finalFadeOut},
};
const CONTAINER_ARIA_LABEL = ${JSON.stringify(c.containerAriaLabel)};
const Z_FRONT              = 99990;
const TRIGGER_PAGE_ID      = ${JSON.stringify(c.triggerPageId)};
const URL_POLL_MS          = 300;
const MAX_SHOWS_PER_SESSION = ${c.maxShowsPerSession};
/* ═══════════════════════════════════════════════════════════════ */

// ── State ────────────────────────────────────────────────────
let _canvas = null, _svg = null, _skipLabel = null, _popups = [];
let _cycleActive = false, _lastTriggeredPath = '', _showCount = 0;

// ── DOM helpers ──────────────────────────────────────────────
function getObjectRect(name) {
  const candidates = document.querySelectorAll('[aria-label="' + name + '"]');
  if (!candidates.length) return null;
  const el = candidates[candidates.length - 1];
  const r = el.getBoundingClientRect();
  return (r.width > 0 || r.height > 0) ? r : null;
}
function getContainerEl() {
  const cands = document.querySelectorAll('[aria-label="' + CONTAINER_ARIA_LABEL + '"]');
  return cands.length ? cands[cands.length - 1] : null;
}

// ── Canvas & SVG layer ───────────────────────────────────────
function ensureLayers() {
  if (!_canvas) {
    _canvas = document.createElement('canvas');
    Object.assign(_canvas.style, { position:'fixed', top:0, left:0, pointerEvents:'none', opacity:0, zIndex: Z_FRONT, transition:'opacity ' + TIMING.dimFadeIn + 'ms ease' });
    document.body.appendChild(_canvas);
  }
  if (!_svg) {
    _svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    Object.assign(_svg.style, { position:'fixed', top:0, left:0, pointerEvents:'none', opacity:0, zIndex: Z_FRONT + 1 });
    document.body.appendChild(_svg);
  }
}

function resizeLayers() {
  const W = window.innerWidth, H = window.innerHeight;
  _canvas.width = W; _canvas.height = H;
  _canvas.style.width = W + 'px'; _canvas.style.height = H + 'px';
  _svg.setAttribute('width', W); _svg.setAttribute('height', H);
}

function paintDim(cutouts) {
  const W = window.innerWidth, H = window.innerHeight;
  const ctx = _canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = DIM_COLOR;
  ctx.fillRect(0, 0, W, H);
  cutouts.forEach(function(r) {
    if (!r) return;
    const p = CUTOUT_PADDING, bl = EDGE_BLUR, cr = CORNER_R;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    if (bl > 0) { ctx.filter = 'blur(' + bl + 'px)'; }
    ctx.beginPath();
    const x = r.left - p, y = r.top - p, w = r.width + p*2, h = r.height + p*2;
    ctx.moveTo(x + cr, y); ctx.lineTo(x + w - cr, y); ctx.quadraticCurveTo(x+w, y, x+w, y+cr);
    ctx.lineTo(x+w, y+h-cr); ctx.quadraticCurveTo(x+w, y+h, x+w-cr, y+h);
    ctx.lineTo(x+cr, y+h); ctx.quadraticCurveTo(x, y+h, x, y+h-cr);
    ctx.lineTo(x, y+cr); ctx.quadraticCurveTo(x, y, x+cr, y);
    ctx.closePath(); ctx.fill(); ctx.restore();
  });
}

// ── Popups ───────────────────────────────────────────────────
function createPopup(kpiRect, cfg) {
  if (!cfg.title && !cfg.info) return null;
  const popup = document.createElement('div');
  const W = window.innerWidth;
  let left = kpiRect.right + CUTOUT_PADDING + POPUP_MARGIN;
  if (left + POPUP_WIDTH > W - 10) left = kpiRect.left - CUTOUT_PADDING - POPUP_MARGIN - POPUP_WIDTH;
  const top = kpiRect.top + CUTOUT_PADDING;
  Object.assign(popup.style, { position:'fixed', left: left+'px', top: top+'px', width: POPUP_WIDTH+'px', background: POPUP_BG, border: '1px solid ' + POPUP_BORDER, borderRadius: POPUP_CORNER_R+'px', padding:'14px 14px 12px', boxSizing:'border-box', fontFamily:'Segoe UI,Arial,sans-serif', zIndex: Z_FRONT+2, opacity:0, transition:'opacity 0.25s ease', overflow:'hidden', backdropFilter:'blur(4px)' });
  const accent = document.createElement('div');
  Object.assign(accent.style, { position:'absolute', top:0, left:0, right:0, height: POPUP_ACCENT_H+'px', background: POPUP_ACCENT_COLOR, borderRadius: POPUP_CORNER_R+'px ' + POPUP_CORNER_R+'px 0 0' });
  popup.appendChild(accent);
  if (cfg.title) {
    const titleEl = document.createElement('div');
    titleEl.textContent = cfg.title;
    Object.assign(titleEl.style, { fontSize:'13px', fontWeight:'700', color: POPUP_TITLE_COLOR, marginBottom:'8px', paddingTop: POPUP_ACCENT_H+'px' });
    popup.appendChild(titleEl);
  }
  if (cfg.info) {
    const infoEl = document.createElement('div');
    infoEl.textContent = cfg.info;
    Object.assign(infoEl.style, { fontSize:'12px', color: POPUP_TEXT_COLOR, lineHeight:'1.5' });
    popup.appendChild(infoEl);
  }
  document.body.appendChild(popup);
  return popup;
}

function removePopups() {
  _popups.forEach(function(p) { if (p && p.parentNode) p.parentNode.removeChild(p); });
  _popups = [];
  _svg.innerHTML = '';
}

// ── Skip label ───────────────────────────────────────────────
function showSkipLabel() {
  if (!_skipLabel) {
    _skipLabel = document.createElement('div');
    Object.assign(_skipLabel.style, { position:'fixed', bottom:'24px', left:'50%', transform:'translateX(-50%)', background:'rgba(255,255,255,0.12)', color:'rgba(255,255,255,0.7)', fontFamily:'Segoe UI,Arial,sans-serif', fontSize:'12px', padding:'6px 18px', borderRadius:'20px', border:'1px solid rgba(255,255,255,0.2)', zIndex: Z_FRONT+3, cursor:'pointer', userSelect:'none' });
    _skipLabel.textContent = 'Click to dismiss';
    document.body.appendChild(_skipLabel);
  }
  _skipLabel.style.opacity = '1';
}
function hideSkipLabel() { if (_skipLabel) _skipLabel.style.opacity = '0'; }

// ── Main animation ───────────────────────────────────────────
function runCycle() {
  if (_cycleActive || _showCount >= MAX_SHOWS_PER_SESSION) return;
  _cycleActive = true; _showCount++;
  ensureLayers(); resizeLayers();
  const showPopups = (MODE === 'informal' && _showCount === 1);
  const rects = KPI_CONFIG.map(function(k) { return getObjectRect(k.name); });
  const containerEl = getContainerEl();
  if (containerEl) { containerEl.style.zIndex = Z_FRONT - 1; containerEl.style.position = 'relative'; }
  document.addEventListener('click', dismissOnClick);
  paintDim([]);
  setTimeout(function() {
    _canvas.style.opacity = '1'; _svg.style.opacity = '1';
    if (showPopups) showSkipLabel();
    let delay = TIMING.dimHold;
    KPI_CONFIG.forEach(function(kpi, i) {
      setTimeout(function() {
        paintDim(rects.slice(0, i+1));
        if (showPopups && rects[i]) {
          setTimeout(function() {
            const p = createPopup(rects[i], kpi);
            _popups.push(p);
            if (p) requestAnimationFrame(function() { p.style.opacity = '1'; });
          }, TIMING.popupDelay);
        }
      }, delay);
      delay += TIMING.cutoutStagger;
    });
    setTimeout(function() {
      if (!showPopups) { dismissAnimation(); }
    }, delay + TIMING.allVisibleHold);
  }, TIMING.dimFadeIn);
}

function dismissAnimation() {
  hideSkipLabel();
  document.removeEventListener('click', dismissOnClick);
  removePopups();
  _canvas.style.opacity = '0'; _svg.style.opacity = '0';
  setTimeout(function() {
    _canvas.style.cssText = _canvas.style.cssText;
    paintDim([]);
    _cycleActive = false;
  }, TIMING.finalFadeOut);
}

function dismissOnClick() { dismissAnimation(); }

// ── URL polling ───────────────────────────────────────────────
function checkUrl() {
  const path = location.href;
  if (path.includes(TRIGGER_PAGE_ID) && path !== _lastTriggeredPath) {
    _lastTriggeredPath = path;
    setTimeout(runCycle, TIMING.initDelay);
  }
}

if (TRIGGER_PAGE_ID) { setInterval(checkUrl, URL_POLL_MS); checkUrl(); }
<\/script>
</body>
</html>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 11. HELP OVERLAY
// ══════════════════════════════════════════════════════════════
{
  id: 'help-overlay',
  name: 'Help Overlay',
  hasPreview: false,
  effectDescription: 'A small ? button that activates a full-screen dim overlay highlighting specific MSTR elements. Hovering over a highlighted area shows an info popup with title and description. Data is loaded from an MSTR metric (format: ariaLabel|Title|Description, items separated by ;;). ⚠ The data source must be a Metric — loading it as an Attribute will result in an empty overlay. The container must be named as configured in the aria-label field.',
  groups: [
    { name: 'Button', open: true, fields: [
      { key: 'btnTooltip',         label: 'Button hover tooltip',                       type: 'text', default: 'Click to activate the help overlay. Then hover over highlighted areas for pop-up help.' },
      { key: 'closeLabel',         label: 'Close button label',                         type: 'text', default: '× Close' },
      { key: 'containerAriaLabel', label: 'Container aria-label (MSTR Name field)',     type: 'text', default: 'HELP_OVERLAY' },
    ]},
    { name: 'Overlay appearance', open: false, fields: [
      { key: 'dimColor',      label: 'Overlay color',              type: 'color',  default: '#06080e' },
      { key: 'dimAlpha',      label: 'Overlay opacity',            type: 'number', default: 0.68, min: 0, max: 1, step: 0.05 },
      { key: 'cutoutPadding', label: 'Cutout padding (px)',        type: 'number', default: 6,  min: 0, max: 30 },
      { key: 'edgeBlur',      label: 'Edge blur (px)',             type: 'number', default: 10, min: 0, max: 40 },
      { key: 'cornerR',       label: 'Cutout corner radius (px)',  type: 'number', default: 6,  min: 0, max: 20 },
    ]},
    { name: 'Hover popup', open: false, fields: [
      { key: 'popupMinWidth', label: 'Popup min width (px)', type: 'number', default: 220, min: 100, max: 800 },
      { key: 'popupMaxWidth', label: 'Popup max width (px)', type: 'number', default: 400, min: 100, max: 800 },
    ]},
  ],
  mstrVars: [
    { key: 'helpData', label: 'Help items — MSTR attribute (ariaLabel|Title|Description;;...)', default: 'Help Overlay Concat Value', fakeValue: '' },
  ],
  generateCode(c, v) {
    const dr = parseInt(c.dimColor.slice(1,3),16);
    const dg = parseInt(c.dimColor.slice(3,5),16);
    const db = parseInt(c.dimColor.slice(5,7),16);
    const dimColor = `rgba(${dr},${dg},${db},${c.dimAlpha})`;
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style id="style-INSTANCE">
  .ho-wrapper-INSTANCE { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; }
  .ho-btn-INSTANCE { width:30px; height:30px; border-radius:50%; background:rgba(255,255,255,0.08); border:1.5px solid rgba(255,255,255,0.28); color:rgba(255,255,255,0.80); font-family:Tahoma,Arial,sans-serif; font-size:16px; font-weight:bold; display:flex; align-items:center; justify-content:center; cursor:pointer; user-select:none; flex-shrink:0; transition:background 0.2s,border-color 0.2s,box-shadow 0.2s,color 0.2s; }
  .ho-btn-INSTANCE:hover { background:rgba(255,255,255,0.17); border-color:rgba(255,255,255,0.60); color:rgba(255,255,255,1); box-shadow:0 0 10px 2px rgba(255,255,255,0.12); }
</style>
</head>
<body>
<!-- [INPUT][DATA] Metric (⚠ must be Metric, not Attribute) — format: ariaLabel|Title|Description;;... -->
<span id="mstr-data-INSTANCE" style="display:none">{[${v.helpData}]}</span>
<div id="ho-root-INSTANCE" class="ho-wrapper-INSTANCE">
  <div id="ho-btn-INSTANCE" class="ho-btn-INSTANCE">?</div>
</div>
<script>
(function () {
  /* ═══════════════════════════════════════════════════════════════
     CONFIGURATION — edit values below
     ═══════════════════════════════════════════════════════════════ */
  var CONFIG = {
    separator: ';;', fieldSep: '|',
    btnTooltip: ${JSON.stringify(c.btnTooltip)},
    closeLabel: ${JSON.stringify(c.closeLabel)},
    cutoutPadding: ${c.cutoutPadding}, edgeBlur: ${c.edgeBlur}, cornerR: ${c.cornerR},
    dimColor: '${dimColor}',
    popupMinWidth: ${c.popupMinWidth}, popupMaxWidth: ${c.popupMaxWidth}, popupMargin: 16, popupCornerR: 8, popupAccentH: 3,
    popupAccentColor: 'rgba(255,255,255,0.55)', popupBg: 'rgba(255,255,255,0.13)',
    popupBorder: 'rgba(255,255,255,0.28)', popupTitleColor: 'rgba(255,255,255,0.97)',
    popupTextColor: 'rgba(255,255,255,0.75)',
    containerAriaLabel: ${JSON.stringify(c.containerAriaLabel)}, zFront: 99990,
  };
  /* ═══════════════════════════════════════════════════════════════ */
  var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  var styleEl = document.getElementById('style-INSTANCE');
  if (styleEl) { styleEl.id = 'style-' + uid; styleEl.textContent = styleEl.textContent.split('INSTANCE').join(uid); }
  ['mstr-data-INSTANCE','ho-root-INSTANCE','ho-btn-INSTANCE'].forEach(function(id) { var el = document.getElementById(id); if (el) el.id = el.id.split('INSTANCE').join(uid); });
  var rootEl = document.getElementById('ho-root-' + uid); if (rootEl) rootEl.className = rootEl.className.split('INSTANCE').join(uid);
  var btnEl  = document.getElementById('ho-btn-'  + uid); if (btnEl)  btnEl.className  = btnEl.className.split('INSTANCE').join(uid);
  var rawData = ((document.getElementById('mstr-data-' + uid) || {}).innerHTML || '').trim().replace(/^["']|["']$/g, '');
  var items = rawData.split(CONFIG.separator).map(function(s){return s.trim();}).filter(function(s){return s.length>0;}).map(function(s){var p=s.split(CONFIG.fieldSep);return{name:(p[0]||'').trim(),title:(p[1]||'').trim(),info:(p[2]||'').trim()};}).filter(function(item){return item.name.length>0;});
  var _canvas=null,_closeBtn=null,_popups=[],_hoveredIdx=-1,_overlayActive=false,_allRects=[],_originalZ='',_mstrContainer=null;
  function getObjectRect(name){var isH=name.indexOf('helpid:')===0;var sel=isH?'[data-help-id="'+name.slice(7)+'"]':'[aria-label="'+name+'"]';var els=document.querySelectorAll(sel);for(var i=0;i<els.length;i++){var el=els[i];if(!isH&&(el.getAttribute('aria-label')||'').indexOf('Drag Icon')===0)continue;var r=el.getBoundingClientRect();if(r.width===0&&r.height===0)continue;return{x:r.left-CONFIG.cutoutPadding,y:r.top-CONFIG.cutoutPadding,w:r.width+CONFIG.cutoutPadding*2,h:r.height+CONFIG.cutoutPadding*2};}return null;}
  function findMstrContainer() { var els=document.querySelectorAll('[aria-label="'+CONFIG.containerAriaLabel+'"]'); for (var i=0;i<els.length;i++){var cs=window.getComputedStyle(els[i]);if(cs.position==='fixed'&&!isNaN(parseInt(cs.zIndex)))return els[i];} return null; }
  function roundedRect(ctx,x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.lineTo(x+w-r,y);ctx.quadraticCurveTo(x+w,y,x+w,y+r);ctx.lineTo(x+w,y+h-r);ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h);ctx.lineTo(x+r,y+h);ctx.quadraticCurveTo(x,y+h,x,y+h-r);ctx.lineTo(x,y+r);ctx.quadraticCurveTo(x,y,x+r,y);ctx.closePath();}
  function renderFrame(rects){var ctx=_canvas.getContext('2d'),vw=_canvas.width,vh=_canvas.height;ctx.clearRect(0,0,vw,vh);ctx.globalCompositeOperation='source-over';ctx.fillStyle=CONFIG.dimColor;ctx.fillRect(0,0,vw,vh);ctx.globalCompositeOperation='destination-out';ctx.filter='blur('+CONFIG.edgeBlur+'px)';for(var i=0;i<rects.length;i++){var r=rects[i];if(!r)continue;ctx.fillStyle='rgba(0,0,0,1)';roundedRect(ctx,r.x,r.y,r.w,r.h,CONFIG.cornerR);ctx.fill();}ctx.filter='none';ctx.globalCompositeOperation='source-over';}
  function calcPopupPos(cutout,popupH){var vw=window.innerWidth,vh=window.innerHeight,m=CONFIG.popupMargin,pw=CONFIG.popupMaxWidth,ph=popupH;var cands=[{x:cutout.x+cutout.w+m,y:cutout.y+cutout.h/2-ph/2},{x:cutout.x+cutout.w/2-pw/2,y:cutout.y+cutout.h+m},{x:cutout.x-pw-m,y:cutout.y+cutout.h/2-ph/2},{x:cutout.x+cutout.w/2-pw/2,y:cutout.y-ph-m}];for(var i=0;i<cands.length;i++){var cd=cands[i];var cx=Math.max(8,Math.min(cd.x,vw-pw-8));var cy=Math.max(8,Math.min(cd.y,vh-ph-8));if(Math.abs(cx-cd.x)<40&&Math.abs(cy-cd.y)<40)return{x:cx,y:cy};}return{x:Math.max(8,Math.min(cands[0].x,vw-pw-8)),y:Math.max(8,Math.min(cands[0].y,vh-ph-8))};}
  function showPopup(index){var el=_popups[index],r=_allRects[index];if(!el||!r)return;el.style.visibility='hidden';el.style.display='block';var pos=calcPopupPos(r,el.offsetHeight);el.style.left=pos.x+'px';el.style.top=pos.y+'px';el.style.visibility='visible';}
  function hidePopup(index){var el=_popups[index];if(el)el.style.display='none';}
  function hideAllPopups(){for(var i=0;i<_popups.length;i++)hidePopup(i);_hoveredIdx=-1;}
  function activateOverlay(){if(_overlayActive)return;_overlayActive=true;_canvas.width=window.innerWidth;_canvas.height=window.innerHeight;_allRects=items.map(function(item){return getObjectRect(item.name);});_mstrContainer=findMstrContainer();if(_mstrContainer){_originalZ=window.getComputedStyle(_mstrContainer).zIndex;_mstrContainer.style.zIndex=CONFIG.zFront;}renderFrame(_allRects);_canvas.style.opacity='1';_canvas.style.pointerEvents='all';_closeBtn.style.opacity='1';_closeBtn.style.pointerEvents='auto';}
  function dismissOverlay(){if(!_overlayActive)return;_overlayActive=false;hideAllPopups();_canvas.style.opacity='0';_canvas.style.pointerEvents='none';_closeBtn.style.opacity='0';_closeBtn.style.pointerEvents='none';_canvas.getContext('2d').clearRect(0,0,_canvas.width,_canvas.height);if(_mstrContainer)_mstrContainer.style.zIndex=_originalZ;}
  function init() {
    var btn = document.getElementById('ho-btn-' + uid);
    var btnTip = document.createElement('div');
    btnTip.style.cssText = 'position:fixed;background:rgba(15,27,45,0.95);border:1px solid #2e3f55;border-radius:6px;padding:6px 10px;font-family:Tahoma,Arial,sans-serif;font-size:11px;color:#DEDEDE;pointer-events:none;opacity:0;z-index:99994;box-shadow:0 2px 8px rgba(0,0,0,0.5);max-width:200px;white-space:normal;text-align:center;line-height:1.4;';
    btnTip.textContent = CONFIG.btnTooltip;
    document.body.appendChild(btnTip);
    btn.addEventListener('mouseenter', function(){var r=btn.getBoundingClientRect();var tw=btnTip.offsetWidth||160,th=btnTip.offsetHeight||36;var tx=r.left+r.width/2-tw/2,ty=r.top-th-8;if(tx<4)tx=4;if(tx+tw>window.innerWidth-4)tx=window.innerWidth-tw-4;if(ty<4)ty=r.bottom+8;btnTip.style.left=tx+'px';btnTip.style.top=ty+'px';btnTip.style.opacity='1';});
    btn.addEventListener('mouseleave', function(){btnTip.style.opacity='0';});
    btn.addEventListener('click', function(e){e.stopPropagation();btnTip.style.opacity='0';activateOverlay();});
    _canvas = document.createElement('canvas');
    _canvas.style.cssText = 'position:fixed;inset:0;z-index:99990;pointer-events:none;opacity:0;transition:opacity 350ms ease;';
    document.body.appendChild(_canvas);
    _closeBtn = document.createElement('div');
    _closeBtn.textContent = CONFIG.closeLabel;
    _closeBtn.style.cssText = 'position:fixed;top:20px;right:24px;z-index:99993;opacity:0;pointer-events:none;font-family:Tahoma,Arial,sans-serif;font-size:13px;font-weight:500;color:rgba(255,255,255,0.85);letter-spacing:0.05em;padding:6px 16px;border:1px solid rgba(255,255,255,0.35);border-radius:20px;background:rgba(255,255,255,0.08);backdrop-filter:blur(4px);transition:opacity 300ms ease,background 0.2s;cursor:pointer;user-select:none;';
    _closeBtn.addEventListener('mouseover', function(){_closeBtn.style.background='rgba(255,255,255,0.16)';});
    _closeBtn.addEventListener('mouseout',  function(){_closeBtn.style.background='rgba(255,255,255,0.08)';});
    _closeBtn.addEventListener('click', function(e){e.stopPropagation();dismissOverlay();});
    document.body.appendChild(_closeBtn);
    items.forEach(function(item){
      if(!item.title&&!item.info){_popups.push(null);return;}
      var el=document.createElement('div');
      el.style.cssText='position:fixed;min-width:'+CONFIG.popupMinWidth+'px;max-width:'+CONFIG.popupMaxWidth+'px;background:'+CONFIG.popupBg+';border:1px solid '+CONFIG.popupBorder+';border-radius:'+CONFIG.popupCornerR+'px;z-index:99993;display:none;pointer-events:none;overflow:hidden;box-shadow:0 8px 32px rgba(0,0,0,0.35);backdrop-filter:blur(16px);';
      var accent=document.createElement('div');accent.style.cssText='height:'+CONFIG.popupAccentH+'px;background:'+CONFIG.popupAccentColor+';width:100%;';
      var content=document.createElement('div');content.style.cssText='padding:10px 12px 12px;';
      var titleEl=document.createElement('div');titleEl.innerHTML=item.title||item.name;titleEl.style.cssText='color:'+CONFIG.popupTitleColor+';font-family:Tahoma,Arial,sans-serif;font-size:16px;font-weight:600;letter-spacing:0.03em;margin-bottom:6px;line-height:1.3;';
      var textEl=document.createElement('div');textEl.innerHTML=item.info;textEl.style.cssText='color:'+CONFIG.popupTextColor+';font-family:Tahoma,Arial,sans-serif;font-size:13px;line-height:1.5;font-weight:400;';
      content.appendChild(titleEl);content.appendChild(textEl);el.appendChild(accent);el.appendChild(content);
      document.body.appendChild(el);_popups.push(el);
    });
    _canvas.addEventListener('mousemove', function(e){if(!_overlayActive)return;var x=e.clientX,y=e.clientY,found=-1;for(var i=0;i<_allRects.length;i++){var r=_allRects[i];if(r&&x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h){found=i;break;}}if(found!==_hoveredIdx){if(_hoveredIdx>=0)hidePopup(_hoveredIdx);_hoveredIdx=found;if(found>=0)showPopup(found);}});
    _canvas.addEventListener('mouseleave', function(){if(_hoveredIdx>=0)hidePopup(_hoveredIdx);_hoveredIdx=-1;});
    _canvas.addEventListener('click', function(){dismissOverlay();});
    document.addEventListener('keydown', function(e){if(e.key==='Escape')dismissOverlay();});
  }
  if (document.readyState==='loading'){document.addEventListener('DOMContentLoaded',init);}else{init();}
})();
<\/script>
</body>
</html>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 12. FILTER SUMMARY
// ══════════════════════════════════════════════════════════════
{
  id: 'filter-summary',
  name: 'Filter Summary',
  hasPreview: true,
  effectDescription: 'Displays the currently active filter selection with a funnel icon and an engraved text effect. ⚠ Each attribute must have exactly one value selected at any given time — configure the linked MSTR filter for single-value selection only.',
  groups: [
    { name: 'Text', open: true, fields: [
      { key: 'fontFamily', label: 'Font family',    type: 'text',   default: 'Tahoma, Geneva, Verdana, sans-serif' },
      { key: 'fontSize',   label: 'Font size (px)', type: 'number', default: 18, min: 8, max: 72 },
      { key: 'fontWeight', label: 'Font weight',    type: 'select', default: '400', options: [{v:'300',l:'300 — Light'},{v:'400',l:'400 — Regular'},{v:'600',l:'600 — Semi-bold'},{v:'700',l:'700 — Bold'}] },
      { key: 'color',      label: 'Text color',     type: 'color',  default: '#DEDEDE' },
      { key: 'alignment',  label: 'Alignment',      type: 'select', default: 'flex-end', options: [{v:'flex-start',l:'Left'},{v:'center',l:'Center'},{v:'flex-end',l:'Right'}] },
    ]},
    { name: 'Engraving effect', open: false, fields: [
      { key: 'surfaceScale',     label: 'Surface scale (negative = carved in)', type: 'number', default: -6,  min: -20, max: 20,  step: 0.5 },
      { key: 'specularConstant', label: 'Specular constant',                    type: 'number', default: 2.2, min: 0,   max: 10,  step: 0.1 },
      { key: 'specularExponent', label: 'Specular exponent',                    type: 'number', default: 22,  min: 1,   max: 50 },
      { key: 'lightX',           label: 'Light X position',                     type: 'number', default: 50 },
      { key: 'lightY',           label: 'Light Y position',                     type: 'number', default: -80 },
      { key: 'lightZ',           label: 'Light Z position',                     type: 'number', default: 60 },
      { key: 'bumpBlur',         label: 'Bump blur radius',                     type: 'number', default: 1.5, min: 0, max: 10, step: 0.5 },
    ]},
    { name: 'Tooltip', open: false, fields: [
      { key: 'tooltipText', label: 'Hover tooltip text', type: 'text', default: 'These are the current filter settings. To change, please use the Chapter Filter.' },
    ]},
  ],
  mstrVars: [
    { key: 'filterValue', label: 'Filter attribute (one value at a time)', default: 'Platform', fakeValue: 'Linear TV' },
  ],
  generateCode(c, v) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style id="engrave-style-INSTANCE">
  .engrave-wrap-INSTANCE {
    width:100%; height:100%; display:flex; flex-direction:row-reverse;
    align-items:center; justify-content:flex-start; gap:16px;
    box-sizing:border-box; padding:8px 8px;
    background:transparent;
  }
  .engrave-icon-INSTANCE { flex-shrink:0; display:flex; align-items:center; opacity:0.7; }
  .engrave-text-INSTANCE { display:flex; flex-direction:column; align-items:flex-end; }
  .engrave-line-INSTANCE {
    filter:url(#engrave-filter-INSTANCE);
    line-height:1.7; font-family:'Segoe UI',Tahoma,Geneva,Verdana,sans-serif;
    font-size:18px; font-weight:400; color:#DEDEDE;
  }
</style>
</head>
<body>
<svg width="0" height="0" style="position:absolute" id="engrave-svg-INSTANCE">
  <defs>
    <filter id="engrave-filter-INSTANCE" x="-10%" y="-30%" width="120%" height="160%" color-interpolation-filters="sRGB">
      <feGaussianBlur in="SourceAlpha" stdDeviation="1.5" result="bump"/>
      <feSpecularLighting in="bump" surfaceScale="-6" specularConstant="2.2" specularExponent="22" lighting-color="white" result="specular">
        <fePointLight x="50" y="-80" z="60"/>
      </feSpecularLighting>
      <feComposite in="specular" in2="SourceAlpha" operator="in" result="specularClipped"/>
      <feBlend in="SourceGraphic" in2="specularClipped" mode="screen" result="blended"/>
      <feGaussianBlur in="SourceAlpha" stdDeviation="1" result="shadowBlur"/>
      <feOffset in="shadowBlur" dx="1" dy="2" result="shadowOffset"/>
      <feFlood flood-color="rgba(0,0,0,0.95)" result="shadowColor"/>
      <feComposite in="shadowColor" in2="shadowOffset" operator="in" result="shadow"/>
      <feMerge><feMergeNode in="shadow"/><feMergeNode in="blended"/></feMerge>
    </filter>
  </defs>
</svg>
<div class="engrave-wrap-INSTANCE">
  <div class="engrave-icon-INSTANCE">
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="#DEDEDE" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>
    </svg>
  </div>
  <!-- [INPUT][DATA] Attribute — single value; the linked MSTR filter must allow single-value selection only -->
  <div class="engrave-text-INSTANCE">
    <div class="engrave-line-INSTANCE">{[${v.filterValue}]}</div>
  </div>
</div>
<script>
(function () {
  /* ═══════════════════════════════════════════════════════════════
     CONFIGURATION — edit values below
     ═══════════════════════════════════════════════════════════════ */
  var CONFIG = {
    fontFamily:       ${JSON.stringify(c.fontFamily)},
    fontSize:         ${JSON.stringify(c.fontSize + 'px')},
    fontWeight:       ${JSON.stringify(c.fontWeight)},
    color:            ${JSON.stringify(c.color)},
    alignment:        ${JSON.stringify(c.alignment)},
    surfaceScale:     ${c.surfaceScale},
    specularConstant: ${c.specularConstant},
    specularExponent: ${c.specularExponent},
    lightX:           ${c.lightX},
    lightY:           ${c.lightY},
    lightZ:           ${c.lightZ},
    bumpBlur:         ${c.bumpBlur},
    tooltipText:      ${JSON.stringify(c.tooltipText)},
  };
  /* ═══════════════════════════════════════════════════════════════ */

  var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

  var styleEl = document.getElementById('engrave-style-INSTANCE');
  if (styleEl) { styleEl.id = 'engrave-style-' + uid; styleEl.textContent = styleEl.textContent.split('INSTANCE').join(uid); }

  var svgEl = document.getElementById('engrave-svg-INSTANCE');
  if (svgEl) {
    svgEl.id = 'engrave-svg-' + uid;
    svgEl.innerHTML = svgEl.innerHTML.split('INSTANCE').join(uid);
    var filterEl = svgEl.querySelector('filter');
    if (filterEl) {
      var spec = filterEl.querySelector('feSpecularLighting');
      if (spec) { spec.setAttribute('surfaceScale', CONFIG.surfaceScale); spec.setAttribute('specularConstant', CONFIG.specularConstant); spec.setAttribute('specularExponent', CONFIG.specularExponent); }
      var light = filterEl.querySelector('fePointLight');
      if (light) { light.setAttribute('x', CONFIG.lightX); light.setAttribute('y', CONFIG.lightY); light.setAttribute('z', CONFIG.lightZ); }
      var firstBlur = filterEl.querySelector('feGaussianBlur');
      if (firstBlur) firstBlur.setAttribute('stdDeviation', CONFIG.bumpBlur);
    }
  }

  document.querySelectorAll('[class*="INSTANCE"]').forEach(function (el) {
    el.className = el.className.split('INSTANCE').join(uid);
  });

  var textBlock = document.querySelector('.engrave-text-' + uid);
  if (textBlock) textBlock.style.alignItems = CONFIG.alignment;

  document.querySelectorAll('.engrave-line-' + uid).forEach(function (el) {
    el.style.fontFamily = CONFIG.fontFamily;
    el.style.fontSize   = CONFIG.fontSize;
    el.style.fontWeight = CONFIG.fontWeight;
    el.style.color      = CONFIG.color;
  });

  var tooltip = document.createElement('div');
  tooltip.style.cssText = 'position:fixed;background:rgba(30,30,30,0.92);color:#DEDEDE;font-family:Segoe UI,Tahoma,sans-serif;font-size:12px;padding:7px 11px;border-radius:4px;pointer-events:none;opacity:0;transition:opacity 0.15s ease;z-index:9999;max-width:260px;line-height:1.5;box-shadow:0 2px 8px rgba(0,0,0,0.5);';
  tooltip.textContent = CONFIG.tooltipText;
  document.body.appendChild(tooltip);

  var wrapEl = document.querySelector('.engrave-wrap-' + uid);
  if (wrapEl) {
    wrapEl.addEventListener('mousemove', function (e) { tooltip.style.left=(e.clientX+14)+'px'; tooltip.style.top=(e.clientY+14)+'px'; tooltip.style.opacity='1'; });
    wrapEl.addEventListener('mouseleave', function () { tooltip.style.opacity='0'; });
  }
})();
<\/script>
</body>
</html>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 13. LAST DATA UPDATE INFO
// ══════════════════════════════════════════════════════════════
{
  id: 'last-data-update',
  name: 'Last Data Update Info',
  hasPreview: true,
  effectDescription: 'Displays the most recent date for which data has been loaded, with a calendar icon and an engraved text effect. The label and the MSTR date value appear on two lines. The value can also come from a grid on the page (e.g. its last row).',
  groups: [
    { name: 'Text', open: true, fields: [
      { key: 'label',      label: 'Label (first line)',  type: 'text',   default: 'Last update' },
      { key: 'fontFamily', label: 'Font family',         type: 'text',   default: 'Tahoma, Geneva, Verdana, sans-serif' },
      { key: 'fontSize',   label: 'Font size (px)',      type: 'number', default: 18, min: 8, max: 72 },
      { key: 'fontWeight', label: 'Font weight',         type: 'select', default: '400', options: [{v:'300',l:'300 — Light'},{v:'400',l:'400 — Regular'},{v:'600',l:'600 — Semi-bold'},{v:'700',l:'700 — Bold'}] },
      { key: 'color',      label: 'Text color',          type: 'color',  default: '#DEDEDE' },
    ]},
    { name: 'Data source', open: true, fields: [
      { key: 'dataSource',     label: 'Read value from',          type: 'select', default: 'field', options: [{v:'field',l:'MSTR attribute / metric (field below)'},{v:'grid',l:'Grid visualization on the page'}] },
      { key: 'gridName',       label: 'Grid: title (aria-label)', type: 'text',   default: 'DS Customers' },
      { key: 'gridColumn',     label: 'Grid: column (header name; empty = last attribute column)', type: 'text', default: 'Period Label' },
      { key: 'gridRow',        label: 'Grid: row to use',         type: 'select', default: 'last', options: [{v:'last',l:'Last row'},{v:'first',l:'First row'},{v:'latest',l:'Highest value (2026-12, 2026-W40, 2026-12-31 …) — ignores grid sorting'}] },
      { key: 'gridSkip',       label: 'Grid: go back by N rows (1 = leave out the newest period, e.g. not yet complete)', type: 'number', default: 0, min: 0, max: 100 },
      { key: 'gridTotalLabel', label: 'Grid: skip rows labelled (Total row; empty = keep all)', type: 'text', default: 'Total' },
      { key: 'gridHide',       label: 'Grid: hide it (stays on the page as data source)', type: 'boolean', default: false },
    ]},
    { name: 'Engraving effect', open: false, fields: [
      { key: 'surfaceScale',     label: 'Surface scale (negative = carved in)', type: 'number', default: -6,  min: -20, max: 20,  step: 0.5 },
      { key: 'specularConstant', label: 'Specular constant',                    type: 'number', default: 2.2, min: 0,   max: 10,  step: 0.1 },
      { key: 'specularExponent', label: 'Specular exponent',                    type: 'number', default: 22,  min: 1,   max: 50 },
      { key: 'lightX',           label: 'Light X position',                     type: 'number', default: 50 },
      { key: 'lightY',           label: 'Light Y position',                     type: 'number', default: -80 },
      { key: 'lightZ',           label: 'Light Z position',                     type: 'number', default: 60 },
      { key: 'bumpBlur',         label: 'Bump blur radius',                     type: 'number', default: 1.5, min: 0, max: 10, step: 0.5 },
    ]},
    { name: 'Tooltip', open: false, fields: [
      { key: 'tooltipText', label: 'Hover tooltip text', type: 'text', default: 'Shows the most recent date for which data has been loaded into the dashboard.' },
    ]},
  ],
  mstrVars: [
    { key: 'dateVar', label: 'Date/time attribute or metric', default: 'Timeinterval with Name - Last Complete', fakeValue: 'Mon, 16 Jun 2026' },
  ],
  generateCode(c, v) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style id="engrave-style-INSTANCE">
  .engrave-wrap-INSTANCE {
    width:100%; height:100%; display:flex; flex-direction:row-reverse;
    align-items:center; justify-content:flex-start; gap:16px;
    box-sizing:border-box; padding:8px 8px;
    background:transparent;
  }
  .engrave-icon-INSTANCE { flex-shrink:0; display:flex; align-items:center; opacity:0.7; }
  .engrave-text-INSTANCE { display:flex; flex-direction:column; align-items:flex-end; justify-content:center; }
  .engrave-line-INSTANCE {
    filter:url(#engrave-filter-INSTANCE);
    line-height:1.7; font-family:'Segoe UI',Tahoma,Geneva,Verdana,sans-serif;
    font-size:18px; font-weight:400; color:#DEDEDE; text-align:right;
  }
</style>
</head>
<body>
<svg width="0" height="0" style="position:absolute" id="engrave-svg-INSTANCE">
  <defs>
    <filter id="engrave-filter-INSTANCE" x="-10%" y="-30%" width="120%" height="160%" color-interpolation-filters="sRGB">
      <feGaussianBlur in="SourceAlpha" stdDeviation="1.5" result="bump"/>
      <feSpecularLighting in="bump" surfaceScale="-6" specularConstant="2.2" specularExponent="22" lighting-color="white" result="specular">
        <fePointLight x="50" y="-80" z="60"/>
      </feSpecularLighting>
      <feComposite in="specular" in2="SourceAlpha" operator="in" result="specularClipped"/>
      <feBlend in="SourceGraphic" in2="specularClipped" mode="screen" result="blended"/>
      <feGaussianBlur in="SourceAlpha" stdDeviation="1" result="shadowBlur"/>
      <feOffset in="shadowBlur" dx="1" dy="2" result="shadowOffset"/>
      <feFlood flood-color="rgba(0,0,0,0.95)" result="shadowColor"/>
      <feComposite in="shadowColor" in2="shadowOffset" operator="in" result="shadow"/>
      <feMerge><feMergeNode in="shadow"/><feMergeNode in="blended"/></feMerge>
    </filter>
  </defs>
</svg>
<div class="engrave-wrap-INSTANCE">
  <div class="engrave-icon-INSTANCE">
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="#DEDEDE" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
      <line x1="16" y1="2" x2="16" y2="6"/>
      <line x1="8" y1="2" x2="8" y2="6"/>
      <line x1="3" y1="10" x2="21" y2="10"/>
    </svg>
  </div>
  <!-- [INPUT][DATA] Attribute or Metric — single date/time value, e.g. "Mon, 16 Jun 2026" -->
  <div class="engrave-text-INSTANCE">
    <div class="engrave-line-INSTANCE" id="engrave-content-INSTANCE">${c.label}<br>${c.dataSource === 'grid' ? '<span class="engrave-value-INSTANCE"></span>' : '{[' + v.dateVar + ']}'}</div>
  </div>
</div>
<script>
(function () {
  /* ═══════════════════════════════════════════════════════════════
     CONFIGURATION — edit values below
     ═══════════════════════════════════════════════════════════════ */
  var CONFIG = {
    fontFamily:       ${JSON.stringify(c.fontFamily)},
    fontSize:         ${JSON.stringify(c.fontSize + 'px')},
    fontWeight:       ${JSON.stringify(c.fontWeight)},
    color:            ${JSON.stringify(c.color)},
    surfaceScale:     ${c.surfaceScale},
    specularConstant: ${c.specularConstant},
    specularExponent: ${c.specularExponent},
    lightX:           ${c.lightX},
    lightY:           ${c.lightY},
    lightZ:           ${c.lightZ},
    bumpBlur:         ${c.bumpBlur},
    // value source: "field" = MSTR field in the HTML above, "grid" = grid on the page
    dataSource:       ${JSON.stringify(c.dataSource)},
    gridName:         ${JSON.stringify(c.gridName)},   // grid title (aria-label)
    gridColumn:       ${JSON.stringify(c.gridColumn)},   // column header, "" = last attribute column
    gridRow:          ${JSON.stringify(c.gridRow)},   // "last" | "first" | "latest" (highest value)
    gridSkip:         ${c.gridSkip},   // go back by N rows
    gridTotalLabel:   ${JSON.stringify(c.gridTotalLabel)},   // rows to skip
    gridHide:         ${c.gridHide},
    tooltipText:      ${JSON.stringify(c.tooltipText)},
  };
  /* ═══════════════════════════════════════════════════════════════ */

  var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

  var styleEl = document.getElementById('engrave-style-INSTANCE');
  if (styleEl) { styleEl.id = 'engrave-style-' + uid; styleEl.textContent = styleEl.textContent.split('INSTANCE').join(uid); }

  var svgEl = document.getElementById('engrave-svg-INSTANCE');
  if (svgEl) {
    svgEl.id = 'engrave-svg-' + uid;
    svgEl.innerHTML = svgEl.innerHTML.split('INSTANCE').join(uid);
    var filterEl = svgEl.querySelector('filter');
    if (filterEl) {
      var spec = filterEl.querySelector('feSpecularLighting');
      if (spec) { spec.setAttribute('surfaceScale', CONFIG.surfaceScale); spec.setAttribute('specularConstant', CONFIG.specularConstant); spec.setAttribute('specularExponent', CONFIG.specularExponent); }
      var light = filterEl.querySelector('fePointLight');
      if (light) { light.setAttribute('x', CONFIG.lightX); light.setAttribute('y', CONFIG.lightY); light.setAttribute('z', CONFIG.lightZ); }
      var firstBlur = filterEl.querySelector('feGaussianBlur');
      if (firstBlur) firstBlur.setAttribute('stdDeviation', CONFIG.bumpBlur);
    }
  }

  document.querySelectorAll('[class*="INSTANCE"]').forEach(function (el) { el.className = el.className.split('INSTANCE').join(uid); });
  document.querySelectorAll('[id*="INSTANCE"]').forEach(function (el) { el.id = el.id.split('INSTANCE').join(uid); });

  document.querySelectorAll('.engrave-line-' + uid).forEach(function (el) {
    el.style.fontFamily = CONFIG.fontFamily;
    el.style.fontSize   = CONFIG.fontSize;
    el.style.fontWeight = CONFIG.fontWeight;
    el.style.color      = CONFIG.color;
  });

  var tooltip = document.createElement('div');
  tooltip.style.cssText = 'position:fixed;background:rgba(30,30,30,0.92);color:#DEDEDE;font-family:Segoe UI,Tahoma,sans-serif;font-size:12px;padding:7px 11px;border-radius:4px;pointer-events:none;opacity:0;transition:opacity 0.15s ease;z-index:9999;max-width:260px;line-height:1.5;box-shadow:0 2px 8px rgba(0,0,0,0.5);';
  tooltip.textContent = CONFIG.tooltipText;
  document.body.appendChild(tooltip);

  var wrapEl = document.querySelector('.engrave-wrap-' + uid);
  if (wrapEl) {
    wrapEl.addEventListener('mousemove', function (e) { tooltip.style.left=(e.clientX+14)+'px'; tooltip.style.top=(e.clientY+14)+'px'; tooltip.style.opacity='1'; });
    wrapEl.addEventListener('mouseleave', function () { tooltip.style.opacity='0'; });
  }
${c.dataSource === 'grid' ? `
${GRID_JS}
  /* returns { value, warn } */
  function readGridValue() {
    if (!window.mstrmojo) return { value: '2026-12', warn: '' };  // outside MSTR (configurator preview) → sample
    var g = mstrGridRead(CONFIG.gridName, false, CONFIG.gridHide);
    if (!g) return { value: '', warn: 'Grid "' + CONFIG.gridName + '" not found on this page \\u2014 check its title' };
    if (g.warn) return { value: '', warn: g.warn };
    var attrCols = g.attrCols || [], want = String(CONFIG.gridColumn || '').trim();
    var ai = want ? mstrGridCol(attrCols, want) : attrCols.length - 1, mi = want && ai < 0 ? mstrGridCol(g.cols, want) : -1;
    if (ai < 0 && mi < 0) return { value: '', warn: 'Column "' + want + '" not in grid "' + CONFIG.gridName + '" (has: ' + attrCols.concat(g.cols).join(', ') + ')' };
    var tot = String(CONFIG.gridTotalLabel || '').trim().toLowerCase(), list = [];
    g.rows.forEach(function (r) {
      if (tot && r.attrs.some(function (x) { return (x || '').toLowerCase() === tot; })) return;
      var val = ai >= 0 ? r.attrs[ai] : r.vals[mi];
      if (val) list.push(val);
    });
    if (CONFIG.gridRow === 'latest') {
      list = list.filter(function (x, k) { return list.indexOf(x) === k; });
      list.sort(function (x, y) { return x.localeCompare(y, undefined, { numeric: true }); });
    }
    if (CONFIG.gridRow !== 'first') list.reverse();
    var res = list[CONFIG.gridSkip];
    return res ? { value: res, warn: '' } : { value: '', warn: 'Grid "' + CONFIG.gridName + '" has no value for the chosen row' };
  }
  function renderGridValue() {
    var res = readGridValue(), valEl = document.querySelector('.engrave-value-' + uid);
    if (valEl) valEl.textContent = res.value || '\\u2014';
    tooltip.textContent = res.warn || CONFIG.tooltipText;  // the reason for a missing value is shown on hover
  }
  renderGridValue();
  if (window.mstrmojo) mstrGridWatch(renderGridValue, 'engrave-wrap-' + uid);
` : ''}})();
<\/script>
</body>
</html>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 14. TREND LINE CHART
// ══════════════════════════════════════════════════════════════
{
  id: 'trend-line-chart',
  name: 'Trend Line Chart',
  hasPreview: true,
  description: 'Compact line or bar chart (e.g. UAA trend, histogram) that opens scrolled to the latest data. Horizontal scroll / drag / wheel to see history. Data from separator-joined concats OR straight from a grid on the page (page selectors work).',
  effectDescription: 'Smooth line chart with area fill and value labels — or a bar chart (Chart type: Bars), e.g. for a histogram. Unlike native MSTR charts it opens scrolled to the RIGHT (latest data) and stays pinned there on resize. Drag, mouse wheel or the scrollbar reveal history; the » button jumps back to the latest point.',
  groups: [
    { name: 'Basic', open: true, fields: [
      { key: 'chartType',       label: 'Chart type',                 type: 'select',  default: 'line', options: [{v:'line',l:'Line'},{v:'bars',l:'Bars'}] },
      { key: 'title',           label: 'Title (empty = no header)',  type: 'text',    default: 'UAA' },
      { key: 'titleColor',      label: 'Title color',                type: 'color',   default: '#919FB4' },
      { key: 'headerValueShow', label: 'Show last value + change in header', type: 'boolean', default: true },
      { key: 'separator',       label: 'Data separator (MSTR concat)', type: 'text',  default: ';' },
      { key: 'valueFormat',     label: 'Value label format',         type: 'select',  default: 'compact', options: [{v:'compact',l:'Compact (3.03M)'},{v:'full',l:'Full (3,031,235)'},{v:'percent',l:'Percent (50%) — values without a % sign are ×100'}] },
      { key: 'decimals',        label: 'Decimal places',             type: 'number',  default: 2, min: 0, max: 4 },
      { key: 'helpId',          label: 'Help Overlay ID (leave empty to skip)', type: 'text', default: '' },
    ]},
    { name: 'Data source', open: true, fields: [
      { key: 'dataSource',      label: 'Read data from',             type: 'select',  default: 'concat', options: [{v:'concat',l:'MSTR concat metrics (spans below)'},{v:'grid',l:'Grid visualization on the page'}] },
      { key: 'gridName',        label: 'Grid: title (aria-label)',   type: 'text',    default: 'Visualization 1' },
      { key: 'gridColumn',      label: 'Grid: value column (header name; empty = 1st metric column)', type: 'text', default: '' },
      { key: 'gridRowAttr',     label: 'Grid: use only rows where this attribute column (header; empty = all rows) …', type: 'text', default: '' },
      { key: 'gridRowValue',    label: '… has this value (a period present in the grid only with other values counts as 0)', type: 'text', default: '0' },
      { key: 'gridTotalLabel',  label: 'Grid: skip rows labelled (Total row; empty = keep all)', type: 'text', default: 'Total' },
      { key: 'gridEmptyLabel',  label: 'Grid: label for a row with an empty attribute (empty = skip that row)', type: 'text', default: 'No option' },
      { key: 'gridEmptyZero',   label: 'Grid: empty cells count as 0', type: 'boolean', default: true },
      { key: 'gridHide',        label: 'Grid: hide it (stays on the page as data source)', type: 'boolean', default: false },
      { key: 'fillMissing',     label: 'Missing periods (between the first and last one)', type: 'select', default: 'none', options: [{v:'none',l:'Leave out (only periods in the data)'},{v:'zero',l:'Fill with 0'},{v:'gap',l:'Gap in the line (N/A)'}] },
    ]},
    { name: 'Scrolling', open: true, fields: [
      { key: 'scrollEnable',    label: 'Allow scrolling (off = always fit all data into the box)', type: 'boolean', default: true },
      { key: 'startPosition',   label: 'Initial position',           type: 'select',  default: 'right', options: [{v:'right',l:'Right — latest data'},{v:'left',l:'Left — oldest data'},{v:'today',l:'Centered on today (day / week / month by the labels)'}] },
      { key: 'visiblePoints',   label: 'Points visible at once',     type: 'number',  default: 14, min: 3, max: 200 },
      { key: 'minPointSpacing', label: 'Min. spacing between points (px)', type: 'number', default: 28, min: 6, max: 200 },
      { key: 'wheelScroll',     label: 'Mouse wheel scrolls horizontally', type: 'boolean', default: true },
      { key: 'dragScroll',      label: 'Drag to scroll',             type: 'boolean', default: true },
    ]},
    { name: 'Line', open: true, fields: [
      { key: 'lineColor',       label: 'Line / bar color',           type: 'color',   default: '#FF7F27' },
      { key: 'lineWidth',       label: 'Line width (px)',            type: 'number',  default: 2.5, min: 1, max: 8, step: 0.5 },
      { key: 'smooth',          label: 'Smooth curve',               type: 'boolean', default: true },
      { key: 'areaFill',        label: 'Gradient area under line',   type: 'boolean', default: true },
      { key: 'areaOpacity',     label: 'Area opacity (0–1)',         type: 'number',  default: 0.28, min: 0, max: 1, step: 0.02 },
      { key: 'dotShow',         label: 'Show points',                type: 'boolean', default: true },
      { key: 'dotRadius',       label: 'Point radius (px)',          type: 'number',  default: 3.5, min: 1, max: 10, step: 0.5 },
      { key: 'lastPulse',       label: 'Pulsing halo on last point', type: 'boolean', default: true },
    ]},
    { name: 'Bars', open: false, fields: [
      { key: 'barWidth',        label: 'Bar width (% of slot)',      type: 'number',  default: 60, min: 10, max: 100 },
      { key: 'barRadius',       label: 'Top corner radius (px)',     type: 'number',  default: 2, min: 0, max: 20 },
      { key: 'barAltLabels',    label: 'Bars in 2nd color: X labels (comma-separated, e.g. No option)', type: 'text', default: '' },
      { key: 'barAltColor',     label: 'Bar 2nd color',              type: 'color',   default: '#5C5C5C' },
    ]},
    { name: 'Labels & axes', open: true, fields: [
      { key: 'valueLabels',     label: 'Value labels',               type: 'select',  default: 'all', options: [{v:'all',l:'All (thinned when crowded)'},{v:'minmax',l:'Min, max and last'},{v:'last',l:'Last only'},{v:'none',l:'None'}] },
      { key: 'labelColor',      label: 'Value label color',          type: 'color',   default: '#DEDEDE' },
      { key: 'labelFontSize',   label: 'Value label size (px)',      type: 'number',  default: 10, min: 7, max: 18 },
      { key: 'xLabelColor',     label: 'X-axis label color',         type: 'color',   default: '#919FB4' },
      { key: 'xLabelFontSize',  label: 'X-axis label size (px)',     type: 'number',  default: 10, min: 7, max: 18 },
      { key: 'xLabelRotate',    label: 'X-axis label rotation',      type: 'select',  default: '0', options: [{v:'0',l:'Horizontal (thinned)'},{v:'-45',l:'-45°'},{v:'-90',l:'Vertical'}] },
      { key: 'yAxisShow',       label: 'Show Y-axis labels',         type: 'boolean', default: true },
      { key: 'gridShow',        label: 'Show horizontal gridlines',  type: 'boolean', default: true },
      { key: 'yFromZero',       label: 'Y-axis starts at zero',      type: 'boolean', default: false },
    ]},
    { name: 'Expand', open: false, fields: [
      { key: 'expandShow',          label: 'Show expand button (⤢) in header', type: 'boolean', default: true },
      { key: 'expandSize',          label: 'Expanded size (% of window)',      type: 'number',  default: 90, min: 50, max: 100 },
      { key: 'expandVisiblePoints', label: 'Points visible when expanded',     type: 'number',  default: 40, min: 3, max: 400 },
      { key: 'expandFitDefault',    label: 'Expanded view opens in',           type: 'select',  default: 'scroll', options: [{v:'scroll',l:'Scroll (latest data)'},{v:'fit',l:'Fit all data'}] },
    ]},
    { name: 'Title tooltip', open: false, fields: [
      { key: 'tipShow',      label: 'Show tooltip on title hover', type: 'boolean',  default: false },
      { key: 'tipHtml',      label: 'Tooltip body (HTML) — {VALUE1}, {VALUE2} from MSTR; {LAST}, {PERIOD}, {CHANGE} from chart', type: 'textarea', default: 'Live TV users create<ul style="margin:6px 0 0 0;padding-left:16px;"><li><strong style="color:#FF7F27;">{VALUE1}</strong> of all Total Platform users</li><li><strong style="color:#FF7F27;">{VALUE2}</strong> of Linear TV users</li></ul>' },
      { key: 'tipFont',      label: 'Tooltip font',                type: 'text',     default: 'Tahoma, Arial, sans-serif' },
      { key: 'tipFontSize',  label: 'Tooltip font size',           type: 'text',     default: '12px' },
      { key: 'tipTextColor', label: 'Tooltip text color',          type: 'color',    default: '#b0bec5' },
    ]},
    { name: 'Card', open: false, fields: [
      { key: 'bgColor',         label: 'Background (also edge fades)', type: 'color', default: '#16161E' },
      { key: 'borderShow',      label: 'Show border',                type: 'boolean', default: true },
      { key: 'borderColor',     label: 'Border color',               type: 'color',   default: '#393D52' },
      { key: 'changePosColor',  label: 'Change ▲ color',             type: 'color',   default: '#3FA9D0' },
      { key: 'changeNegColor',  label: 'Change ▼ color',             type: 'color',   default: '#9A8FC4' },
    ]},
  ],
  mstrVars: [
    { key: 'yData', label: 'Metric values — Y-axis (separator-joined numbers)', default: 'UAA Concat',
      fakeValue: (function(){ var a=[], v=3100000; for (var i=0;i<60;i++){ v += Math.round(Math.sin(i/4)*180000 + (Math.random()-0.45)*160000); a.push(v); } return a.join(';'); })() },
    { key: 'xData', label: 'Time labels — X-axis (separator-joined strings)', default: 'Timeinterval Concat',
      fakeValue: (function(){ var a=[]; for (var i=0;i<60;i++){ var y=2025+Math.floor((i+34)/52), w=((i+34)%52)+1; a.push(y+'-W'+(w<10?'0':'')+w); } return a.join(';'); })() },
    { key: 'tipValue1', label: 'Title tooltip {VALUE1} (optional, empty = unused)', default: 'UAA - Live TV % of Total',     fakeValue: '41.2%' },
    { key: 'tipValue2', label: 'Title tooltip {VALUE2} (optional, empty = unused)', default: 'UAA - Live TV % of Linear TV', fakeValue: '63.8%' },
  ],
  generateCode(c, v) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style id="style-INSTANCE">
/* ═══════════════════════════════════════════════════════════════
   TREND LINE / BAR CHART — MicroStrategy HTML Container
   Styles are scoped via INSTANCE placeholder (replaced at runtime).
   ═══════════════════════════════════════════════════════════════ */
.tlc-card-INSTANCE { position:absolute; top:5px; left:5px; right:5px; bottom:5px; box-sizing:border-box; border-radius:8px; padding:10px 12px 6px 12px; display:flex; flex-direction:column; overflow:hidden; font-family:Tahoma, Arial, sans-serif; color:#DEDEDE; }
.tlc-header-INSTANCE { display:flex; align-items:baseline; gap:10px; flex-shrink:0; margin-bottom:4px; min-width:0; }
.tlc-title-INSTANCE { font-size:11px; color:#919FB4; letter-spacing:1.2px; text-transform:uppercase; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.tlc-period-INSTANCE { font-size:10px; color:#6B7890; white-space:nowrap; }
.tlc-hval-INSTANCE { margin-left:auto; font-size:16px; font-weight:bold; color:#F4F4F4; white-space:nowrap; }
.tlc-hchg-INSTANCE { font-size:11px; font-weight:600; white-space:nowrap; }
.tlc-body-INSTANCE { position:relative; flex:1; min-height:0; }
.tlc-scroll-INSTANCE { position:absolute; top:0; left:0; right:0; bottom:0; overflow-x:auto; overflow-y:hidden; scrollbar-width:thin; scrollbar-color:rgba(145,159,180,0.35) transparent; }
.tlc-scroll-INSTANCE::-webkit-scrollbar { height:5px; }
.tlc-scroll-INSTANCE::-webkit-scrollbar-track { background:transparent; }
.tlc-scroll-INSTANCE::-webkit-scrollbar-thumb { background:rgba(145,159,180,0.35); border-radius:3px; }
.tlc-scroll-INSTANCE.tlc-drag-INSTANCE { cursor:grab; }
.tlc-scroll-INSTANCE.tlc-dragging-INSTANCE { cursor:grabbing; }
.tlc-scroll-INSTANCE svg { display:block; user-select:none; }
.tlc-yaxis-INSTANCE { position:absolute; top:0; left:0; bottom:0; pointer-events:none; z-index:2; }
.tlc-fade-INSTANCE { position:absolute; top:0; width:26px; pointer-events:none; z-index:2; transition:opacity 0.2s ease; }
.tlc-jump-INSTANCE { position:absolute; top:0; right:2px; width:22px; height:22px; border-radius:50%; display:flex; align-items:center; justify-content:center; cursor:pointer; z-index:3; color:#DEDEDE; background:rgba(57,61,82,0.85); opacity:0; pointer-events:none; transition:opacity 0.2s ease, box-shadow 0.2s ease; }
.tlc-jump-INSTANCE:hover { box-shadow:0 0 8px 2px rgba(255,255,255,0.2); }
.tlc-jump-INSTANCE.tlc-on-INSTANCE { opacity:1; pointer-events:auto; }
.tlc-tip-INSTANCE { position:fixed; background:#151E2B; border:1px solid rgba(74,158,191,0.3); border-radius:5px; padding:5px 9px; font-family:Tahoma, Arial, sans-serif; font-size:11px; color:#DEDEDE; white-space:nowrap; pointer-events:none; opacity:0; transition:opacity 0.12s ease; z-index:10000; box-shadow:0 4px 12px rgba(0,0,0,0.4); }
.tlc-tip-lbl-INSTANCE { color:#8A9BB0; margin-right:6px; }
.tlc-tip-val-INSTANCE { font-weight:bold; color:#FFFFFF; }
.tlc-exp-INSTANCE { display:inline-flex; align-items:center; justify-content:center; align-self:center; flex-shrink:0; width:20px; height:20px; border-radius:4px; color:#919FB4; cursor:pointer; transition:color 0.15s ease, background 0.15s ease; }
.tlc-exp-INSTANCE:hover { color:#FFFFFF; background:rgba(145,159,180,0.18); }
.tlc-hfloat-INSTANCE { position:absolute; top:6px; right:8px; z-index:4; margin:0; }
.tlc-hfloat-INSTANCE .tlc-exp-INSTANCE { background:rgba(22,22,30,0.75); }
.tlc-hfloat-INSTANCE .tlc-exp-INSTANCE:hover { background:rgba(57,61,82,0.95); }
.tlc-backdrop-INSTANCE { position:fixed; top:0; left:0; right:0; bottom:0; z-index:9000; background:rgba(0,0,0,0.6); display:flex; align-items:center; justify-content:center; animation:tlc-fadein-INSTANCE 0.18s ease-out; }
.tlc-modal-INSTANCE { position:relative; max-width:calc(100vw - 16px); max-height:calc(100vh - 16px); border-radius:10px; box-shadow:0 12px 48px rgba(0,0,0,0.6); }
@keyframes tlc-fadein-INSTANCE { from { opacity:0; } to { opacity:1; } }
.tlc-big-INSTANCE { top:0; left:0; right:0; bottom:0; padding:16px 20px 10px 20px; }
.tlc-big-INSTANCE .tlc-title-INSTANCE { font-size:14px; }
.tlc-big-INSTANCE .tlc-period-INSTANCE { font-size:12px; }
.tlc-big-INSTANCE .tlc-hval-INSTANCE { font-size:24px; }
.tlc-big-INSTANCE .tlc-hchg-INSTANCE { font-size:14px; }
.tlc-hbtns-INSTANCE { display:inline-flex; align-items:center; gap:10px; align-self:center; flex-shrink:0; }
.tlc-seg-INSTANCE { display:none; border:1px solid rgba(145,159,180,0.35); border-radius:11px; overflow:hidden; font-size:11px; line-height:1; }
.tlc-big-INSTANCE .tlc-seg-INSTANCE.tlc-on-INSTANCE { display:inline-flex; }
.tlc-seg-opt-INSTANCE { padding:4px 10px; color:#919FB4; cursor:pointer; transition:color 0.15s ease, background 0.15s ease; white-space:nowrap; }
.tlc-seg-opt-INSTANCE:hover { color:#FFFFFF; }
.tlc-seg-opt-INSTANCE.tlc-act-INSTANCE { color:#FFFFFF; background:rgba(145,159,180,0.25); cursor:default; }
@keyframes tlc-pulse-INSTANCE { 0% { opacity:0.55; r:4px; } 100% { opacity:0; r:13px; } }
.tlc-pulse-INSTANCE { animation:tlc-pulse-INSTANCE 1.8s ease-out infinite; }
</style>
</head>
<body>
<!-- Data source "grid": the chart reads the grid named in CONFIG.gridName (last attribute column = X-axis labels, CONFIG.gridColumn = values).
     The data spans below are then used only outside MSTR (configurator preview) — their names may stay or be cleared. -->
<!-- [INPUT][DATA] Metric — Y-axis values (separator-joined numbers), e.g. "3031235;3069311;3161581" -->
<span id="mstr-data-y-INSTANCE" style="display:none">{[${v.yData}]}</span>
<!-- [INPUT][DATA] Attribute — X-axis time labels (separator-joined strings), e.g. "2026-W17;2026-W18;2026-W19" -->
<span id="mstr-data-x-INSTANCE" style="display:none">{[${v.xData}]}</span>
<!-- [INPUT][DATA] Metric — title tooltip {VALUE1} / {VALUE2} (optional), e.g. "41.2%" -->
<span id="mstr-data-t1-INSTANCE" style="display:none">${c.tipShow && v.tipValue1 ? '{[' + v.tipValue1 + ']}' : ''}</span>
<span id="mstr-data-t2-INSTANCE" style="display:none">${c.tipShow && v.tipValue2 ? '{[' + v.tipValue2 + ']}' : ''}</span>
<div id="tlc-root-INSTANCE"></div>
<script>
(function() {
/* ═══════════════════════════════════════════════════════════════
   CONFIGURATION — edit values below
   ═══════════════════════════════════════════════════════════════ */
var CONFIG = {
  chartType:       ${JSON.stringify(c.chartType)},     // 'line' | 'bars'
  title:           ${JSON.stringify(c.title)},
  titleColor:      ${JSON.stringify(c.titleColor)},
  headerValueShow: ${c.headerValueShow},
  separator:       ${JSON.stringify(c.separator)},
  dataSource:      ${JSON.stringify(c.dataSource)},    // 'concat' = spans below | 'grid' = read a grid visualization on the page
  gridName:        ${JSON.stringify(c.gridName)},      // grid title (aria-label); last attribute column = X-axis labels
  gridColumn:      ${JSON.stringify(c.gridColumn)},    // metric column header with the values (empty = 1st metric column)
  gridRowAttr:     ${JSON.stringify(c.gridRowAttr)},   // attribute column header: use only its rows with gridRowValue; empty = all rows
  gridRowValue:    ${JSON.stringify(c.gridRowValue)},  // a period that has only rows with other values = 0; a period not in the grid = missing (fillMissing)
  gridTotalLabel:  ${JSON.stringify(c.gridTotalLabel)},  // rows with this label are skipped (Total row); empty = keep all
  gridEmptyLabel:  ${JSON.stringify(c.gridEmptyLabel)},  // label for a row whose attribute is empty (NULL bucket); empty = skip it
  gridEmptyZero:   ${c.gridEmptyZero},                // grid: empty cell = 0
  gridHide:        ${c.gridHide},                     // grid: hide it visually (it stays rendered, so the data stays readable)
  fillMissing:     ${JSON.stringify(c.fillMissing)},   // missing periods (weeks, months, days, quarters, years): 'none' = leave out | 'zero' = add with 0 | 'gap' = add as N/A, line is interrupted
  valueFormat:     ${JSON.stringify(c.valueFormat)},   // 'compact' | 'full' | 'percent' (value without a % sign = ratio, x100)
  decimals:        ${c.decimals},
  scrollEnable:    ${c.scrollEnable},                  // false = always fit all data, never a scrollbar
  startPosition:   ${JSON.stringify(c.startPosition)}, // 'right' = open on latest data, 'left' = oldest, 'today' = today in the middle
  visiblePoints:   ${c.visiblePoints},
  minPointSpacing: ${c.minPointSpacing},
  wheelScroll:     ${c.wheelScroll},
  dragScroll:      ${c.dragScroll},
  lineColor:       ${JSON.stringify(c.lineColor)},
  lineWidth:       ${c.lineWidth},
  smooth:          ${c.smooth},
  areaFill:        ${c.areaFill},
  areaOpacity:     ${c.areaOpacity},
  dotShow:         ${c.dotShow},
  dotRadius:       ${c.dotRadius},
  lastPulse:       ${c.lastPulse},
  barWidth:        ${c.barWidth},                      // bars: % of the slot per data point
  barRadius:       ${c.barRadius},                     // bars: rounded top corners (px)
  barAltLabels:    ${JSON.stringify(c.barAltLabels)},  // bars: X labels drawn in barAltColor (comma-separated, case-insensitive)
  barAltColor:     ${JSON.stringify(c.barAltColor)},
  valueLabels:     ${JSON.stringify(c.valueLabels)},   // 'all' | 'minmax' | 'last' | 'none'
  labelColor:      ${JSON.stringify(c.labelColor)},
  labelFontSize:   ${c.labelFontSize},
  xLabelColor:     ${JSON.stringify(c.xLabelColor)},
  xLabelFontSize:  ${c.xLabelFontSize},
  xLabelRotate:    ${parseInt(c.xLabelRotate, 10) || 0},  // 0 | -45 | -90
  yAxisShow:       ${c.yAxisShow},
  gridShow:        ${c.gridShow},
  yFromZero:       ${c.yFromZero},
  bgColor:         ${JSON.stringify(c.bgColor)},
  borderShow:      ${c.borderShow},
  borderColor:     ${JSON.stringify(c.borderColor)},
  changePosColor:  ${JSON.stringify(c.changePosColor)},
  changeNegColor:  ${JSON.stringify(c.changeNegColor)},
};
var EXPAND = {
  show:          ${c.expandShow},           // ⤢ button in header opens the chart in an overlay
  size:          ${c.expandSize},           // overlay size in % of the browser window
  visiblePoints: ${c.expandVisiblePoints},  // points visible at once when expanded
  fitDefault:    ${JSON.stringify(c.expandFitDefault === 'fit')},  // true = expanded view opens with ALL data fitted (no scroll)
};
var TOOLTIP = {
  show:      ${c.tipShow},
  html:      ${JSON.stringify(c.tipHtml)},  /* {VALUE1}/{VALUE2} = MSTR values; {LAST}, {PERIOD}, {CHANGE} = from chart data */
  font:      ${JSON.stringify(c.tipFont)},
  fontSize:  ${JSON.stringify(c.tipFontSize)},
  textColor: ${JSON.stringify(c.tipTextColor)},
};
/* ═══════════════════════════════════════════════════════════════ */
var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
var styleEl = document.getElementById('style-INSTANCE');
if (styleEl) { styleEl.id = 'style-' + uid; styleEl.textContent = styleEl.textContent.split('INSTANCE').join(uid); }
['mstr-data-y-INSTANCE','mstr-data-x-INSTANCE','mstr-data-t1-INSTANCE','mstr-data-t2-INSTANCE','tlc-root-INSTANCE'].forEach(function(id) { var el = document.getElementById(id); if (el) el.id = id.split('INSTANCE').join(uid); });
var rootEl = document.getElementById('tlc-root-' + uid);
var SVGNS = 'http://www.w3.org/2000/svg';

/* ── Data ─────────────────────────────────────────────────────── */
${NUM_JS}
function parseNum(s) {
  s = s.split(' ').join('').split(String.fromCharCode(160)).join('');
  s = numNorm(s);
  return parseFloat(s);
}
function grab(id) { return ((document.getElementById(id + '-' + uid) || {}).textContent || '').split(CONFIG.separator); }
/* every reader returns { rawX: [labels], rawY: [values], warn: '' } */
function readConcat() { return { rawX: grab('mstr-data-x').map(function(s) { return s.trim(); }), rawY: grab('mstr-data-y'), warn: '' }; }
${GRID_JS}
${PERIOD_JS}
${TODAY_JS}
function readGrid() {
  var g = mstrGridRead(CONFIG.gridName, CONFIG.gridEmptyZero, CONFIG.gridHide);
  if (!g) {
    if (!window.mstrmojo) return readConcat();  // outside MSTR (configurator preview) → sample data from the spans
    return { rawX: [], rawY: [], warn: 'Grid "' + CONFIG.gridName + '" not found on this page \\u2014 check its title' };
  }
  var idx = CONFIG.gridColumn ? mstrGridCol(g.cols, CONFIG.gridColumn) : 0;
  if (idx < 0 || idx >= g.cols.length) return { rawX: [], rawY: [], warn: 'Column "' + CONFIG.gridColumn + '" not in grid "' + CONFIG.gridName + '" (has: ' + g.cols.join(', ') + ')' };
  var tot = String(CONFIG.gridTotalLabel || '').trim().toLowerCase(), rx = [], ry = [];
  if (CONFIG.gridRowAttr) {
    /* one row value per period; periods are collected from ALL rows, so "no such row" (= 0) differs from "period not in the grid" */
    var attrCols = g.attrCols || [], ai = mstrGridCol(attrCols, CONFIG.gridRowAttr), li = attrCols.length - 1;
    if (g.rows.length && ai < 0) return { rawX: [], rawY: [], warn: 'Attribute "' + CONFIG.gridRowAttr + '" not in grid "' + CONFIG.gridName + '" (has: ' + attrCols.join(', ') + ')' };
    if (li === ai) li--;  // labels = last attribute column other than the filtered one
    if (g.rows.length && li < 0) return { rawX: [], rawY: [], warn: 'Grid "' + CONFIG.gridName + '" has no attribute column for the X-axis besides "' + CONFIG.gridRowAttr + '"' };
    var want = String(CONFIG.gridRowValue).trim().toLowerCase(), seen = {}, per = [], dup = '', hits = 0;
    g.rows.forEach(function(r) {
      var lbl = r.attrs[li] || '', av = (r.attrs[ai] || '').toLowerCase();
      if (tot && (lbl.toLowerCase() === tot || av === tot)) return;
      if (!lbl) { if (!CONFIG.gridEmptyLabel) return; lbl = CONFIG.gridEmptyLabel; }
      var key = 'k' + lbl;
      if (!seen[key]) { seen[key] = { x: lbl, y: null, p: periodParse(lbl) }; per.push(seen[key]); }
      if (av !== want) return;
      if (seen[key].y !== null) dup = lbl; else { seen[key].y = r.vals[idx]; hits++; }
    });
    /* the grid may be sorted by the filtered attribute first → restore the time order */
    if (per.length && per.every(function(q) { return q.p && q.p.kind === per[0].p.kind; })) per.sort(function(a, b) { return a.p.no - b.p.no; });
    var rw = g.warn || '';
    if (per.length && !hits) rw += (rw ? ' | ' : '') + 'No row with ' + CONFIG.gridRowAttr + ' = ' + CONFIG.gridRowValue + ' \\u2014 everything is 0';
    if (dup) rw += (rw ? ' | ' : '') + 'More rows with ' + CONFIG.gridRowAttr + ' = ' + CONFIG.gridRowValue + ' for "' + dup + '" \\u2014 the first one is used';
    return { rawX: per.map(function(q) { return q.x; }), rawY: per.map(function(q) { return q.y === null ? '0' : q.y; }), warn: rw };
  }
  g.rows.forEach(function(r) {
    var lbl = r.label;
    if (tot && lbl.toLowerCase() === tot) return;                                    // Total row
    if (!lbl) { if (!CONFIG.gridEmptyLabel) return; lbl = CONFIG.gridEmptyLabel; }  // empty attribute = NULL bucket
    rx.push(lbl); ry.push(r.vals[idx]);
  });
  return { rawX: rx, rawY: ry, warn: g.warn || '' };
}

function mount(src) {
var dead = false;
var rawY = src.rawY, rawX = src.rawX;
var offset = rawX.length - rawY.length;  // always align labels to the END (latest data); extra or missing labels are the oldest ones
var values = [], labels = [];
for (var i = 0; i < rawY.length; i++) {
  var num = rawY[i] === null ? null : parseNum(rawY[i]);  // null = N/A (gap)
  if (num === null && !values.length) continue;           // a gap only makes sense between two values
  if (num !== null && CONFIG.valueFormat === 'percent' && rawY[i].indexOf('%') < 0) num *= 100;
  if (num === null || !isNaN(num)) { values.push(num); labels.push(rawX[i + offset] || ''); }
}
while (values.length && values[values.length - 1] === null) { values.pop(); labels.pop(); }
var n = values.length, real = values.filter(function(x) { return x !== null; });
var prevVal = real.length > 1 ? real[real.length - 2] : 0;  // previous non-empty value; 0 = change % not shown
/* X-axis diagnostics — shown inside the chart so a broken MSTR binding is visible, not silent */
var xCount = rawX.filter(function(s) { return s.length > 0; }).length;
var xWarn = n === 0 && src.warn ? src.warn : xCount === 0 ? 'X-axis data is empty \\u2014 check the X attribute in the container'
  : xCount === 1 && n > 1 ? 'X-axis: 1 label for ' + n + ' values \\u2014 check separator "' + CONFIG.separator + '"'
  : xCount < n ? 'X-axis: ' + xCount + ' labels for ' + n + ' values \\u2014 oldest ' + (n - xCount) + ' points have no date'
  : '';
if (n > 0 && src.warn) xWarn += (xWarn ? ' | ' : '') + src.warn;
/* no values at all → always say why instead of an empty card */
if (n === 0 && !src.warn) xWarn = CONFIG.dataSource === 'grid'
  ? 'No data \\u2014 grid "' + CONFIG.gridName + '" has no numeric values in column "' + (CONFIG.gridColumn || '1st metric') + '"'
  : 'No data \\u2014 Data source = concat but the Y-axis span is empty (no numbers). Fill the metric in the container, or switch Data source to "Grid visualization on the page".';
if (xWarn && window.console) console.warn('[Trend Line Chart] ' + xWarn);
var ALT = {}; String(CONFIG.barAltLabels || '').split(',').forEach(function(s) { s = s.trim().toLowerCase(); if (s) ALT[s] = 1; });
var altBar = labels.map(function(s) { return !!ALT[s.toLowerCase()]; });  // before truncation, so long labels still match
var MAX_LBL = 20;
labels = labels.map(function(s) { return s.length > MAX_LBL ? s.slice(0, MAX_LBL - 1) + '\\u2026' : s; });

var PCT = CONFIG.valueFormat === 'percent' ? '%' : '';
function fmtFull(x) { return x.toLocaleString('en-US', { maximumFractionDigits: CONFIG.decimals }) + PCT; }
function fmtCompact(x) {
  var a = Math.abs(x);
  if (a >= 1e9) return (x / 1e9).toFixed(CONFIG.decimals) + 'B';
  if (a >= 1e6) return (x / 1e6).toFixed(CONFIG.decimals) + 'M';
  if (a >= 1e3) return (x / 1e3).toFixed(Math.min(CONFIG.decimals, 1)) + 'K';
  return fmtFull(x);
}
function fmt(x) { return CONFIG.valueFormat !== 'compact' ? fmtFull(x) : fmtCompact(x); }
function fmtAxis(x) { if (PCT) return +x.toFixed(2) + PCT; var a = Math.abs(x); if (a >= 1e9) return +(x / 1e9).toFixed(2) + 'B'; if (a >= 1e6) return +(x / 1e6).toFixed(2) + 'M'; if (a >= 1e3) return +(x / 1e3).toFixed(1) + 'K'; return +x.toFixed(2) + ''; }

/* ── DOM skeleton ─────────────────────────────────────────────── */
var card = document.createElement('div'); card.className = 'tlc-card-' + uid;
card.style.background = CONFIG.bgColor;
card.style.border = CONFIG.borderShow ? '1px solid ' + CONFIG.borderColor : 'none';
${c.helpId ? `card.setAttribute('data-help-id', ${JSON.stringify(c.helpId)});` : ''}
var header = null;
if (CONFIG.title || CONFIG.headerValueShow || EXPAND.show) {
  header = document.createElement('div'); header.className = 'tlc-header-' + uid;
  var headerFloat = !CONFIG.title && !CONFIG.headerValueShow;  // only buttons left → float them in the corner, no empty band
  if (headerFloat) header.className += ' tlc-hfloat-' + uid;
  if (CONFIG.title) { var t = document.createElement('span'); t.className = 'tlc-title-' + uid; t.textContent = CONFIG.title; if (CONFIG.titleColor) t.style.color = CONFIG.titleColor; header.appendChild(t); }
  if (CONFIG.headerValueShow && n > 0) {
    var per = document.createElement('span'); per.className = 'tlc-period-' + uid; per.textContent = labels[n - 1]; header.appendChild(per);
    var hv = document.createElement('span'); hv.className = 'tlc-hval-' + uid; hv.textContent = fmtFull(values[n - 1]); header.appendChild(hv);
    if (prevVal !== 0) {
      var pct = (values[n - 1] - prevVal) / Math.abs(prevVal) * 100;
      var hc = document.createElement('span'); hc.className = 'tlc-hchg-' + uid;
      hc.textContent = (pct > 0 ? '\\u25B2 +' : pct < 0 ? '\\u25BC ' : '\\u25A0 ') + pct.toFixed(1) + '%';
      hc.style.color = pct >= 0 ? CONFIG.changePosColor : CONFIG.changeNegColor;
      header.appendChild(hc);
    }
  }
  card.appendChild(header);
}
var body = document.createElement('div'); body.className = 'tlc-body-' + uid; card.appendChild(body);
var scroller = document.createElement('div'); scroller.className = 'tlc-scroll-' + uid + (CONFIG.dragScroll ? ' tlc-drag-' + uid : ''); body.appendChild(scroller);
var yAxis = document.createElement('div'); yAxis.className = 'tlc-yaxis-' + uid; body.appendChild(yAxis);
var fadeL = document.createElement('div'); fadeL.className = 'tlc-fade-' + uid; body.appendChild(fadeL);
var fadeR = document.createElement('div'); fadeR.className = 'tlc-fade-' + uid; fadeR.style.right = '0'; body.appendChild(fadeR);
var jumpBtn = document.createElement('div'); jumpBtn.className = 'tlc-jump-' + uid; jumpBtn.title = 'Jump to latest';
jumpBtn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 6 12 12 6 18"/><polyline points="12 6 18 12 12 18"/></svg>';
body.appendChild(jumpBtn);
if (xWarn) {
  var warnEl = document.createElement('div');
  if (n === 0) {
    /* nothing to draw → the whole body is empty, show the message in its middle */
    warnEl.textContent = '\\u26A0 ' + xWarn;
    warnEl.style.cssText = 'position:absolute;left:12px;right:12px;top:50%;transform:translateY(-50%);z-index:3;font-size:11px;line-height:1.5;color:#E5A04B;text-align:center;white-space:normal;pointer-events:none;';
  } else if (xCount > 1) {
    /* axis still has labels → compact icon in the top-left corner, full text on hover */
    warnEl.textContent = '\\u26A0'; warnEl.title = xWarn;
    warnEl.style.cssText = 'position:absolute;left:44px;top:0;z-index:3;font-size:12px;line-height:1;color:#E5A04B;cursor:help;opacity:0.85;';
  } else {
    /* no usable labels → the axis area is empty, show the full message there */
    warnEl.textContent = '\\u26A0 ' + xWarn;
    warnEl.style.cssText = 'position:absolute;left:44px;right:8px;bottom:10px;z-index:3;font-size:10px;color:#E5A04B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;';
  }
  body.appendChild(warnEl);
}
rootEl.appendChild(card);
var tip = document.createElement('div'); tip.className = 'tlc-tip-' + uid; document.body.appendChild(tip);

/* ── Title tooltip (hover on header) ──────────────────────────── */
if (TOOLTIP.show && header) {
  var tv1 = ((document.getElementById('mstr-data-t1-' + uid) || {}).textContent || '').trim();
  var tv2 = ((document.getElementById('mstr-data-t2-' + uid) || {}).textContent || '').trim();
  var chg = prevVal !== 0 ? (values[n - 1] - prevVal) / Math.abs(prevVal) * 100 : null;
  var titleTip = document.createElement('div');
  titleTip.style.cssText = 'position:fixed;background:#1a2535;border:1px solid #2e3f55;box-shadow:0 4px 16px rgba(0,0,0,0.45);border-radius:6px;padding:10px 13px;min-width:200px;max-width:280px;white-space:normal;line-height:1.5;pointer-events:none;opacity:0;transition:opacity 0.15s ease;z-index:9999;font-family:' + TOOLTIP.font + ';font-size:' + TOOLTIP.fontSize + ';color:' + TOOLTIP.textColor + ';';
  titleTip.innerHTML = TOOLTIP.html.split('{VALUE1}').join(tv1).split('{VALUE2}').join(tv2)
    .split('{LAST}').join(n ? fmtFull(values[n - 1]) : '')
    .split('{PERIOD}').join(n ? labels[n - 1] : '')
    .split('{CHANGE}').join(chg === null ? '' : (chg >= 0 ? '+' : '') + chg.toFixed(1) + '%');
  document.body.appendChild(titleTip);
  header.style.cursor = 'help';
  header.addEventListener('mousemove', function(e) {
    var tw = titleTip.offsetWidth, th = titleTip.offsetHeight, px = e.clientX + 14, py = e.clientY + 14;
    if (px + tw > window.innerWidth) px = e.clientX - tw - 14;
    if (py + th > window.innerHeight) py = e.clientY - th - 14;
    titleTip.style.left = px + 'px'; titleTip.style.top = py + 'px'; titleTip.style.opacity = '1';
  });
  header.addEventListener('mouseleave', function() { titleTip.style.opacity = '0'; });
}

/* ── Helpers ──────────────────────────────────────────────────── */
function el(tag, attrs, parent) { var e = document.createElementNS(SVGNS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
function linePath(p) {
  var d = 'M' + p[0].x + ',' + p[0].y, k;
  if (!CONFIG.smooth || p.length < 3) { for (k = 1; k < p.length; k++) d += 'L' + p[k].x + ',' + p[k].y; return d; }
  /* monotone cubic (Fritsch–Carlson) — smooth, never overshoots the data */
  var m = [], tg = [], len = p.length;
  for (k = 0; k < len - 1; k++) m[k] = (p[k + 1].y - p[k].y) / (p[k + 1].x - p[k].x);
  tg[0] = m[0]; tg[len - 1] = m[len - 2];
  for (k = 1; k < len - 1; k++) tg[k] = m[k - 1] * m[k] <= 0 ? 0 : (m[k - 1] + m[k]) / 2;
  for (k = 0; k < len - 1; k++) {
    if (m[k] === 0) { tg[k] = 0; tg[k + 1] = 0; continue; }
    var a = tg[k] / m[k], b = tg[k + 1] / m[k], s = a * a + b * b;
    if (s > 9) { var q = 3 / Math.sqrt(s); tg[k] = q * a * m[k]; tg[k + 1] = q * b * m[k]; }
  }
  for (k = 0; k < len - 1; k++) {
    var h = (p[k + 1].x - p[k].x) / 3;
    d += 'C' + (p[k].x + h) + ',' + (p[k].y + tg[k] * h) + ',' + (p[k + 1].x - h) + ',' + (p[k + 1].y - tg[k + 1] * h) + ',' + p[k + 1].x + ',' + p[k + 1].y;
  }
  return d;
}
function niceStep(range, count) { var raw = range / count, p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), f = raw / p; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p; }

/* ── Scroll state ─────────────────────────────────────────────── */
var todayIdx = CONFIG.startPosition === 'today' ? periodTodayIndex(labels) : -1, todayDone = false;   // 'today': the period that contains today in the middle
var stickEnd = CONFIG.startPosition !== 'left' && todayIdx < 0;
function atEnd() { return scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 2; }
function updateEdges() {
  var end = atEnd();
  fadeL.style.opacity = scroller.scrollLeft > 2 ? '1' : '0';
  fadeR.style.opacity = end ? '0' : '1';
  if (end) jumpBtn.classList.remove('tlc-on-' + uid); else jumpBtn.classList.add('tlc-on-' + uid);
}
function scrollToEnd() { scroller.scrollLeft = scroller.scrollWidth; }
scroller.addEventListener('scroll', function() { stickEnd = atEnd(); updateEdges(); hideTip(); });
jumpBtn.addEventListener('click', function(e) { e.stopPropagation(); if (scroller.scrollTo) scroller.scrollTo({ left: scroller.scrollWidth, behavior: 'smooth' }); else scrollToEnd(); });
if (CONFIG.wheelScroll) {
  scroller.addEventListener('wheel', function(e) {
    var d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; var before = scroller.scrollLeft;
    scroller.scrollLeft += d; if (scroller.scrollLeft !== before) e.preventDefault();
  }, { passive: false });
}
var drag = null;
if (CONFIG.dragScroll) {
  scroller.addEventListener('mousedown', function(e) { if (e.button !== 0) return; drag = { x: e.clientX, s: scroller.scrollLeft }; scroller.classList.add('tlc-dragging-' + uid); e.preventDefault(); });
  document.addEventListener('mousemove', function(e) { if (drag) scroller.scrollLeft = drag.s - (e.clientX - drag.x); });
  document.addEventListener('mouseup', function() { if (drag) { drag = null; scroller.classList.remove('tlc-dragging-' + uid); } });
}
function hideTip() { tip.style.opacity = '0'; }

/* ── Render ───────────────────────────────────────────────────── */
/* Narrow container: keep the title readable — hide period, legend and change % (in this order) until the header fits */
function fitHeader() {
  if (!header) return;
  if (headerFloat) { jumpBtn.style.right = (header.offsetWidth + 4) + 'px'; return; }  // sit left of the floating buttons/legend
  var opt = [per, header.querySelector('.tlc-legend-' + uid), hc];
  opt.forEach(function(e) { if (e) e.style.display = ''; });
  for (var k = 0; k < opt.length; k++) {
    var over = header.scrollWidth > header.clientWidth + 1 || (t && t.scrollWidth > t.clientWidth + 1);
    if (!over) break;
    if (opt[k]) opt[k].style.display = 'none';
  }
}
var lastW = 0, lastH = 0;
function render() {
  var W = body.clientWidth, H = body.clientHeight;
  if (W < 20 || H < 20 || n === 0) return;
  if (W === lastW && H === lastH) return; lastW = W; lastH = H;
  fitHeader();
  var prevRatio = scroller.scrollWidth > scroller.clientWidth ? scroller.scrollLeft / (scroller.scrollWidth - scroller.clientWidth) : 0;
  var isBar = CONFIG.chartType === 'bars';
  var big = expanded ? 1.15 : 1, vp = expanded ? EXPAND.visiblePoints : CONFIG.visiblePoints;
  var rot = CONFIG.xLabelRotate, xf = Math.round(CONFIG.xLabelFontSize * big), lf = Math.round(CONFIG.labelFontSize * big);
  var maxLblChars = 0; for (var i = 0; i < n; i++) maxLblChars = Math.max(maxLblChars, labels[i].length);
  var lblTextW = maxLblChars * xf * 0.58;
  var xAxisH = rot === 0 ? xf + 8 : rot === -90 ? lblTextW + 8 : lblTextW * 0.72 + 10;
  var padL = CONFIG.yAxisShow ? 40 : 6, padR = isBar ? 6 : CONFIG.valueLabels === 'none' ? 12 : 26, padT = CONFIG.valueLabels === 'none' ? 8 : lf + 8, padB = xAxisH + 8;
  var gapL = isBar ? 4 : 12;  // keeps the first point and its labels clear of the pinned y-axis
  var avail = W - padL - gapL - padR;
  var fits = !CONFIG.scrollEnable || n <= vp || (expanded && fitAll);
  /* bars: each point owns a slot of width "spacing", the bar sits in its middle */
  var spacing = isBar ? (fits ? avail / n : Math.max(CONFIG.minPointSpacing, avail / vp))
    : n <= 1 ? 0 : fits ? avail / (n - 1) : Math.max(CONFIG.minPointSpacing, avail / (vp - 1));
  var dense = !isBar && spacing > 0 && spacing < CONFIG.dotRadius * 2 + 3;  // points would merge → draw only the last one
  /* data fits → exactly the box width and no scrollbar at all (sub-pixel rounding in MSTR would otherwise show one) */
  var totalW = fits ? W : Math.max(W, padL + gapL + spacing * (isBar ? n : n - 1) + padR);
  scroller.style.overflowX = fits ? 'hidden' : 'auto';
  /* measure the real horizontal scrollbar (MSTR/browser may ignore the thin style) and draw only above it */
  scroller.innerHTML = '<div style="width:' + totalW + 'px;height:1px"></div>';
  H -= Math.max(0, scroller.offsetHeight - scroller.clientHeight);
  var plotH = Math.max(10, H - padT - padB);

  var vMin = Math.min.apply(null, real), vMax = Math.max.apply(null, real), lo, hi;
  if (isBar) {
    /* bars always grow from zero */
    lo = Math.min(0, vMin); hi = Math.max(0, vMax);
    var bp = (hi - lo) * 0.06; if (vMax > 0) hi += bp; if (vMin < 0) lo -= bp;
    if (hi === lo) hi = lo + 1;
  } else {
    lo = vMin; hi = vMax;
    var pad = (hi - lo) * 0.12 || Math.abs(hi) * 0.1 || 1; lo -= pad; hi += pad;
    if (CONFIG.yFromZero && vMin >= 0) lo = 0;
    if (PCT && vMin >= 0) lo = Math.max(0, lo);      // a share never needs axis space below 0 % or above 100 %
    if (PCT && vMax <= 100) hi = Math.min(100, hi);
  }
  var step = niceStep(hi - lo, Math.max(2, Math.min(4, Math.floor(plotH / 28))));
  function Y(val) { return padT + (hi - val) / (hi - lo) * plotH; }
  function X(idx) { return isBar ? padL + gapL + (idx + 0.5) * spacing : n === 1 ? padL + gapL + avail / 2 : padL + gapL + idx * spacing; }
  var pts = values.map(function(val, idx) { return { x: X(idx), y: val === null ? null : Y(val) }; });
  var baseY = padT + plotH;

  scroller.innerHTML = '';
  var svg = el('svg', { width: totalW, height: H }, scroller);
  var defs = el('defs', {}, svg);
  var grad = el('linearGradient', { id: 'tlc-grad-' + uid, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  el('stop', { offset: '0%', 'stop-color': CONFIG.lineColor, 'stop-opacity': CONFIG.areaOpacity }, grad);
  el('stop', { offset: '100%', 'stop-color': CONFIG.lineColor, 'stop-opacity': 0 }, grad);
  var glow = el('filter', { id: 'tlc-glow-' + uid, filterUnits: 'userSpaceOnUse', x: 0, y: 0, width: totalW, height: H }, defs);  // absolute region: a flat line has no bounding-box height and would vanish
  el('feGaussianBlur', { stdDeviation: 3, result: 'b' }, glow);
  var mg = el('feMerge', {}, glow); el('feMergeNode', { in: 'b' }, mg); el('feMergeNode', { in: 'SourceGraphic' }, mg);

  /* gridlines + y-axis labels (labels in a pinned overlay) */
  yAxis.innerHTML = ''; yAxis.style.width = padL + 'px';
  yAxis.style.bottom = 'auto'; yAxis.style.height = H + 'px';  // stop above the horizontal scrollbar so its thumb stays visible
  yAxis.style.background = CONFIG.bgColor;
  var ySvg = el('svg', { width: padL, height: H }, yAxis);
  for (var tv = Math.ceil(lo / step) * step; tv <= hi; tv += step) {
    var gy = Math.round(Y(tv)) + 0.5;
    if (CONFIG.gridShow) el('line', { x1: 0, x2: totalW, y1: gy, y2: gy, stroke: 'rgba(145,159,180,0.12)', 'stroke-width': 1 }, svg);
    if (CONFIG.yAxisShow) { var yt = el('text', { x: padL - 8, y: gy + 3, 'text-anchor': 'end', fill: '#6B7890', 'font-size': 9, 'font-family': 'Tahoma, Arial, sans-serif' }, ySvg); yt.textContent = fmtAxis(tv); }
  }
  fadeL.style.left = padL + 'px'; fadeL.style.height = H + 'px';
  fadeL.style.background = 'linear-gradient(to right,' + CONFIG.bgColor + ', transparent)';
  fadeR.style.height = H + 'px';
  fadeR.style.background = 'linear-gradient(to left,' + CONFIG.bgColor + ', transparent)';

  /* bars, or area + line */
  var bars = [], zeroY = Y(0);
  if (isBar) {
    var bw = Math.max(1, spacing * CONFIG.barWidth / 100);
    for (i = 0; i < n; i++) {
      if (values[i] === null) { bars.push(el('path', {}, svg)); continue; }
      var up = values[i] >= 0, bh = Math.max(1, Math.abs(zeroY - pts[i].y)), bx = pts[i].x - bw / 2;
      var r = Math.min(CONFIG.barRadius, bw / 2, bh), y0 = zeroY,y1 = up ? zeroY - bh : zeroY + bh, s = up ? 1 : -1;
      /* rounded corners only on the value end, flat on the zero line */
      var bd = 'M' + bx + ',' + y0 + 'L' + bx + ',' + (y1 + s * r) + 'Q' + bx + ',' + y1 + ',' + (bx + r) + ',' + y1
        + 'L' + (bx + bw - r) + ',' + y1 + 'Q' + (bx + bw) + ',' + y1 + ',' + (bx + bw) + ',' + (y1 + s * r) + 'L' + (bx + bw) + ',' + y0 + 'Z';
      bars.push(el('path', { d: bd, fill: altBar[i] ? CONFIG.barAltColor : CONFIG.lineColor, style: 'transition:opacity 0.12s ease' }, svg));
    }
  } else {
    /* one path per run of values — a gap (N/A) is not bridged */
    var run = [];
    for (i = 0; i <= n; i++) {
      if (i < n && pts[i].y !== null) { run.push(pts[i]); continue; }
      if (run.length > 1) {
        var d = linePath(run);
        if (CONFIG.areaFill) el('path', { d: d + 'L' + run[run.length - 1].x + ',' + baseY + 'L' + run[0].x + ',' + baseY + 'Z', fill: 'url(#tlc-grad-' + uid + ')' }, svg);
        el('path', { d: d, fill: 'none', stroke: CONFIG.lineColor, 'stroke-width': CONFIG.lineWidth, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', filter: 'url(#tlc-glow-' + uid + ')' }, svg);
      }
      run = [];
    }
  }

  /* x-axis labels — thinned, anchored to the LAST point so the latest period is always labelled */
  var need = rot === 0 ? lblTextW + 14 : xf * 1.5;
  var xStep = spacing > 0 ? Math.max(1, Math.ceil(need / spacing)) : 1;
  var lastLeft = pts[n - 1].x + 6 - labels[n - 1].length * xf * 0.58;  // the last label is right-anchored → keep others clear of it
  for (i = n - 1; i >= 0; i -= xStep) {
    var lx = pts[i].x, ly = baseY + 6 + xf;
    if (rot === 0 && !isBar && i !== n - 1 && lx + labels[i].length * xf * 0.29 > lastLeft - 8) continue;
    var xt = el('text', { x: lx, y: ly, fill: CONFIG.xLabelColor, 'font-size': xf, 'font-family': 'Tahoma, Arial, sans-serif', 'text-anchor': rot === 0 ? 'middle' : 'end' }, svg);
    if (rot !== 0) xt.setAttribute('transform', 'rotate(' + rot + ' ' + lx + ' ' + (baseY + 8) + ')'), xt.setAttribute('y', baseY + 8 + xf * 0.35);
    if (isBar) {
      /* edge bars: keep the centred label inside the chart */
      var halfW = labels[i].length * xf * 0.29;
      if (rot === 0 && lx + halfW > totalW - 2) { xt.setAttribute('text-anchor', 'end'); xt.setAttribute('x', totalW - 2); }
      else if (rot === 0 && lx - halfW < padL + 2) { xt.setAttribute('text-anchor', 'start'); xt.setAttribute('x', padL + 2); }
    }
    else if (i === n - 1) { xt.setAttribute('fill', '#DEDEDE'); if (rot === 0) xt.setAttribute('text-anchor', 'end'), xt.setAttribute('x', lx + 6); }
    else if (i === 0 && rot === 0) { xt.setAttribute('text-anchor', 'start'); xt.setAttribute('x', lx - 6); }
    xt.textContent = labels[i];
  }

  /* points */
  var dotLayer = el('g', {}, svg);
  /* a value between two gaps has no line → its point is always drawn */
  function lone(k) { return pts[k].y !== null && n > 1 && (k === 0 || pts[k - 1].y === null) && (k === n - 1 || pts[k + 1].y === null); }
  if (!isBar) for (i = 0; i < n; i++) if (pts[i].y !== null && (lone(i) || (CONFIG.dotShow && (!dense || i === n - 1)))) el('circle', { cx: pts[i].x, cy: pts[i].y, r: i === n - 1 ? CONFIG.dotRadius + 1 : CONFIG.dotRadius, fill: CONFIG.lineColor, stroke: CONFIG.bgColor, 'stroke-width': 1.5 }, dotLayer);
  if (CONFIG.lastPulse && !isBar) el('circle', { cx: pts[n - 1].x, cy: pts[n - 1].y, r: 4, fill: 'none', stroke: CONFIG.lineColor, 'stroke-width': 2, 'class': 'tlc-pulse-' + uid }, svg);

  /* value labels */
  var show = {};
  var vMode = dense && CONFIG.valueLabels === 'all' ? 'minmax' : CONFIG.valueLabels;  // compressed data → only min, max, last
  if (vMode === 'all') { var vStep = spacing > 0 ? Math.max(1, Math.ceil((fmt(hi).length * lf * 0.6 + 8) / spacing)) : 1; for (i = n - 1; i >= 0; i -= vStep) show[i] = 1; }
  if (vMode === 'minmax') { show[values.indexOf(vMin)] = 1; show[values.indexOf(vMax)] = 1; }
  if (CONFIG.valueLabels !== 'none') show[n - 1] = 1;
  for (var key in show) {
    i = +key;
    if (values[i] === null) continue;
    var nbs = [values[i - 1], values[i + 1]].filter(function(x) { return x !== undefined && x !== null; });
    var nb = nbs.length ? (nbs[0] + nbs[nbs.length - 1]) / 2 : undefined;
    var above = nb === undefined || values[i] >= nb;
    var vy = above ? pts[i].y - CONFIG.dotRadius - 5 : pts[i].y + CONFIG.dotRadius + lf + 3;
    if (vy > baseY - 2) vy = pts[i].y - CONFIG.dotRadius - 5;
    if (isBar) vy = values[i] >= 0 ? pts[i].y - 4 : pts[i].y + lf + 2;  // just past the bar end
    var emph = !isBar && i === n - 1;
    var vt = el('text', { x: pts[i].x, y: vy, 'text-anchor': emph ? 'end' : 'middle', fill: emph ? '#FFFFFF' : CONFIG.labelColor, 'font-size': lf, 'font-weight': emph ? 'bold' : 'normal', 'font-family': 'Tahoma, Arial, sans-serif', stroke: CONFIG.bgColor, 'stroke-width': 3, 'paint-order': 'stroke', 'stroke-linejoin': 'round' }, svg);
    if (isBar) {
      var halfV = fmt(values[i]).length * lf * 0.3;
      if (pts[i].x + halfV > totalW - 2) { vt.setAttribute('text-anchor', 'end'); vt.setAttribute('x', totalW - 2); }
      else if (pts[i].x - halfV < padL + 2) { vt.setAttribute('text-anchor', 'start'); vt.setAttribute('x', padL + 2); }
    }
    else if (i === n - 1) vt.setAttribute('x', pts[i].x + 4);
    else if (i === 0) { vt.setAttribute('text-anchor', 'start'); vt.setAttribute('x', pts[i].x - 4); }
    vt.textContent = fmt(values[i]);
  }

  /* hover: crosshair + tooltip */
  var cross = el('line', { y1: padT - 4, y2: baseY, stroke: 'rgba(222,222,222,0.35)', 'stroke-width': 1, 'stroke-dasharray': '3 3', opacity: 0 }, svg);
  var hDot = el('circle', { r: CONFIG.dotRadius + 2.5, fill: CONFIG.lineColor, stroke: '#FFFFFF', 'stroke-width': 2, opacity: 0 }, svg);
  var hit = el('rect', { x: 0, y: 0, width: totalW, height: H, fill: 'transparent' }, svg);
  hit.addEventListener('mousemove', function(e) {
    if (drag) return;
    var r = svg.getBoundingClientRect(), mx = e.clientX - r.left;
    var idx = isBar ? Math.max(0, Math.min(n - 1, Math.floor((mx - padL - gapL) / spacing)))
      : n === 1 ? 0 : Math.max(0, Math.min(n - 1, Math.round((mx - padL - gapL) / spacing)));
    var p = pts[idx], na = p.y === null;
    if (na) p = { x: p.x, y: isBar ? zeroY : baseY };
    if (isBar) { p = { x: p.x, y: Math.min(p.y, zeroY) }; bars.forEach(function(bEl, k) { bEl.setAttribute('opacity', k === idx ? 1 : 0.55); }); }
    else {
      cross.setAttribute('x1', p.x); cross.setAttribute('x2', p.x); cross.setAttribute('opacity', 1);
      hDot.setAttribute('cx', p.x); hDot.setAttribute('cy', p.y); hDot.setAttribute('opacity', na ? 0 : 1);
    }
    tip.innerHTML = '<span class="tlc-tip-lbl-' + uid + '">' + labels[idx] + '</span><span class="tlc-tip-val-' + uid + '">' + (na ? 'N/A' : fmtFull(values[idx])) + '</span>';
    tip.style.opacity = '1';
    var tw = tip.offsetWidth, th = tip.offsetHeight, tl = r.left + p.x - tw / 2, tt = r.top + p.y - th - 12;
    if (tl < 4) tl = 4; if (tl + tw > window.innerWidth - 4) tl = window.innerWidth - tw - 4; if (tt < 4) tt = r.top + p.y + 14;
    tip.style.left = tl + 'px'; tip.style.top = tt + 'px';
  });
  hit.addEventListener('mouseleave', function() { cross.setAttribute('opacity', 0); hDot.setAttribute('opacity', 0); bars.forEach(function(bEl) { bEl.setAttribute('opacity', 1); }); hideTip(); });

  if (todayIdx >= 0 && !todayDone) { todayDone = true; scroller.scrollLeft = Math.max(0, X(todayIdx) - (padL + scroller.clientWidth) / 2); }
  else if (stickEnd) scrollToEnd(); else scroller.scrollLeft = prevRatio * (scroller.scrollWidth - scroller.clientWidth);
  updateEdges();
}

/* MSTR often lays out the container after the script runs → re-render on every size change */
/* ── Expand: move the card into a centered overlay (90 % of the window by default) ── */
var expanded = false, fitAll = EXPAND.fitDefault;
if (EXPAND.show && header) {
  var EXPAND_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';
  var CLOSE_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>';
  var expBtn = document.createElement('span'); expBtn.className = 'tlc-exp-' + uid; expBtn.title = 'Expand'; expBtn.innerHTML = EXPAND_SVG;
  /* Scroll / Fit all switch — visible only in the expanded view and only when data does not fit anyway */
  var seg = document.createElement('span'); seg.className = 'tlc-seg-' + uid;
  var segScroll = document.createElement('span'); segScroll.className = 'tlc-seg-opt-' + uid; segScroll.textContent = 'Scroll'; segScroll.title = 'Scroll through history, latest data on the right';
  var segFit = document.createElement('span'); segFit.className = 'tlc-seg-opt-' + uid; segFit.textContent = 'Fit all'; segFit.title = 'Compress all data to the window width';
  seg.appendChild(segScroll); seg.appendChild(segFit);
  var setFit = function(on) {
    fitAll = on; lastW = 0; hideTip();
    segFit.classList.toggle('tlc-act-' + uid, on); segScroll.classList.toggle('tlc-act-' + uid, !on);
    if (expanded) schedule();
  };
  segScroll.addEventListener('click', function(e) { e.stopPropagation(); if (fitAll) setFit(false); });
  segFit.addEventListener('click', function(e) { e.stopPropagation(); if (!fitAll) setFit(true); });
  seg.addEventListener('mousemove', function(e) { e.stopPropagation(); if (titleTip) titleTip.style.opacity = '0'; });
  setFit(fitAll);
  var hBtns = document.createElement('span'); hBtns.className = 'tlc-hbtns-' + uid;
  hBtns.style.marginLeft = hv ? '8px' : 'auto';  // far right; pushes itself right when the header value is hidden
  hBtns.appendChild(seg); hBtns.appendChild(expBtn);
  header.appendChild(hBtns);
  var backdrop = document.createElement('div'); backdrop.className = 'tlc-backdrop-' + uid;
  var modal = document.createElement('div'); modal.className = 'tlc-modal-' + uid;
  modal.style.width = EXPAND.size + 'vw'; modal.style.height = EXPAND.size + 'vh';
  backdrop.appendChild(modal);
  var setExpanded = function(on) {
    expanded = on; lastW = 0; hideTip(); if (titleTip) titleTip.style.opacity = '0';
    if (CONFIG.scrollEnable && n > EXPAND.visiblePoints) seg.classList.add('tlc-on-' + uid);
    if (on) { document.body.appendChild(backdrop); modal.appendChild(card); card.classList.add('tlc-big-' + uid); expBtn.innerHTML = CLOSE_SVG; expBtn.title = 'Close'; }
    else { rootEl.appendChild(card); if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop); card.classList.remove('tlc-big-' + uid); expBtn.innerHTML = EXPAND_SVG; expBtn.title = 'Expand'; }
    schedule();
  };
  expBtn.addEventListener('click', function(e) { e.stopPropagation(); setExpanded(!expanded); });
  expBtn.addEventListener('mousemove', function(e) { e.stopPropagation(); if (titleTip) titleTip.style.opacity = '0'; });
  backdrop.addEventListener('mousedown', function(e) { if (e.target === backdrop) setExpanded(false); });
  document.addEventListener('keydown', function(e) { if (expanded && (e.key === 'Escape' || e.keyCode === 27)) setExpanded(false); });
}

var rafId = 0;
function schedule() { if (dead) return; cancelAnimationFrame(rafId); rafId = requestAnimationFrame(render); }
var ro = null;
if (window.ResizeObserver) { ro = new ResizeObserver(schedule); ro.observe(body); } else window.addEventListener('resize', schedule);
schedule();
setTimeout(schedule, 300);

/* destroy — called before re-mounting with new data (grid changed after a selector change) */
return function() {
  dead = true; expanded = false; cancelAnimationFrame(rafId); if (ro) ro.disconnect();
  [card, tip, typeof titleTip !== 'undefined' ? titleTip : null, typeof backdrop !== 'undefined' ? backdrop : null].forEach(function(e) { if (e && e.parentNode) e.parentNode.removeChild(e); });
};
}  // end mount()

/* ── Load data, re-load when the source grid re-renders (page selector / filter change) ── */
var destroy = null, lastSig = null;
function load() {
  var data = CONFIG.dataSource === 'grid' ? readGrid() : readConcat();
  if (CONFIG.fillMissing !== 'none') {
    var gap = CONFIG.fillMissing === 'gap';
    var f = periodFill(data.rawX, [data.rawY.map(function(v) { return gap ? (isNaN(parseNum(v)) ? null : v) : v.trim() === '' ? '0' : v; })], gap ? null : '0');
    data.rawX = f.rawX; data.rawY = f.cols[0];
    if (f.warn) data.warn = (data.warn ? data.warn + ' | ' : '') + f.warn;
  }
  var sig = JSON.stringify(data);
  if (sig === lastSig) return;  // nothing changed → keep the chart (and its scroll position)
  lastSig = sig;
  if (destroy) destroy();
  destroy = mount(data);
}
load();
if (CONFIG.dataSource === 'grid') mstrGridWatch(load, 'tlc-card-' + uid);
})();
<\/script>
</body>
</html>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 15. MERGED TREND CHART
// ══════════════════════════════════════════════════════════════
{
  id: 'trend-line-merged',
  name: 'Merged Trend Chart',
  hasPreview: true,
  description: 'Trend Line Chart for series that were merged over time (e.g. IR + TS → IRTS): up to two predecessor lines, then one line, with a marked transition.',
  effectDescription: 'Special case of the Trend Line Chart. Each series has its own values + time labels concat (same filter), so the chart finds by itself where the predecessors end and the main series starts — no hard-coded date, survives data reloads. A dashed marker with dotted connectors highlights the transition. Smooth line chart with area fill and value labels. Unlike native MSTR charts it opens scrolled to the RIGHT (latest data) and stays pinned there on resize. Drag, mouse wheel or the scrollbar reveal history; the » button jumps back to the latest point.',
  groups: [
    { name: 'Basic', open: true, fields: [
      { key: 'title',           label: 'Title (empty = no header)',  type: 'text',    default: 'IR + TS' },
      { key: 'titleColor',      label: 'Title color',                type: 'color',   default: '#919FB4' },
      { key: 'headerValueShow', label: 'Show last value + change in header', type: 'boolean', default: true },
      { key: 'separator',       label: 'Data separator (MSTR concat)', type: 'text',  default: ';' },
      { key: 'valueFormat',     label: 'Value label format',         type: 'select',  default: 'compact', options: [{v:'compact',l:'Compact (3.03M)'},{v:'full',l:'Full (3,031,235)'}] },
      { key: 'decimals',        label: 'Decimal places',             type: 'number',  default: 2, min: 0, max: 4 },
      { key: 'helpId',          label: 'Help Overlay ID (leave empty to skip)', type: 'text', default: '' },
    ]},
    { name: 'Scrolling', open: true, fields: [
      { key: 'startPosition',   label: 'Initial position',           type: 'select',  default: 'right', options: [{v:'right',l:'Right — latest data'},{v:'left',l:'Left — oldest data'},{v:'today',l:'Centered on today (day / week / month by the labels)'}] },
      { key: 'visiblePoints',   label: 'Points visible at once',     type: 'number',  default: 14, min: 3, max: 200 },
      { key: 'minPointSpacing', label: 'Min. spacing between points (px)', type: 'number', default: 28, min: 6, max: 200 },
      { key: 'wheelScroll',     label: 'Mouse wheel scrolls horizontally', type: 'boolean', default: true },
      { key: 'dragScroll',      label: 'Drag to scroll',             type: 'boolean', default: true },
    ]},
    { name: 'Line', open: true, fields: [
      { key: 'lineColor',       label: 'Main series color',          type: 'color',   default: '#1C8DD4' },
      { key: 'lineWidth',       label: 'Line width (px)',            type: 'number',  default: 2.5, min: 1, max: 8, step: 0.5 },
      { key: 'smooth',          label: 'Smooth curve',               type: 'boolean', default: true },
      { key: 'areaFill',        label: 'Gradient area under line',   type: 'boolean', default: true },
      { key: 'areaOpacity',     label: 'Area opacity (0–1)',         type: 'number',  default: 0.28, min: 0, max: 1, step: 0.02 },
      { key: 'dotShow',         label: 'Show points',                type: 'boolean', default: true },
      { key: 'dotRadius',       label: 'Point radius (px)',          type: 'number',  default: 3.5, min: 1, max: 10, step: 0.5 },
      { key: 'lastPulse',       label: 'Pulsing halo on last point', type: 'boolean', default: true },
    ]},
    { name: 'Merged series', open: true, fields: [
      { key: 'mergeMainName',    label: 'Main series name (legend)',          type: 'text',    default: 'IRTS' },
      { key: 's2Show',           label: 'Series 2 — show',                    type: 'boolean', default: true },
      { key: 's2Name',           label: 'Series 2 — name',                    type: 'text',    default: 'IR' },
      { key: 's2Color',          label: 'Series 2 — color',                   type: 'color',   default: '#2EC4B6' },
      { key: 's3Show',           label: 'Series 3 — show',                    type: 'boolean', default: true },
      { key: 's3Name',           label: 'Series 3 — name',                    type: 'text',    default: 'TS' },
      { key: 's3Color',          label: 'Series 3 — color',                   type: 'color',   default: '#8B7CF6' },
      { key: 'mergeMarker',      label: 'Show merge marker',                  type: 'boolean', default: true },
      { key: 'mergeMarkerLabel', label: 'Merge marker label (empty = "IR + TS → IRTS")', type: 'text', default: '' },
    ]},
    { name: 'Labels & axes', open: true, fields: [
      { key: 'valueLabels',     label: 'Value labels',               type: 'select',  default: 'all', options: [{v:'all',l:'All (thinned when crowded)'},{v:'minmax',l:'Min, max and last'},{v:'last',l:'Last only'},{v:'none',l:'None'}] },
      { key: 'labelColor',      label: 'Value label color',          type: 'color',   default: '#DEDEDE' },
      { key: 'labelFontSize',   label: 'Value label size (px)',      type: 'number',  default: 10, min: 7, max: 18 },
      { key: 'xLabelColor',     label: 'X-axis label color',         type: 'color',   default: '#919FB4' },
      { key: 'xLabelFontSize',  label: 'X-axis label size (px)',     type: 'number',  default: 10, min: 7, max: 18 },
      { key: 'xLabelRotate',    label: 'X-axis label rotation',      type: 'select',  default: '0', options: [{v:'0',l:'Horizontal (thinned)'},{v:'-45',l:'-45°'},{v:'-90',l:'Vertical'}] },
      { key: 'yAxisShow',       label: 'Show Y-axis labels',         type: 'boolean', default: true },
      { key: 'gridShow',        label: 'Show horizontal gridlines',  type: 'boolean', default: true },
      { key: 'yFromZero',       label: 'Y-axis starts at zero',      type: 'boolean', default: false },
    ]},
    { name: 'Expand', open: false, fields: [
      { key: 'expandShow',          label: 'Show expand button (⤢) in header', type: 'boolean', default: true },
      { key: 'expandSize',          label: 'Expanded size (% of window)',      type: 'number',  default: 90, min: 50, max: 100 },
      { key: 'expandVisiblePoints', label: 'Points visible when expanded',     type: 'number',  default: 40, min: 3, max: 400 },
      { key: 'expandFitDefault',    label: 'Expanded view opens in',           type: 'select',  default: 'scroll', options: [{v:'scroll',l:'Scroll (latest data)'},{v:'fit',l:'Fit all data'}] },
    ]},
    { name: 'Title tooltip', open: false, fields: [
      { key: 'tipShow',      label: 'Show tooltip on title hover', type: 'boolean',  default: false },
      { key: 'tipHtml',      label: 'Tooltip body (HTML) — {VALUE1}, {VALUE2} from MSTR; {LAST}, {PERIOD}, {CHANGE} from chart', type: 'textarea', default: 'Live TV users create<ul style="margin:6px 0 0 0;padding-left:16px;"><li><strong style="color:#FF7F27;">{VALUE1}</strong> of all Total Platform users</li><li><strong style="color:#FF7F27;">{VALUE2}</strong> of Linear TV users</li></ul>' },
      { key: 'tipFont',      label: 'Tooltip font',                type: 'text',     default: 'Tahoma, Arial, sans-serif' },
      { key: 'tipFontSize',  label: 'Tooltip font size',           type: 'text',     default: '12px' },
      { key: 'tipTextColor', label: 'Tooltip text color',          type: 'color',    default: '#b0bec5' },
    ]},
    { name: 'Card', open: false, fields: [
      { key: 'bgColor',         label: 'Background (also edge fades)', type: 'color', default: '#16161E' },
      { key: 'borderShow',      label: 'Show border',                type: 'boolean', default: true },
      { key: 'borderColor',     label: 'Border color',               type: 'color',   default: '#393D52' },
      { key: 'changePosColor',  label: 'Change ▲ color',             type: 'color',   default: '#3FA9D0' },
      { key: 'changeNegColor',  label: 'Change ▼ color',             type: 'color',   default: '#9A8FC4' },
    ]},
  ],
  mstrVars: [
    { key: 'yData', label: 'Main series values (current, e.g. IRTS)', default: 'UAA Concat - IRTS',
      fakeValue: (function(){ var a=[]; for (var i=0;i<10;i++) a.push(Math.round(2950000 + Math.sin(i/2)*90000 + i*15000)); return a.join(';'); })() },
    { key: 'xData', label: 'Main series time labels (same filter)', default: 'Timeinterval Concat - IRTS',
      fakeValue: (function(){ var a=[]; for (var i=0;i<10;i++) a.push('2025-W'+(i+35)); return a.join(';'); })() },
    { key: 'y2Data', label: 'Series 2 values (e.g. IR)', default: 'UAA Concat - IR',
      fakeValue: (function(){ var a=[]; for (var i=0;i<30;i++) a.push(Math.round(1900000 + Math.sin(i/3)*120000)); return a.join(';'); })() },
    { key: 'x2Data', label: 'Series 2 time labels (same filter)', default: 'Timeinterval Concat - IR',
      fakeValue: (function(){ var a=[]; for (var i=0;i<30;i++){ var w=i+5; a.push('2025-W'+(w<10?'0':'')+w); } return a.join(';'); })() },
    { key: 'y3Data', label: 'Series 3 values (e.g. TS)', default: 'UAA Concat - TS',
      fakeValue: (function(){ var a=[]; for (var i=0;i<30;i++) a.push(Math.round(1450000 + Math.cos(i/4)*100000)); return a.join(';'); })() },
    { key: 'x3Data', label: 'Series 3 time labels (same filter)', default: 'Timeinterval Concat - TS',
      fakeValue: (function(){ var a=[]; for (var i=0;i<30;i++){ var w=i+5; a.push('2025-W'+(w<10?'0':'')+w); } return a.join(';'); })() },
    { key: 'tipValue1', label: 'Title tooltip {VALUE1} (optional, empty = unused)', default: 'UAA - Live TV % of Total',     fakeValue: '41.2%' },
    { key: 'tipValue2', label: 'Title tooltip {VALUE2} (optional, empty = unused)', default: 'UAA - Live TV % of Linear TV', fakeValue: '63.8%' },
  ],
  generateCode(c, v) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style id="style-INSTANCE">
/* ═══════════════════════════════════════════════════════════════
   MERGED TREND CHART — MicroStrategy HTML Container
   Styles are scoped via INSTANCE placeholder (replaced at runtime).
   ═══════════════════════════════════════════════════════════════ */
.tlc-card-INSTANCE { position:absolute; top:5px; left:5px; right:5px; bottom:5px; box-sizing:border-box; border-radius:8px; padding:10px 12px 6px 12px; display:flex; flex-direction:column; overflow:hidden; font-family:Tahoma, Arial, sans-serif; color:#DEDEDE; }
.tlc-header-INSTANCE { display:flex; align-items:baseline; gap:10px; flex-shrink:0; margin-bottom:4px; min-width:0; }
.tlc-title-INSTANCE { font-size:11px; color:#919FB4; letter-spacing:1.2px; text-transform:uppercase; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.tlc-period-INSTANCE { font-size:10px; color:#6B7890; white-space:nowrap; }
.tlc-hval-INSTANCE { margin-left:auto; font-size:16px; font-weight:bold; color:#F4F4F4; white-space:nowrap; }
.tlc-hchg-INSTANCE { font-size:11px; font-weight:600; white-space:nowrap; }
.tlc-body-INSTANCE { position:relative; flex:1; min-height:0; }
.tlc-scroll-INSTANCE { position:absolute; top:0; left:0; right:0; bottom:0; overflow-x:auto; overflow-y:hidden; scrollbar-width:thin; scrollbar-color:rgba(145,159,180,0.35) transparent; }
.tlc-scroll-INSTANCE::-webkit-scrollbar { height:5px; }
.tlc-scroll-INSTANCE::-webkit-scrollbar-track { background:transparent; }
.tlc-scroll-INSTANCE::-webkit-scrollbar-thumb { background:rgba(145,159,180,0.35); border-radius:3px; }
.tlc-scroll-INSTANCE.tlc-drag-INSTANCE { cursor:grab; }
.tlc-scroll-INSTANCE.tlc-dragging-INSTANCE { cursor:grabbing; }
.tlc-scroll-INSTANCE svg { display:block; user-select:none; }
.tlc-yaxis-INSTANCE { position:absolute; top:0; left:0; bottom:0; pointer-events:none; z-index:2; }
.tlc-fade-INSTANCE { position:absolute; top:0; width:26px; pointer-events:none; z-index:2; transition:opacity 0.2s ease; }
.tlc-jump-INSTANCE { position:absolute; top:0; right:2px; width:22px; height:22px; border-radius:50%; display:flex; align-items:center; justify-content:center; cursor:pointer; z-index:3; color:#DEDEDE; background:rgba(57,61,82,0.85); opacity:0; pointer-events:none; transition:opacity 0.2s ease, box-shadow 0.2s ease; }
.tlc-jump-INSTANCE:hover { box-shadow:0 0 8px 2px rgba(255,255,255,0.2); }
.tlc-jump-INSTANCE.tlc-on-INSTANCE { opacity:1; pointer-events:auto; }
.tlc-tip-INSTANCE { position:fixed; background:#151E2B; border:1px solid rgba(74,158,191,0.3); border-radius:5px; padding:5px 9px; font-family:Tahoma, Arial, sans-serif; font-size:11px; color:#DEDEDE; white-space:nowrap; pointer-events:none; opacity:0; transition:opacity 0.12s ease; z-index:10000; box-shadow:0 4px 12px rgba(0,0,0,0.4); }
.tlc-tip-lbl-INSTANCE { color:#8A9BB0; margin-right:6px; }
.tlc-tip-val-INSTANCE { font-weight:bold; color:#FFFFFF; }
.tlc-exp-INSTANCE { display:inline-flex; align-items:center; justify-content:center; align-self:center; flex-shrink:0; width:20px; height:20px; border-radius:4px; color:#919FB4; cursor:pointer; transition:color 0.15s ease, background 0.15s ease; }
.tlc-exp-INSTANCE:hover { color:#FFFFFF; background:rgba(145,159,180,0.18); }
.tlc-hfloat-INSTANCE { position:absolute; top:6px; right:8px; z-index:4; margin:0; }
.tlc-hfloat-INSTANCE .tlc-exp-INSTANCE { background:rgba(22,22,30,0.75); }
.tlc-hfloat-INSTANCE .tlc-exp-INSTANCE:hover { background:rgba(57,61,82,0.95); }
.tlc-backdrop-INSTANCE { position:fixed; top:0; left:0; right:0; bottom:0; z-index:9000; background:rgba(0,0,0,0.6); display:flex; align-items:center; justify-content:center; animation:tlc-fadein-INSTANCE 0.18s ease-out; }
.tlc-modal-INSTANCE { position:relative; max-width:calc(100vw - 16px); max-height:calc(100vh - 16px); border-radius:10px; box-shadow:0 12px 48px rgba(0,0,0,0.6); }
@keyframes tlc-fadein-INSTANCE { from { opacity:0; } to { opacity:1; } }
.tlc-big-INSTANCE { top:0; left:0; right:0; bottom:0; padding:16px 20px 10px 20px; }
.tlc-big-INSTANCE .tlc-title-INSTANCE { font-size:14px; }
.tlc-big-INSTANCE .tlc-period-INSTANCE { font-size:12px; }
.tlc-big-INSTANCE .tlc-hval-INSTANCE { font-size:24px; }
.tlc-big-INSTANCE .tlc-hchg-INSTANCE { font-size:14px; }
.tlc-legend-INSTANCE { display:inline-flex; align-items:center; gap:10px; align-self:center; font-size:10px; color:#919FB4; white-space:nowrap; overflow:hidden; }
.tlc-legend-INSTANCE i { display:inline-block; width:7px; height:7px; border-radius:50%; margin-right:4px; vertical-align:middle; }
.tlc-hbtns-INSTANCE { display:inline-flex; align-items:center; gap:10px; align-self:center; flex-shrink:0; }
.tlc-seg-INSTANCE { display:none; border:1px solid rgba(145,159,180,0.35); border-radius:11px; overflow:hidden; font-size:11px; line-height:1; }
.tlc-big-INSTANCE .tlc-seg-INSTANCE.tlc-on-INSTANCE { display:inline-flex; }
.tlc-seg-opt-INSTANCE { padding:4px 10px; color:#919FB4; cursor:pointer; transition:color 0.15s ease, background 0.15s ease; white-space:nowrap; }
.tlc-seg-opt-INSTANCE:hover { color:#FFFFFF; }
.tlc-seg-opt-INSTANCE.tlc-act-INSTANCE { color:#FFFFFF; background:rgba(145,159,180,0.25); cursor:default; }
@keyframes tlc-pulse-INSTANCE { 0% { opacity:0.55; r:4px; } 100% { opacity:0; r:13px; } }
.tlc-pulse-INSTANCE { animation:tlc-pulse-INSTANCE 1.8s ease-out infinite; }
</style>
</head>
<body>
<!-- [INPUT][DATA] Main (current) series — values, e.g. "UAA Concat - IRTS" -->
<span id="mstr-data-y-INSTANCE" style="display:none">{[${v.yData}]}</span>
<!-- [INPUT][DATA] Main (current) series — time labels with the SAME filter, e.g. "Timeinterval Concat - IRTS" -->
<span id="mstr-data-x-INSTANCE" style="display:none">{[${v.xData}]}</span>
<!-- [INPUT][DATA] Predecessor series 2 / 3 — values + time labels with the SAME filter, e.g. "UAA Concat - IR" + "Timeinterval Concat - IR" -->
<span id="mstr-data-y2-INSTANCE" style="display:none">${c.s2Show && v.y2Data ? '{[' + v.y2Data + ']}' : ''}</span>
<span id="mstr-data-x2-INSTANCE" style="display:none">${c.s2Show && v.x2Data ? '{[' + v.x2Data + ']}' : ''}</span>
<span id="mstr-data-y3-INSTANCE" style="display:none">${c.s3Show && v.y3Data ? '{[' + v.y3Data + ']}' : ''}</span>
<span id="mstr-data-x3-INSTANCE" style="display:none">${c.s3Show && v.x3Data ? '{[' + v.x3Data + ']}' : ''}</span>
<!-- [INPUT][DATA] Metric — title tooltip {VALUE1} / {VALUE2} (optional), e.g. "41.2%" -->
<span id="mstr-data-t1-INSTANCE" style="display:none">${c.tipShow && v.tipValue1 ? '{[' + v.tipValue1 + ']}' : ''}</span>
<span id="mstr-data-t2-INSTANCE" style="display:none">${c.tipShow && v.tipValue2 ? '{[' + v.tipValue2 + ']}' : ''}</span>
<div id="tlc-root-INSTANCE"></div>
<script>
(function() {
/* ═══════════════════════════════════════════════════════════════
   CONFIGURATION — edit values below
   ═══════════════════════════════════════════════════════════════ */
var CONFIG = {
  title:           ${JSON.stringify(c.title)},
  titleColor:      ${JSON.stringify(c.titleColor)},
  headerValueShow: ${c.headerValueShow},
  separator:       ${JSON.stringify(c.separator)},
  valueFormat:     ${JSON.stringify(c.valueFormat)},   // 'compact' | 'full'
  decimals:        ${c.decimals},
  startPosition:   ${JSON.stringify(c.startPosition)}, // 'right' = open on latest data, 'left' = oldest, 'today' = today in the middle
  visiblePoints:   ${c.visiblePoints},
  minPointSpacing: ${c.minPointSpacing},
  wheelScroll:     ${c.wheelScroll},
  dragScroll:      ${c.dragScroll},
  lineColor:       ${JSON.stringify(c.lineColor)},
  lineWidth:       ${c.lineWidth},
  smooth:          ${c.smooth},
  areaFill:        ${c.areaFill},
  areaOpacity:     ${c.areaOpacity},
  dotShow:         ${c.dotShow},
  dotRadius:       ${c.dotRadius},
  lastPulse:       ${c.lastPulse},
  valueLabels:     ${JSON.stringify(c.valueLabels)},   // 'all' | 'minmax' | 'last' | 'none'
  labelColor:      ${JSON.stringify(c.labelColor)},
  labelFontSize:   ${c.labelFontSize},
  xLabelColor:     ${JSON.stringify(c.xLabelColor)},
  xLabelFontSize:  ${c.xLabelFontSize},
  xLabelRotate:    ${parseInt(c.xLabelRotate, 10) || 0},  // 0 | -45 | -90
  yAxisShow:       ${c.yAxisShow},
  gridShow:        ${c.gridShow},
  yFromZero:       ${c.yFromZero},
  bgColor:         ${JSON.stringify(c.bgColor)},
  borderShow:      ${c.borderShow},
  borderColor:     ${JSON.stringify(c.borderColor)},
  changePosColor:  ${JSON.stringify(c.changePosColor)},
  changeNegColor:  ${JSON.stringify(c.changeNegColor)},
};
var MERGE = {
  mainName:    ${JSON.stringify(c.mergeMainName)},    // legend name of the main (current) series
  markerShow:  ${c.mergeMarker},                      // dashed line where the main series takes over
  markerLabel: ${JSON.stringify(c.mergeMarkerLabel)}, // empty = built from names, e.g. "IR + TS → IRTS"
  series: [  // predecessor series — drawn only where they have data (spans mstr-data-y2/x2, y3/x3)
    { show: ${c.s2Show}, name: ${JSON.stringify(c.s2Name)}, color: ${JSON.stringify(c.s2Color)} },
    { show: ${c.s3Show}, name: ${JSON.stringify(c.s3Name)}, color: ${JSON.stringify(c.s3Color)} },
  ],
};
var EXPAND = {
  show:          ${c.expandShow},           // ⤢ button in header opens the chart in an overlay
  size:          ${c.expandSize},           // overlay size in % of the browser window
  visiblePoints: ${c.expandVisiblePoints},  // points visible at once when expanded
  fitDefault:    ${JSON.stringify(c.expandFitDefault === 'fit')},  // true = expanded view opens with ALL data fitted (no scroll)
};
var TOOLTIP = {
  show:      ${c.tipShow},
  html:      ${JSON.stringify(c.tipHtml)},  /* {VALUE1}/{VALUE2} = MSTR values; {LAST}, {PERIOD}, {CHANGE} = from chart data */
  font:      ${JSON.stringify(c.tipFont)},
  fontSize:  ${JSON.stringify(c.tipFontSize)},
  textColor: ${JSON.stringify(c.tipTextColor)},
};
/* ═══════════════════════════════════════════════════════════════ */
var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
var styleEl = document.getElementById('style-INSTANCE');
if (styleEl) { styleEl.id = 'style-' + uid; styleEl.textContent = styleEl.textContent.split('INSTANCE').join(uid); }
['mstr-data-y-INSTANCE','mstr-data-x-INSTANCE','mstr-data-y2-INSTANCE','mstr-data-x2-INSTANCE','mstr-data-y3-INSTANCE','mstr-data-x3-INSTANCE','mstr-data-t1-INSTANCE','mstr-data-t2-INSTANCE','tlc-root-INSTANCE'].forEach(function(id) { var el = document.getElementById(id); if (el) el.id = id.split('INSTANCE').join(uid); });
var rootEl = document.getElementById('tlc-root-' + uid);
var SVGNS = 'http://www.w3.org/2000/svg';

/* ── Data ─────────────────────────────────────────────────────── */
${NUM_JS}
${PERIOD_JS}
${TODAY_JS}
function parseNum(s) {
  s = s.split(' ').join('').split(String.fromCharCode(160)).join('');
  s = numNorm(s);
  return parseFloat(s);
}
function parseSeries(key) {
  var rawY = ((document.getElementById('mstr-data-y' + key + '-' + uid) || {}).textContent || '').split(CONFIG.separator);
  var rawX = ((document.getElementById('mstr-data-x' + key + '-' + uid) || {}).textContent || '').split(CONFIG.separator).map(function(s) { return s.trim(); });
  var offset = rawX.length - rawY.length;  // always align labels to the END (latest data); extra or missing labels are the oldest ones
  var vals = [], lbls = [];
  for (var j = 0; j < rawY.length; j++) {
    var num = parseNum(rawY[j]);
    if (!isNaN(num)) { vals.push(num); lbls.push(rawX[j + offset] || ''); }
  }
  /* X-axis diagnostics — shown inside the chart so a broken MSTR binding is visible, not silent */
  var xc = rawX.filter(function(s) { return s.length > 0; }).length, nv = vals.length;
  var warn = nv === 0 ? '' : xc === 0 ? 'X-axis data is empty \\u2014 check the X attribute in the container'
    : xc === 1 && nv > 1 ? 'X-axis: 1 label for ' + nv + ' values \\u2014 check separator "' + CONFIG.separator + '"'
    : xc < nv ? 'X-axis: ' + xc + ' labels for ' + nv + ' values \\u2014 oldest ' + (nv - xc) + ' points have no date'
    : '';
  return { vals: vals, lbls: lbls, warn: warn, xCount: xc };
}
var SERIES = [{ key: '', name: MERGE.mainName, color: CONFIG.lineColor }];
MERGE.series.forEach(function(s, k) { if (s.show) SERIES.push({ key: String(k + 2), name: s.name, color: s.color }); });
SERIES.forEach(function(s) { var p = parseSeries(s.key); s.vals = p.vals; s.lbls = p.lbls; s.warn = p.warn; s.xCount = p.xCount; });
SERIES = SERIES.filter(function(s, k) { return k === 0 || s.vals.length > 0; });  // a predecessor with no data (e.g. after a reload) just disappears
var multi = SERIES.length > 1;
var labels, i;
if (!multi) { labels = SERIES[0].lbls; SERIES[0].data = SERIES[0].vals; }
else {
  /* merge all series on one time axis — ISO-like labels (2026-10-12, 2026-W41, 2026-10) sort correctly as text */
  var seen = {};
  SERIES.forEach(function(s) { s.lbls.forEach(function(l) { if (l) seen[l] = 1; }); });
  labels = Object.keys(seen).sort();
  SERIES.forEach(function(s) {
    var m = {}; s.lbls.forEach(function(l, j) { if (l) m[l] = s.vals[j]; });
    s.data = labels.map(function(l) { return m.hasOwnProperty(l) ? m[l] : null; });
  });
}
var n = labels.length;
SERIES.forEach(function(s) { s.first = -1; s.last = -1; for (var j = 0; j < n; j++) if (s.data[j] !== null) { if (s.first < 0) s.first = j; s.last = j; } });
var main = SERIES[0], values = main.data;  // main = current series (e.g. IRTS); contains null before it starts
var mLast = main.last, mPrev = mLast > 0 && values[mLast - 1] !== null ? mLast - 1 : -1;  // no change % across the merge
var xCount = main.xCount;
var xWarn = SERIES.map(function(s) { return s.warn ? (multi ? s.name + ': ' : '') + s.warn : ''; }).filter(function(w) { return w; }).join(' | ');
if (xWarn && window.console) console.warn('[Merged Trend Chart] ' + xWarn);
var MAX_LBL = 20;
labels = labels.map(function(s) { return s.length > MAX_LBL ? s.slice(0, MAX_LBL - 1) + '\\u2026' : s; });

function fmtFull(x) { return x.toLocaleString('en-US', { maximumFractionDigits: CONFIG.decimals }); }
function fmtCompact(x) {
  var a = Math.abs(x);
  if (a >= 1e9) return (x / 1e9).toFixed(CONFIG.decimals) + 'B';
  if (a >= 1e6) return (x / 1e6).toFixed(CONFIG.decimals) + 'M';
  if (a >= 1e3) return (x / 1e3).toFixed(Math.min(CONFIG.decimals, 1)) + 'K';
  return fmtFull(x);
}
function fmt(x) { return CONFIG.valueFormat === 'full' ? fmtFull(x) : fmtCompact(x); }
function fmtAxis(x) { var a = Math.abs(x); if (a >= 1e9) return +(x / 1e9).toFixed(2) + 'B'; if (a >= 1e6) return +(x / 1e6).toFixed(2) + 'M'; if (a >= 1e3) return +(x / 1e3).toFixed(1) + 'K'; return +x.toFixed(2) + ''; }

/* ── DOM skeleton ─────────────────────────────────────────────── */
var card = document.createElement('div'); card.className = 'tlc-card-' + uid;
card.style.background = CONFIG.bgColor;
card.style.border = CONFIG.borderShow ? '1px solid ' + CONFIG.borderColor : 'none';
${c.helpId ? `card.setAttribute('data-help-id', ${JSON.stringify(c.helpId)});` : ''}
var header = null;
if (CONFIG.title || CONFIG.headerValueShow || EXPAND.show) {
  header = document.createElement('div'); header.className = 'tlc-header-' + uid;
  var headerFloat = !CONFIG.title && !CONFIG.headerValueShow;  // only buttons left → float them in the corner, no empty band
  if (headerFloat) header.className += ' tlc-hfloat-' + uid;
  if (CONFIG.title) { var t = document.createElement('span'); t.className = 'tlc-title-' + uid; t.textContent = CONFIG.title; if (CONFIG.titleColor) t.style.color = CONFIG.titleColor; header.appendChild(t); }
  var addLegend = function() {
    if (!multi) return;
    var lg = document.createElement('span'); lg.className = 'tlc-legend-' + uid;
    SERIES.slice(1).concat([main]).forEach(function(s) { var it = document.createElement('span'); it.innerHTML = '<i style="background:' + s.color + '"></i>'; it.appendChild(document.createTextNode(s.name)); lg.appendChild(it); });
    header.appendChild(lg);
  };
  if (CONFIG.headerValueShow && mLast >= 0) {
    var per = document.createElement('span'); per.className = 'tlc-period-' + uid; per.textContent = labels[mLast]; header.appendChild(per);
    addLegend();
    var hv = document.createElement('span'); hv.className = 'tlc-hval-' + uid; hv.textContent = fmtFull(values[mLast]); header.appendChild(hv);
    if (mPrev >= 0 && values[mPrev] !== 0) {
      var pct = (values[mLast] - values[mPrev]) / Math.abs(values[mPrev]) * 100;
      var hc = document.createElement('span'); hc.className = 'tlc-hchg-' + uid;
      hc.textContent = (pct > 0 ? '\\u25B2 +' : pct < 0 ? '\\u25BC ' : '\\u25A0 ') + pct.toFixed(1) + '%';
      hc.style.color = pct >= 0 ? CONFIG.changePosColor : CONFIG.changeNegColor;
      header.appendChild(hc);
    }
  } else addLegend();
  card.appendChild(header);
}
var body = document.createElement('div'); body.className = 'tlc-body-' + uid; card.appendChild(body);
var scroller = document.createElement('div'); scroller.className = 'tlc-scroll-' + uid + (CONFIG.dragScroll ? ' tlc-drag-' + uid : ''); body.appendChild(scroller);
var yAxis = document.createElement('div'); yAxis.className = 'tlc-yaxis-' + uid; body.appendChild(yAxis);
var fadeL = document.createElement('div'); fadeL.className = 'tlc-fade-' + uid; body.appendChild(fadeL);
var fadeR = document.createElement('div'); fadeR.className = 'tlc-fade-' + uid; fadeR.style.right = '0'; body.appendChild(fadeR);
var jumpBtn = document.createElement('div'); jumpBtn.className = 'tlc-jump-' + uid; jumpBtn.title = 'Jump to latest';
jumpBtn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 6 12 12 6 18"/><polyline points="12 6 18 12 12 18"/></svg>';
body.appendChild(jumpBtn);
if (xWarn) {
  var warnEl = document.createElement('div');
  if (xCount > 1) {
    /* axis still has labels → compact icon in the top-left corner, full text on hover */
    warnEl.textContent = '\\u26A0'; warnEl.title = xWarn;
    warnEl.style.cssText = 'position:absolute;left:44px;top:0;z-index:3;font-size:12px;line-height:1;color:#E5A04B;cursor:help;opacity:0.85;';
  } else {
    /* no usable labels → the axis area is empty, show the full message there */
    warnEl.textContent = '\\u26A0 ' + xWarn;
    warnEl.style.cssText = 'position:absolute;left:44px;right:8px;bottom:10px;z-index:3;font-size:10px;color:#E5A04B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;';
  }
  body.appendChild(warnEl);
}
rootEl.appendChild(card);
var tip = document.createElement('div'); tip.className = 'tlc-tip-' + uid; document.body.appendChild(tip);

/* ── Title tooltip (hover on header) ──────────────────────────── */
if (TOOLTIP.show && header) {
  var tv1 = ((document.getElementById('mstr-data-t1-' + uid) || {}).textContent || '').trim();
  var tv2 = ((document.getElementById('mstr-data-t2-' + uid) || {}).textContent || '').trim();
  var chg = mPrev >= 0 && values[mPrev] !== 0 ? (values[mLast] - values[mPrev]) / Math.abs(values[mPrev]) * 100 : null;
  var titleTip = document.createElement('div');
  titleTip.style.cssText = 'position:fixed;background:#1a2535;border:1px solid #2e3f55;box-shadow:0 4px 16px rgba(0,0,0,0.45);border-radius:6px;padding:10px 13px;min-width:200px;max-width:280px;white-space:normal;line-height:1.5;pointer-events:none;opacity:0;transition:opacity 0.15s ease;z-index:9999;font-family:' + TOOLTIP.font + ';font-size:' + TOOLTIP.fontSize + ';color:' + TOOLTIP.textColor + ';';
  titleTip.innerHTML = TOOLTIP.html.split('{VALUE1}').join(tv1).split('{VALUE2}').join(tv2)
    .split('{LAST}').join(mLast >= 0 ? fmtFull(values[mLast]) : '')
    .split('{PERIOD}').join(mLast >= 0 ? labels[mLast] : '')
    .split('{CHANGE}').join(chg === null ? '' : (chg >= 0 ? '+' : '') + chg.toFixed(1) + '%');
  document.body.appendChild(titleTip);
  header.style.cursor = 'help';
  header.addEventListener('mousemove', function(e) {
    var tw = titleTip.offsetWidth, th = titleTip.offsetHeight, px = e.clientX + 14, py = e.clientY + 14;
    if (px + tw > window.innerWidth) px = e.clientX - tw - 14;
    if (py + th > window.innerHeight) py = e.clientY - th - 14;
    titleTip.style.left = px + 'px'; titleTip.style.top = py + 'px'; titleTip.style.opacity = '1';
  });
  header.addEventListener('mouseleave', function() { titleTip.style.opacity = '0'; });
}

/* ── Helpers ──────────────────────────────────────────────────── */
function el(tag, attrs, parent) { var e = document.createElementNS(SVGNS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
function linePath(p) {
  var d = 'M' + p[0].x + ',' + p[0].y, k;
  if (!CONFIG.smooth || p.length < 3) { for (k = 1; k < p.length; k++) d += 'L' + p[k].x + ',' + p[k].y; return d; }
  /* monotone cubic (Fritsch–Carlson) — smooth, never overshoots the data */
  var m = [], tg = [], len = p.length;
  for (k = 0; k < len - 1; k++) m[k] = (p[k + 1].y - p[k].y) / (p[k + 1].x - p[k].x);
  tg[0] = m[0]; tg[len - 1] = m[len - 2];
  for (k = 1; k < len - 1; k++) tg[k] = m[k - 1] * m[k] <= 0 ? 0 : (m[k - 1] + m[k]) / 2;
  for (k = 0; k < len - 1; k++) {
    if (m[k] === 0) { tg[k] = 0; tg[k + 1] = 0; continue; }
    var a = tg[k] / m[k], b = tg[k + 1] / m[k], s = a * a + b * b;
    if (s > 9) { var q = 3 / Math.sqrt(s); tg[k] = q * a * m[k]; tg[k + 1] = q * b * m[k]; }
  }
  for (k = 0; k < len - 1; k++) {
    var h = (p[k + 1].x - p[k].x) / 3;
    d += 'C' + (p[k].x + h) + ',' + (p[k].y + tg[k] * h) + ',' + (p[k + 1].x - h) + ',' + (p[k + 1].y - tg[k + 1] * h) + ',' + p[k + 1].x + ',' + p[k + 1].y;
  }
  return d;
}
function niceStep(range, count) { var raw = range / count, p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), f = raw / p; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p; }

/* ── Scroll state ─────────────────────────────────────────────── */
var todayIdx = CONFIG.startPosition === 'today' ? periodTodayIndex(labels) : -1, todayDone = false;   // 'today': the period that contains today in the middle
var stickEnd = CONFIG.startPosition !== 'left' && todayIdx < 0;
function atEnd() { return scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 2; }
function updateEdges() {
  var end = atEnd();
  fadeL.style.opacity = scroller.scrollLeft > 2 ? '1' : '0';
  fadeR.style.opacity = end ? '0' : '1';
  if (end) jumpBtn.classList.remove('tlc-on-' + uid); else jumpBtn.classList.add('tlc-on-' + uid);
}
function scrollToEnd() { scroller.scrollLeft = scroller.scrollWidth; }
scroller.addEventListener('scroll', function() { stickEnd = atEnd(); updateEdges(); hideTip(); });
jumpBtn.addEventListener('click', function(e) { e.stopPropagation(); if (scroller.scrollTo) scroller.scrollTo({ left: scroller.scrollWidth, behavior: 'smooth' }); else scrollToEnd(); });
if (CONFIG.wheelScroll) {
  scroller.addEventListener('wheel', function(e) {
    var d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; var before = scroller.scrollLeft;
    scroller.scrollLeft += d; if (scroller.scrollLeft !== before) e.preventDefault();
  }, { passive: false });
}
var drag = null;
if (CONFIG.dragScroll) {
  scroller.addEventListener('mousedown', function(e) { if (e.button !== 0) return; drag = { x: e.clientX, s: scroller.scrollLeft }; scroller.classList.add('tlc-dragging-' + uid); e.preventDefault(); });
  document.addEventListener('mousemove', function(e) { if (drag) scroller.scrollLeft = drag.s - (e.clientX - drag.x); });
  document.addEventListener('mouseup', function() { if (drag) { drag = null; scroller.classList.remove('tlc-dragging-' + uid); } });
}
function hideTip() { tip.style.opacity = '0'; }

/* ── Render ───────────────────────────────────────────────────── */
/* Narrow container: keep the title readable — hide period, legend and change % (in this order) until the header fits */
function fitHeader() {
  if (!header) return;
  if (headerFloat) { jumpBtn.style.right = (header.offsetWidth + 4) + 'px'; return; }  // sit left of the floating buttons/legend
  var opt = [per, header.querySelector('.tlc-legend-' + uid), hc];
  opt.forEach(function(e) { if (e) e.style.display = ''; });
  for (var k = 0; k < opt.length; k++) {
    var over = header.scrollWidth > header.clientWidth + 1 || (t && t.scrollWidth > t.clientWidth + 1);
    if (!over) break;
    if (opt[k]) opt[k].style.display = 'none';
  }
}
var lastW = 0, lastH = 0;
function render() {
  var W = body.clientWidth, H = body.clientHeight;
  if (W < 20 || H < 20 || n === 0) return;
  if (W === lastW && H === lastH) return; lastW = W; lastH = H;
  fitHeader();
  var prevRatio = scroller.scrollWidth > scroller.clientWidth ? scroller.scrollLeft / (scroller.scrollWidth - scroller.clientWidth) : 0;
  var big = expanded ? 1.15 : 1, vp = expanded ? EXPAND.visiblePoints : CONFIG.visiblePoints;
  var rot = CONFIG.xLabelRotate, xf = Math.round(CONFIG.xLabelFontSize * big), lf = Math.round(CONFIG.labelFontSize * big);
  var maxLblChars = 0; for (var i = 0; i < n; i++) maxLblChars = Math.max(maxLblChars, labels[i].length);
  var lblTextW = maxLblChars * xf * 0.58;
  var xAxisH = rot === 0 ? xf + 8 : rot === -90 ? lblTextW + 8 : lblTextW * 0.72 + 10;
  var padL = CONFIG.yAxisShow ? 40 : 6, padR = CONFIG.valueLabels === 'none' ? 12 : 26, padT = CONFIG.valueLabels === 'none' ? 8 : lf + 8, padB = xAxisH + 8;
  var gapL = 12;  // keeps the first point and its labels clear of the pinned y-axis
  var avail = W - padL - gapL - padR;
  var fits = n <= vp || (expanded && fitAll);
  var spacing = n <= 1 ? 0 : fits ? avail / (n - 1) : Math.max(CONFIG.minPointSpacing, avail / (vp - 1));
  var dense = spacing > 0 && spacing < CONFIG.dotRadius * 2 + 3;  // points would merge → draw only the last one
  /* data fits → exactly the box width and no scrollbar at all (sub-pixel rounding in MSTR would otherwise show one) */
  var totalW = fits ? W : Math.max(W, padL + gapL + spacing * (n - 1) + padR);
  scroller.style.overflowX = fits ? 'hidden' : 'auto';
  /* measure the real horizontal scrollbar (MSTR/browser may ignore the thin style) and draw only above it */
  scroller.innerHTML = '<div style="width:' + totalW + 'px;height:1px"></div>';
  H -= Math.max(0, scroller.offsetHeight - scroller.clientHeight);
  var plotH = Math.max(10, H - padT - padB);

  var allVals = []; SERIES.forEach(function(s) { s.data.forEach(function(v) { if (v !== null) allVals.push(v); }); });
  var lo = Math.min.apply(null, allVals), hi = Math.max.apply(null, allVals);
  var pad = (hi - lo) * 0.12 || Math.abs(hi) * 0.1 || 1; lo -= pad; hi += pad;
  if (CONFIG.yFromZero && Math.min.apply(null, allVals) >= 0) lo = 0;
  var step = niceStep(hi - lo, Math.max(2, Math.min(4, Math.floor(plotH / 28))));
  function Y(val) { return padT + (hi - val) / (hi - lo) * plotH; }
  function X(idx) { return n === 1 ? padL + gapL + avail / 2 : padL + gapL + idx * spacing; }
  SERIES.forEach(function(s) { s.pts = s.data.map(function(val, idx) { return val === null ? null : { x: X(idx), y: Y(val) }; }); });
  var pts = main.pts;
  var baseY = padT + plotH;

  scroller.innerHTML = '';
  var svg = el('svg', { width: totalW, height: H }, scroller);
  var defs = el('defs', {}, svg);
  SERIES.forEach(function(s, k) {
    var grad = el('linearGradient', { id: 'tlc-grad-' + uid + '-' + k, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    el('stop', { offset: '0%', 'stop-color': s.color, 'stop-opacity': CONFIG.areaOpacity * (k === 0 ? 1 : 0.5) }, grad);
    el('stop', { offset: '100%', 'stop-color': s.color, 'stop-opacity': 0 }, grad);
  });
  var glow = el('filter', { id: 'tlc-glow-' + uid, x: '-20%', y: '-50%', width: '140%', height: '200%' }, defs);
  el('feGaussianBlur', { stdDeviation: 3, result: 'b' }, glow);
  var mg = el('feMerge', {}, glow); el('feMergeNode', { in: 'b' }, mg); el('feMergeNode', { in: 'SourceGraphic' }, mg);

  /* gridlines + y-axis labels (labels in a pinned overlay) */
  yAxis.innerHTML = ''; yAxis.style.width = padL + 'px';
  yAxis.style.bottom = 'auto'; yAxis.style.height = H + 'px';  // stop above the horizontal scrollbar so its thumb stays visible
  yAxis.style.background = CONFIG.bgColor;
  var ySvg = el('svg', { width: padL, height: H }, yAxis);
  for (var tv = Math.ceil(lo / step) * step; tv <= hi; tv += step) {
    var gy = Math.round(Y(tv)) + 0.5;
    if (CONFIG.gridShow) el('line', { x1: 0, x2: totalW, y1: gy, y2: gy, stroke: 'rgba(145,159,180,0.12)', 'stroke-width': 1 }, svg);
    if (CONFIG.yAxisShow) { var yt = el('text', { x: padL - 8, y: gy + 3, 'text-anchor': 'end', fill: '#6B7890', 'font-size': 9, 'font-family': 'Tahoma, Arial, sans-serif' }, ySvg); yt.textContent = fmtAxis(tv); }
  }
  fadeL.style.left = padL + 'px'; fadeL.style.height = H + 'px';
  fadeL.style.background = 'linear-gradient(to right,' + CONFIG.bgColor + ', transparent)';
  fadeR.style.height = H + 'px';
  fadeR.style.background = 'linear-gradient(to left,' + CONFIG.bgColor + ', transparent)';

  /* area + line per series (predecessors first, main on top); gaps are not bridged */
  for (var k = SERIES.length - 1; k >= 0; k--) {
    var sr = SERIES[k], run = [];
    for (i = 0; i <= n; i++) {
      var rp = i < n ? sr.pts[i] : null;
      if (rp) { run.push(rp); continue; }
      if (run.length > 1) {
        var d = linePath(run);
        if (CONFIG.areaFill) el('path', { d: d + 'L' + run[run.length - 1].x + ',' + baseY + 'L' + run[0].x + ',' + baseY + 'Z', fill: 'url(#tlc-grad-' + uid + '-' + k + ')' }, svg);
        el('path', { d: d, fill: 'none', stroke: sr.color, 'stroke-width': k === 0 ? CONFIG.lineWidth : Math.max(1, CONFIG.lineWidth - 0.5), 'stroke-linejoin': 'round', 'stroke-linecap': 'round', filter: 'url(#tlc-glow-' + uid + ')' }, svg);
      }
      run = [];
    }
  }
  /* merge marker — dashed line where the main series takes over + dotted connectors from the predecessors' last points */
  if (multi && MERGE.markerShow && main.first > 0) {
    var f = main.first, pf = main.pts[f];
    var touching = SERIES.some(function(s, k) { return k > 0 && s.last === f - 1; });
    var mkX = touching ? (X(f - 1) + X(f)) / 2 : X(f) - spacing / 2;
    SERIES.forEach(function(s, k) {
      if (k > 0 && s.last >= 0 && s.last < f) { var q = s.pts[s.last]; el('line', { x1: q.x, y1: q.y, x2: pf.x, y2: pf.y, stroke: s.color, 'stroke-width': 1.5, 'stroke-dasharray': '2 4', 'stroke-linecap': 'round', opacity: 0.75 }, svg); }
    });
    el('line', { x1: mkX, x2: mkX, y1: padT - 2, y2: baseY, stroke: 'rgba(222,222,222,0.4)', 'stroke-width': 1, 'stroke-dasharray': '4 3' }, svg);
    var mkT = el('text', { x: mkX + 5, y: baseY - 6, fill: '#B8C4D6', 'font-size': Math.max(9, lf - 1), 'font-family': 'Tahoma, Arial, sans-serif', stroke: CONFIG.bgColor, 'stroke-width': 3, 'paint-order': 'stroke', 'stroke-linejoin': 'round' }, svg);
    mkT.textContent = MERGE.markerLabel || SERIES.slice(1).map(function(s) { return s.name; }).join(' + ') + ' \\u2192 ' + main.name;
  }

  /* x-axis labels — thinned, anchored to the LAST point so the latest period is always labelled */
  var need = rot === 0 ? lblTextW + 14 : xf * 1.5;
  var xStep = spacing > 0 ? Math.max(1, Math.ceil(need / spacing)) : 1;
  var lastLeft = X(n - 1) + 6 - labels[n - 1].length * xf * 0.58;  // the last label is right-anchored → keep others clear of it
  for (i = n - 1; i >= 0; i -= xStep) {
    var lx = X(i), ly = baseY + 6 + xf;
    if (rot === 0 && i !== n - 1 && lx + labels[i].length * xf * 0.29 > lastLeft - 8) continue;
    var xt = el('text', { x: lx, y: ly, fill: CONFIG.xLabelColor, 'font-size': xf, 'font-family': 'Tahoma, Arial, sans-serif', 'text-anchor': rot === 0 ? 'middle' : 'end' }, svg);
    if (rot !== 0) xt.setAttribute('transform', 'rotate(' + rot + ' ' + lx + ' ' + (baseY + 8) + ')'), xt.setAttribute('y', baseY + 8 + xf * 0.35);
    if (i === n - 1) { xt.setAttribute('fill', '#DEDEDE'); if (rot === 0) xt.setAttribute('text-anchor', 'end'), xt.setAttribute('x', lx + 6); }
    else if (i === 0 && rot === 0) { xt.setAttribute('text-anchor', 'start'); xt.setAttribute('x', lx - 6); }
    xt.textContent = labels[i];
  }

  /* points */
  var dotLayer = el('g', {}, svg);
  if (CONFIG.dotShow) SERIES.forEach(function(s, k) {
    for (var j = 0; j < n; j++) { var q = s.pts[j]; if (q && (!dense || j === s.last)) el('circle', { cx: q.x, cy: q.y, r: k === 0 && j === s.last ? CONFIG.dotRadius + 1 : CONFIG.dotRadius, fill: s.color, stroke: CONFIG.bgColor, 'stroke-width': 1.5 }, dotLayer); }
  });
  if (CONFIG.lastPulse && mLast >= 0) el('circle', { cx: pts[mLast].x, cy: pts[mLast].y, r: 4, fill: 'none', stroke: CONFIG.lineColor, 'stroke-width': 2, 'class': 'tlc-pulse-' + uid }, svg);

  /* value labels — per series; with several series at one date the higher value is labelled above */
  var vMode = dense && CONFIG.valueLabels === 'all' ? 'minmax' : CONFIG.valueLabels;  // compressed data → only min, max, last
  var vStep = spacing > 0 ? Math.max(1, Math.ceil((fmt(hi).length * lf * 0.6 + 8) / spacing)) : 1;
  SERIES.forEach(function(s, k) {
    if (CONFIG.valueLabels === 'none' || s.last < 0) return;
    var dv = s.data, show = {}, j;
    if (vMode === 'all') for (j = s.last; j >= s.first; j -= vStep) if (dv[j] !== null) show[j] = 1;
    if (vMode === 'minmax') { var mn = -1, mx = -1; for (j = s.first; j <= s.last; j++) if (dv[j] !== null) { if (mn < 0 || dv[j] < dv[mn]) mn = j; if (mx < 0 || dv[j] > dv[mx]) mx = j; } show[mn] = 1; show[mx] = 1; }
    show[s.last] = 1;
    for (var key in show) {
      j = +key; var q = s.pts[j]; if (!q) continue;
      var others = []; SERIES.forEach(function(o) { if (o !== s && o.data[j] !== null) others.push(o.data[j]); });
      var above;
      if (others.length) above = dv[j] >= Math.max.apply(null, others);
      else { var a1 = j > 0 ? dv[j - 1] : null, a2 = j < n - 1 ? dv[j + 1] : null; var nb = a1 !== null && a2 !== null ? (a1 + a2) / 2 : a1 !== null ? a1 : a2; above = nb === null || dv[j] >= nb; }
      var isMainLast = k === 0 && j === s.last;
      var vy = above ? q.y - CONFIG.dotRadius - 5 : q.y + CONFIG.dotRadius + lf + 3;
      if (vy > baseY - 2) vy = q.y - CONFIG.dotRadius - 5;
      var vt = el('text', { x: q.x, y: vy, 'text-anchor': j === n - 1 ? 'end' : 'middle', fill: isMainLast ? '#FFFFFF' : (multi && k > 0 ? s.color : CONFIG.labelColor), 'font-size': lf, 'font-weight': isMainLast ? 'bold' : 'normal', 'font-family': 'Tahoma, Arial, sans-serif', stroke: CONFIG.bgColor, 'stroke-width': 3, 'paint-order': 'stroke', 'stroke-linejoin': 'round' }, svg);
      if (j === n - 1) vt.setAttribute('x', q.x + 4);
      else if (j === 0) { vt.setAttribute('text-anchor', 'start'); vt.setAttribute('x', q.x - 4); }
      vt.textContent = fmt(dv[j]);
    }
  });

  /* hover: crosshair + tooltip */
  var cross = el('line', { y1: padT - 4, y2: baseY, stroke: 'rgba(222,222,222,0.35)', 'stroke-width': 1, 'stroke-dasharray': '3 3', opacity: 0 }, svg);
  var hDots = SERIES.map(function(s) { return el('circle', { r: CONFIG.dotRadius + 2.5, fill: s.color, stroke: '#FFFFFF', 'stroke-width': 2, opacity: 0 }, svg); });
  var hit = el('rect', { x: 0, y: 0, width: totalW, height: H, fill: 'transparent' }, svg);
  hit.addEventListener('mousemove', function(e) {
    if (drag) return;
    var r = svg.getBoundingClientRect(), mx = e.clientX - r.left;
    var idx = n === 1 ? 0 : Math.max(0, Math.min(n - 1, Math.round((mx - padL - gapL) / spacing)));
    var p = { x: X(idx), y: Infinity }, rows = '';
    SERIES.forEach(function(s, k) {
      var q = s.pts[idx];
      if (!q) { hDots[k].setAttribute('opacity', 0); return; }
      hDots[k].setAttribute('cx', q.x); hDots[k].setAttribute('cy', q.y); hDots[k].setAttribute('opacity', 1);
      p.y = Math.min(p.y, q.y);
      rows += '<div style="margin-top:2px"><i style="display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:6px;background:' + s.color + '"></i><span class="tlc-tip-lbl-' + uid + '">' + s.name + '</span><span class="tlc-tip-val-' + uid + '">' + fmtFull(s.data[idx]) + '</span></div>';
    });
    cross.setAttribute('x1', p.x); cross.setAttribute('x2', p.x); cross.setAttribute('opacity', 1);
    tip.innerHTML = multi ? '<div class="tlc-tip-lbl-' + uid + '">' + labels[idx] + '</div>' + rows
      : '<span class="tlc-tip-lbl-' + uid + '">' + labels[idx] + '</span><span class="tlc-tip-val-' + uid + '">' + fmtFull(values[idx]) + '</span>';
    tip.style.opacity = '1';
    var tw = tip.offsetWidth, th = tip.offsetHeight, tl = r.left + p.x - tw / 2, tt = r.top + p.y - th - 12;
    if (tl < 4) tl = 4; if (tl + tw > window.innerWidth - 4) tl = window.innerWidth - tw - 4; if (tt < 4) tt = r.top + p.y + 14;
    tip.style.left = tl + 'px'; tip.style.top = tt + 'px';
  });
  hit.addEventListener('mouseleave', function() { cross.setAttribute('opacity', 0); hDots.forEach(function(h) { h.setAttribute('opacity', 0); }); hideTip(); });

  if (todayIdx >= 0 && !todayDone) { todayDone = true; scroller.scrollLeft = Math.max(0, X(todayIdx) - (padL + scroller.clientWidth) / 2); }
  else if (stickEnd) scrollToEnd(); else scroller.scrollLeft = prevRatio * (scroller.scrollWidth - scroller.clientWidth);
  updateEdges();
}

/* MSTR often lays out the container after the script runs → re-render on every size change */
/* ── Expand: move the card into a centered overlay (90 % of the window by default) ── */
var expanded = false, fitAll = EXPAND.fitDefault;
if (EXPAND.show && header) {
  var EXPAND_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';
  var CLOSE_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>';
  var expBtn = document.createElement('span'); expBtn.className = 'tlc-exp-' + uid; expBtn.title = 'Expand'; expBtn.innerHTML = EXPAND_SVG;
  /* Scroll / Fit all switch — visible only in the expanded view and only when data does not fit anyway */
  var seg = document.createElement('span'); seg.className = 'tlc-seg-' + uid;
  var segScroll = document.createElement('span'); segScroll.className = 'tlc-seg-opt-' + uid; segScroll.textContent = 'Scroll'; segScroll.title = 'Scroll through history, latest data on the right';
  var segFit = document.createElement('span'); segFit.className = 'tlc-seg-opt-' + uid; segFit.textContent = 'Fit all'; segFit.title = 'Compress all data to the window width';
  seg.appendChild(segScroll); seg.appendChild(segFit);
  var setFit = function(on) {
    fitAll = on; lastW = 0; hideTip();
    segFit.classList.toggle('tlc-act-' + uid, on); segScroll.classList.toggle('tlc-act-' + uid, !on);
    if (expanded) schedule();
  };
  segScroll.addEventListener('click', function(e) { e.stopPropagation(); if (fitAll) setFit(false); });
  segFit.addEventListener('click', function(e) { e.stopPropagation(); if (!fitAll) setFit(true); });
  seg.addEventListener('mousemove', function(e) { e.stopPropagation(); if (titleTip) titleTip.style.opacity = '0'; });
  setFit(fitAll);
  var hBtns = document.createElement('span'); hBtns.className = 'tlc-hbtns-' + uid;
  hBtns.style.marginLeft = hv ? '8px' : 'auto';  // far right; pushes itself right when the header value is hidden
  hBtns.appendChild(seg); hBtns.appendChild(expBtn);
  header.appendChild(hBtns);
  var backdrop = document.createElement('div'); backdrop.className = 'tlc-backdrop-' + uid;
  var modal = document.createElement('div'); modal.className = 'tlc-modal-' + uid;
  modal.style.width = EXPAND.size + 'vw'; modal.style.height = EXPAND.size + 'vh';
  backdrop.appendChild(modal);
  var setExpanded = function(on) {
    expanded = on; lastW = 0; hideTip(); if (titleTip) titleTip.style.opacity = '0';
    if (n > EXPAND.visiblePoints) seg.classList.add('tlc-on-' + uid);
    if (on) { document.body.appendChild(backdrop); modal.appendChild(card); card.classList.add('tlc-big-' + uid); expBtn.innerHTML = CLOSE_SVG; expBtn.title = 'Close'; }
    else { rootEl.appendChild(card); if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop); card.classList.remove('tlc-big-' + uid); expBtn.innerHTML = EXPAND_SVG; expBtn.title = 'Expand'; }
    schedule();
  };
  expBtn.addEventListener('click', function(e) { e.stopPropagation(); setExpanded(!expanded); });
  expBtn.addEventListener('mousemove', function(e) { e.stopPropagation(); if (titleTip) titleTip.style.opacity = '0'; });
  backdrop.addEventListener('mousedown', function(e) { if (e.target === backdrop) setExpanded(false); });
  document.addEventListener('keydown', function(e) { if (expanded && (e.key === 'Escape' || e.keyCode === 27)) setExpanded(false); });
}

var rafId = 0;
function schedule() { cancelAnimationFrame(rafId); rafId = requestAnimationFrame(render); }
if (window.ResizeObserver) new ResizeObserver(schedule).observe(body); else window.addEventListener('resize', schedule);
schedule();
setTimeout(schedule, 300);
})();
<\/script>
</body>
</html>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 16. KPI SUMMARY
// ══════════════════════════════════════════════════════════════
{
  id: 'kpi-summary',
  name: 'KPI Summary',
  hasPreview: true,
  description: 'Headline value with an optional caption and up to three change chips (e.g. 4W / YoY), no chart. Value, title and caption can come from MSTR fields or from a grid on the page (page selectors work).',
  effectDescription: 'One big headline value with a colored dot and title, plus up to three change chips (▲/▼ colored by sign). Change labels can be plain text or an MSTR field such as {[Change Title]}, so they follow the time aggregation filter. A change whose MSTR field is left empty is hidden. The value shrinks automatically when the container is too narrow. A caption line under the value (e.g. "24 of 33 with option") takes {[MSTR fields]} and [[Grid column]] values; [[Column @ Row]] reads another row of the grid (e.g. [[Customers @ Total]]). Grid values are re-read when page selectors change.',
  groups: [
    { name: 'Basic', open: true, fields: [
      { key: 'title',          label: 'Title — text or [[Grid column]]', type: 'text',  default: 'Linear TV' },
      { key: 'dotShow',        label: 'Show colored dot before title', type: 'boolean', default: true },
      { key: 'dotColor',       label: 'Dot color',                    type: 'color',   default: '#24DBC9' },
      { key: 'valueFormat',    label: 'Value format',                 type: 'select',  default: 'full', options: [{v:'full',l:'Full (2,748,275)'},{v:'compact',l:'Compact (2.75M)'},{v:'asis',l:'As provided by MSTR (always text)'}] },
      { key: 'valueDecimals',  label: 'Value decimal places',         type: 'number',  default: 0, min: 0, max: 4 },
      { key: 'helpId',         label: 'Help Overlay ID (leave empty to skip)', type: 'text', default: '' },
    ]},
    { name: 'Caption', open: true, fields: [
      { key: 'caption',         label: 'Caption under the value (HTML) — {[MSTR field]}, [[Grid column]] or [[Column @ Row]]; empty = none', type: 'text', default: '' },
      { key: 'captionFontSize', label: 'Caption font size (px)',       type: 'number',  default: 13, min: 8, max: 30 },
      { key: 'captionColor',    label: 'Caption color',                type: 'color',   default: '#A0A0A0' },
    ]},
    { name: 'Grid values', open: false, fields: [
      { key: 'gridName',       label: 'Grid: title (aria-label) — source of [[Column]] values; empty = no grid', type: 'text', default: '' },
      { key: 'valueColumn',    label: 'Headline value from grid column (empty = MSTR metric field below; "Col @ Row" works too)', type: 'text', default: '' },
      { key: 'rowValue',       label: 'Row: attribute value to pick (e.g. Day 0; empty = first/last row below)', type: 'text', default: '' },
      { key: 'rowColumn',      label: 'Row: attribute column to search (header name; empty = any attribute column)', type: 'text', default: '' },
      { key: 'gridRow',        label: 'Row when no value is given',   type: 'select',  default: 'last', options: [{v:'last',l:'Last row (one-row grid, or Total at the bottom)'},{v:'first',l:'First row (Total at the top)'}] },
      { key: 'gridHide',       label: 'Grid: hide it (stays on the page as data source)', type: 'boolean', default: false },
    ]},
    { name: 'Changes', open: true, fields: [
      { key: 'change1Label',   label: 'Change 1 label (text or MSTR field)', type: 'text', default: '{[Change Title]}' },
      { key: 'change2Label',   label: 'Change 2 label (text or MSTR field)', type: 'text', default: 'YoY' },
      { key: 'change3Label',   label: 'Change 3 label (text or MSTR field)', type: 'text', default: '' },
      { key: 'changeFormat',   label: 'Change value from MSTR is',     type: 'select',  default: 'auto', options: [{v:'auto',l:'Auto (text with % → percent, else ratio)'},{v:'percent',l:'Percent number (-0.7 = -0.7 %)'},{v:'ratio',l:'Ratio (-0.007 = -0.7 %)'}] },
      { key: 'changeDecimals', label: 'Change decimal places',        type: 'number',  default: 2, min: 0, max: 4 },
      { key: 'changePlus',     label: 'Show + for positive changes',  type: 'boolean', default: true },
      { key: 'changeStyle',    label: 'Change style',                 type: 'select',  default: 'chip', options: [{v:'chip',l:'Chips (tinted background)'},{v:'text',l:'Plain text'},{v:'bar',l:'Diverging bar (size around zero)'},{v:'slope',l:'Slope arrow (angle = size)'}] },
      { key: 'changeScale',    label: 'Bar / slope scale: change (%) = full bar or 45° arrow', type: 'number', default: 5, min: 0.1, max: 1000, step: 0.5 },
    ]},
    { name: 'Layout', open: true, fields: [
      { key: 'align',          label: 'Alignment',                    type: 'select',  default: 'left', options: [{v:'left',l:'Left'},{v:'center',l:'Center'},{v:'right',l:'Right'}] },
      { key: 'changesPosition',label: 'Changes position',             type: 'select',  default: 'below', options: [{v:'below',l:'Below the value'},{v:'right',l:'Right of the value (stacked)'}] },
      { key: 'valueFontSize',  label: 'Value font size (px, shrinks to fit)', type: 'number', default: 34, min: 14, max: 80 },
      { key: 'titleFontSize',  label: 'Title font size (px)',         type: 'number',  default: 12, min: 8, max: 24 },
      { key: 'changeFontSize', label: 'Change font size (px)',        type: 'number',  default: 12, min: 8, max: 24 },
    ]},
    { name: 'Colors', open: false, fields: [
      { key: 'titleColor',     label: 'Title color',                  type: 'color',   default: '#919FB4' },
      { key: 'valueColor',     label: 'Value color',                  type: 'color',   default: '#F4F4F4' },
      { key: 'changePosColor', label: 'Change ▲ color',               type: 'color',   default: '#3FA9D0' },
      { key: 'changeNegColor', label: 'Change ▼ color',               type: 'color',   default: '#9A8FC4' },
      { key: 'changeFlatColor',label: 'No change color',              type: 'color',   default: '#8A9BB0' },
      { key: 'bgColor',        label: 'Background',                   type: 'color',   default: '#16161E' },
      { key: 'bgTransparent',  label: 'Transparent background',       type: 'boolean', default: false },
      { key: 'borderShow',     label: 'Show border',                  type: 'boolean', default: true },
      { key: 'borderColor',    label: 'Border color',                 type: 'color',   default: '#393D52' },
    ]},
  ],
  mstrVars: [
    { key: 'valueData',   label: 'Metric — headline value (number, or text such as "6h 24m" — text is shown as-is; ignored when taken from a grid)', default: 'Linear TV Users',      fakeValue: '2748275' },
    { key: 'periodData',  label: 'Period / date next to title (optional, empty = none)', default: '',               fakeValue: '2026-10-17' },
    { key: 'change1Data', label: 'Metric — change 1 (empty = hidden)',              default: 'Linear TV 4W Change',  fakeValue: '-0.70%' },
    { key: 'change2Data', label: 'Metric — change 2 (empty = hidden)',              default: 'Linear TV YoY Change', fakeValue: '-1.93%' },
    { key: 'change3Data', label: 'Metric — change 3 (empty = hidden)',              default: '',                     fakeValue: '' },
    { key: 'labelField',  label: 'MSTR field used in a change label (preview value)', default: 'Change Title',      fakeValue: '4W Change' },
  ],
  generateCode(c, v) {
    function field(name) { return name ? '{[' + name + ']}' : ''; }
    function esc(s) { return String(s).split('&').join('&amp;').split('<').join('&lt;').split('>').join('&gt;'); }
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style id="style-INSTANCE">
/* ═══════════════════════════════════════════════════════════════
   KPI SUMMARY — MicroStrategy HTML Container
   Styles are scoped via INSTANCE placeholder (replaced at runtime).
   ═══════════════════════════════════════════════════════════════ */
.kps-card-INSTANCE { position:absolute; top:5px; left:5px; right:5px; bottom:5px; box-sizing:border-box; border-radius:8px; padding:10px 16px; display:flex; flex-direction:column; justify-content:center; gap:6px; overflow:hidden; font-family:Tahoma, Arial, sans-serif; color:#DEDEDE; }
.kps-head-INSTANCE { display:flex; align-items:center; gap:8px; min-width:0; }
.kps-dot-INSTANCE { width:9px; height:9px; border-radius:50%; flex-shrink:0; }
.kps-title-INSTANCE { letter-spacing:1.2px; text-transform:uppercase; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.kps-period-INSTANCE { color:#6B7890; white-space:nowrap; flex-shrink:0; }
.kps-main-INSTANCE { display:flex; flex-direction:column; gap:8px; min-width:0; }
.kps-main-INSTANCE.kps-side-INSTANCE { flex-direction:row; align-items:center; gap:16px; }
.kps-vbox-INSTANCE { display:flex; flex-direction:column; gap:4px; min-width:0; max-width:100%; }
.kps-value-INSTANCE { font-weight:bold; line-height:1.1; white-space:nowrap; }
.kps-caption-INSTANCE { line-height:1.3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:100%; }
.kps-chips-INSTANCE { display:flex; flex-wrap:wrap; gap:6px; min-width:0; }
.kps-side-INSTANCE .kps-chips-INSTANCE { flex-direction:column; flex-wrap:nowrap; gap:4px; }
.kps-chip-INSTANCE { display:inline-flex; align-items:baseline; gap:6px; white-space:nowrap; border-radius:5px; line-height:1.2; }
.kps-chip-INSTANCE.kps-box-INSTANCE { padding:3px 8px; border:1px solid transparent; }
.kps-lbl-INSTANCE { color:#919FB4; }
.kps-delta-INSTANCE { font-weight:600; }
.kps-bars-INSTANCE { flex-direction:column; flex-wrap:nowrap; gap:8px; width:100%; max-width:260px; }
.kps-side-INSTANCE .kps-bars-INSTANCE { width:170px; flex-shrink:0; }
.kps-brow-INSTANCE { display:flex; justify-content:space-between; align-items:baseline; gap:10px; white-space:nowrap; }
.kps-track-INSTANCE { position:relative; height:4px; margin-top:4px; border-radius:2px; background:rgba(145,159,180,0.15); }
.kps-zero-INSTANCE { position:absolute; left:50%; top:-3px; width:1px; height:10px; background:#5A6378; }
.kps-fill-INSTANCE { position:absolute; top:0; height:100%; transition:width 0.4s ease; }
.kps-slopes-INSTANCE { gap:8px 22px; }
.kps-slope-INSTANCE { display:inline-flex; align-items:center; gap:8px; white-space:nowrap; text-align:left; }
.kps-slope-INSTANCE svg { flex-shrink:0; transition:transform 0.4s ease; }
.kps-sval-INSTANCE { font-weight:600; line-height:1.15; }
.kps-slbl-INSTANCE { color:#919FB4; font-size:0.85em; }
</style>
</head>
<body>
<!-- [INPUT][DATA] Metric — headline value, e.g. "2748275" -->
<span id="mstr-data-v-INSTANCE" style="display:none">${field(v.valueData)}</span>
<!-- [INPUT][DATA] Attribute — period / date shown next to the title (optional), e.g. "2026-10-17" -->
<span id="mstr-data-p-INSTANCE" style="display:none">${field(v.periodData)}</span>
<!-- [INPUT][DATA] Metrics — changes, e.g. "-0.70%" or "-0.007" (empty = hidden) -->
<span id="mstr-data-c1-INSTANCE" style="display:none">${field(v.change1Data)}</span>
<span id="mstr-data-c2-INSTANCE" style="display:none">${field(v.change2Data)}</span>
<span id="mstr-data-c3-INSTANCE" style="display:none">${field(v.change3Data)}</span>
<!-- [INPUT] Change labels — plain text or MSTR fields, e.g. "{[Change Title]}" -->
<span id="mstr-data-l1-INSTANCE" style="display:none">${esc(c.change1Label)}</span>
<span id="mstr-data-l2-INSTANCE" style="display:none">${esc(c.change2Label)}</span>
<span id="mstr-data-l3-INSTANCE" style="display:none">${esc(c.change3Label)}</span>
<!-- [INPUT] Caption under the value (HTML) — {[MSTR field]}, [[Grid column]] or [[Column @ Row]] -->
<div id="mstr-data-cap-INSTANCE" style="display:none">${c.caption}</div>
<div id="kps-root-INSTANCE"></div>
<script>
(function() {
/* ═══════════════════════════════════════════════════════════════
   CONFIGURATION — edit values below
   ═══════════════════════════════════════════════════════════════ */
var CONFIG = {
  title:           ${JSON.stringify(c.title)},
  dotShow:         ${c.dotShow},
  dotColor:        ${JSON.stringify(c.dotColor)},
  valueFormat:     ${JSON.stringify(c.valueFormat)},     // 'full' | 'compact' | 'asis'
  valueDecimals:   ${c.valueDecimals},
  captionFontSize: ${c.captionFontSize},
  captionColor:    ${JSON.stringify(c.captionColor)},
  grid: {                               // source of [[Column]] values (title, value, caption)
    name:        ${JSON.stringify(c.gridName)},      // '' = no grid
    valueColumn: ${JSON.stringify(c.valueColumn)},   // '' = headline value from the MSTR metric field
    rowValue:    ${JSON.stringify(c.rowValue)},      // row whose attribute equals this (dash/case-insensitive)
    rowColumn:   ${JSON.stringify(c.rowColumn)},     // '' = any attribute column
    row:         ${JSON.stringify(c.gridRow)},       // 'last' | 'first' — when rowValue is empty
    hide:        ${c.gridHide},
  },
  changeFormat:    ${JSON.stringify(c.changeFormat)},    // 'auto' | 'percent' | 'ratio'
  changeDecimals:  ${c.changeDecimals},
  changePlus:      ${c.changePlus},     // true = '+2.40%', false = '2.40%'
  changeStyle:     ${JSON.stringify(c.changeStyle)},     // 'chip' | 'text' | 'bar' | 'slope'
  changeScale:     ${c.changeScale},     // bar / slope: this change (%) = full half-bar or 45° arrow
  align:           ${JSON.stringify(c.align)},           // 'left' | 'center' | 'right'
  changesPosition: ${JSON.stringify(c.changesPosition)}, // 'below' | 'right'
  valueFontSize:   ${c.valueFontSize},
  titleFontSize:   ${c.titleFontSize},
  changeFontSize:  ${c.changeFontSize},
  titleColor:      ${JSON.stringify(c.titleColor)},
  valueColor:      ${JSON.stringify(c.valueColor)},
  changePosColor:  ${JSON.stringify(c.changePosColor)},
  changeNegColor:  ${JSON.stringify(c.changeNegColor)},
  changeFlatColor: ${JSON.stringify(c.changeFlatColor)},
  bgColor:         ${c.bgTransparent ? "'transparent'" : JSON.stringify(c.bgColor)},
  borderShow:      ${c.borderShow},
  borderColor:     ${JSON.stringify(c.borderColor)},
};
/* ═══════════════════════════════════════════════════════════════ */
var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
var styleEl = document.getElementById('style-INSTANCE');
if (styleEl) { styleEl.id = 'style-' + uid; styleEl.textContent = styleEl.textContent.split('INSTANCE').join(uid); }
function grab(key) { var el = document.getElementById('mstr-data-' + key + '-INSTANCE'); if (!el) return ''; el.id = 'mstr-data-' + key + '-' + uid; return (el.textContent || '').trim(); }
var rootEl = document.getElementById('kps-root-INSTANCE');
if (rootEl) rootEl.id = 'kps-root-' + uid;

/* ── Data ─────────────────────────────────────────────────────── */
${NUM_JS}
function parseNum(s) {
  s = s.split(' ').join('').split(String.fromCharCode(160)).join('').split('%').join('');
  s = numNorm(s);
  return /^[-+]?([0-9]+([.][0-9]*)?|[.][0-9]+)$/.test(s) ? parseFloat(s) : NaN;  // strict: text such as '6h 24m' is NOT a number → shown as-is
}
function fmtFull(x) { return x.toLocaleString('en-US', { minimumFractionDigits: CONFIG.valueDecimals, maximumFractionDigits: CONFIG.valueDecimals }); }
function fmtCompact(x) {
  var a = Math.abs(x), d = Math.max(CONFIG.valueDecimals, 2);
  if (a >= 1e9) return (x / 1e9).toFixed(d) + 'B';
  if (a >= 1e6) return (x / 1e6).toFixed(d) + 'M';
  if (a >= 1e3) return (x / 1e3).toFixed(Math.min(d, 1)) + 'K';
  return fmtFull(x);
}
function valueTextOf(rawValue) {
  var numValue = parseNum(rawValue);
  return CONFIG.valueFormat === 'asis' || isNaN(numValue) || rawValue.indexOf('%') >= 0 ? (rawValue || '\\u2014')
    : CONFIG.valueFormat === 'compact' ? fmtCompact(numValue) : fmtFull(numValue);
}
var mstrValue = grab('v');
var capEl = document.getElementById('mstr-data-cap-INSTANCE'), rawCaption = '';
if (capEl) { capEl.id = 'mstr-data-cap-' + uid; rawCaption = capEl.innerHTML.replace(/\\s*[\\r\\n]\\s*/g, ' ').trim(); }

/* ── Grid values: [[Column]] / [[Column @ Row]] ──────────────── */
${GRID_JS}
function norm(s) { return String(s || '').toLowerCase().replace(/[\\u2010-\\u2015\\u2212]/g, '-').replace(/\\s+/g, ' ').replace(/ ?- ?/g, '-').trim(); }
function escHtml(s) { return String(s).split('&').join('&amp;').split('<').join('&lt;').split('>').join('&gt;').split('"').join('&quot;'); }
var TOKEN = /\\[\\[([^\\]]+)\\]\\]/g;
function hasToken(s) { return String(s).indexOf('[[') >= 0; }
var useGrid = !!CONFIG.grid.name && (!!CONFIG.grid.valueColumn || hasToken(CONFIG.title) || hasToken(rawCaption));
var grid = null;
function readGrid() { grid = useGrid && window.mstrmojo ? mstrGridRead(CONFIG.grid.name, false, CONFIG.grid.hide) : null; }
function findRow(want) {
  var rows = grid.rows, ac = grid.attrCols || [], ci = -1, k;
  if (!want) return rows.length ? rows[CONFIG.grid.row === 'first' ? 0 : rows.length - 1] : null;
  if (CONFIG.grid.rowColumn) for (k = 0; k < ac.length; k++) if (norm(ac[k]) === norm(CONFIG.grid.rowColumn)) ci = k;
  for (k = 0; k < rows.length; k++) {
    var at = rows[k].attrs || [rows[k].label];
    if (ci >= 0 ? norm(at[ci]) === norm(want) : at.some(function(a) { return norm(a) === norm(want); })) return rows[k];
  }
  return null;
}
/* one token → { text } | { miss: reason } | { preview: column name } (configurator preview, outside MSTR) */
function gridValue(tok) {
  var parts = tok.split('@'), col = parts[0].trim(), want = parts.length > 1 ? parts.slice(1).join('@').trim() : CONFIG.grid.rowValue;
  if (!window.mstrmojo) return { preview: col };  // configurator preview: show the column name
  if (!CONFIG.grid.name) return { miss: 'No grid set (Grid values: title)' };
  if (!grid) return { miss: 'Grid "' + CONFIG.grid.name + '" not found on this page' };
  var row = findRow(want);
  if (!row) return { miss: 'No row "' + (want || '') + '" in grid "' + CONFIG.grid.name + '"' };
  var k = mstrGridCol(grid.cols, col);
  if (k >= 0) return { text: row.vals[k] };
  var ac = grid.attrCols || [];
  for (k = 0; k < ac.length; k++) if (norm(ac[k]) === norm(col)) return { text: (row.attrs || [])[k] || '' };
  return { miss: 'Column "' + col + '" not in grid "' + CONFIG.grid.name + '"' };
}
function fillHtml(s) {
  return s.replace(TOKEN, function(m, tok) {
    var r = gridValue(tok);
    if (r.preview != null) return '<span style="border-bottom:1px dotted currentColor" title="Grid value (preview)">' + escHtml(r.preview) + '</span>';
    if (r.miss) return '<span title="' + escHtml(r.miss) + '">\\u2014</span>';
    return escHtml(r.text);
  });
}
function fillText(s) {
  return String(s).replace(TOKEN, function(m, tok) { var r = gridValue(tok); return r.preview != null ? r.preview : r.miss ? '\\u2014' : r.text; });
}
readGrid();
var period = grab('p');
var changes = [];
['1', '2', '3'].forEach(function(k) {
  var raw = grab('c' + k), label = grab('l' + k);
  if (!raw) return;
  var num = parseNum(raw);
  if (isNaN(num)) { changes.push({ label: label, text: raw, sign: 0, pct: 0 }); return; }
  var isPct = CONFIG.changeFormat === 'percent' || (CONFIG.changeFormat === 'auto' && raw.indexOf('%') >= 0);
  var pct = isPct ? num : num * 100;
  var rounded = +pct.toFixed(CONFIG.changeDecimals);
  var sign = rounded > 0 ? 1 : rounded < 0 ? -1 : 0;
  changes.push({ label: label, text: (sign > 0 && CONFIG.changePlus ? '+' : '') + pct.toFixed(CONFIG.changeDecimals) + '%', sign: sign, pct: pct });
});

/* ── DOM ──────────────────────────────────────────────────────── */
function rgba(hex, a) { var h = hex.replace('#', ''); if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2]; return 'rgba(' + parseInt(h.slice(0,2),16) + ',' + parseInt(h.slice(2,4),16) + ',' + parseInt(h.slice(4,6),16) + ',' + a + ')'; }
function div(cls, parent, tag) { var e = document.createElement(tag || 'div'); e.className = cls + '-' + uid; if (parent) parent.appendChild(e); return e; }
var JUSTIFY = { left: 'flex-start', center: 'center', right: 'flex-end' }[CONFIG.align] || 'flex-start';

var card = div('kps-card');
card.style.background = CONFIG.bgColor;
card.style.border = CONFIG.borderShow ? '1px solid ' + CONFIG.borderColor : 'none';
card.style.alignItems = JUSTIFY;
card.style.textAlign = CONFIG.align;
${c.helpId ? `card.setAttribute('data-help-id', ${JSON.stringify(c.helpId)});` : ''}

var head = div('kps-head', card);
head.style.justifyContent = JUSTIFY;
if (CONFIG.dotShow) { var dot = div('kps-dot', head); dot.style.background = CONFIG.dotColor; dot.style.boxShadow = '0 0 6px 1px ' + rgba(CONFIG.dotColor, 0.55); }
var title = div('kps-title', head, 'span');
title.style.fontSize = CONFIG.titleFontSize + 'px'; title.style.color = CONFIG.titleColor;
if (period) { var per = div('kps-period', head, 'span'); per.textContent = period; per.style.fontSize = Math.max(8, CONFIG.titleFontSize - 2) + 'px'; }

var main = div('kps-main', card);
if (CONFIG.changesPosition === 'right') { main.className += ' kps-side-' + uid; main.style.justifyContent = JUSTIFY; }
else main.style.alignItems = JUSTIFY;
var vbox = div('kps-vbox', main); vbox.style.alignItems = JUSTIFY;
var valueEl = div('kps-value', vbox, 'span');
valueEl.style.color = CONFIG.valueColor;
var captionEl = null;
if (rawCaption) {
  captionEl = div('kps-caption', vbox);
  captionEl.style.fontSize = CONFIG.captionFontSize + 'px'; captionEl.style.color = CONFIG.captionColor;
}
var lastCaption = null;
function renderValues() {
  if (CONFIG.grid.valueColumn) {
    var r = gridValue(CONFIG.grid.valueColumn);
    valueEl.textContent = r.preview != null ? r.preview : r.miss ? '\\u2014' : valueTextOf(r.text);
    valueEl.title = r.miss || '';
  } else valueEl.textContent = valueTextOf(mstrValue);
  title.textContent = fillText(CONFIG.title);
  if (captionEl) { var h = fillHtml(rawCaption); if (h !== lastCaption) { lastCaption = h; captionEl.innerHTML = h; } }
}
renderValues();

if (changes.length) {
  var chips = div('kps-chips', main);
  chips.style.justifyContent = JUSTIFY;
  if (CONFIG.changesPosition === 'right' && CONFIG.changeStyle !== 'bar') chips.style.alignItems = JUSTIFY;
  var scale = Math.abs(CONFIG.changeScale) || 10;
  function share(ch) { return Math.max(-1, Math.min(1, ch.pct / scale)); }  // -1 … 1, clipped at the scale
  if (CONFIG.changeStyle === 'bar') { chips.className += ' kps-bars-' + uid; if (CONFIG.changesPosition !== 'right') main.style.alignSelf = 'stretch'; }
  if (CONFIG.changeStyle === 'slope') chips.className += ' kps-slopes-' + uid;
  changes.forEach(function(ch) {
    var color = ch.sign > 0 ? CONFIG.changePosColor : ch.sign < 0 ? CONFIG.changeNegColor : CONFIG.changeFlatColor;
    if (CONFIG.changeStyle === 'bar') {
      var item = div('kps-bitem', chips); item.style.fontSize = CONFIG.changeFontSize + 'px';
      var row = div('kps-brow', item);
      var bl = div('kps-lbl', row, 'span'); bl.textContent = ch.label || '';
      var bv = div('kps-delta', row, 'span'); bv.style.color = color; bv.textContent = ch.text;
      var track = div('kps-track', item); div('kps-zero', track);
      var fill = div('kps-fill', track); fill.style.background = color;
      var w = Math.abs(share(ch)) * 50;
      if (ch.pct < 0) { fill.style.right = '50%'; fill.style.borderRadius = '2px 0 0 2px'; } else { fill.style.left = '50%'; fill.style.borderRadius = '0 2px 2px 0'; }
      fill.style.width = (ch.sign === 0 ? 0 : Math.max(w, 1.5)) + '%';  // tiny changes stay visible as a sliver
      return;
    }
    if (CONFIG.changeStyle === 'slope') {
      var sl = div('kps-slope', chips); sl.style.fontSize = CONFIG.changeFontSize + 'px';
      var sh = share(ch), deg = -(sh < 0 ? -1 : 1) * Math.sqrt(Math.abs(sh)) * 45;  // sqrt: small changes still tilt visibly; up = counter-clockwise
      sl.innerHTML = '<svg width="' + (CONFIG.changeFontSize + 10) + '" height="' + (CONFIG.changeFontSize + 10) + '" viewBox="0 0 22 22" style="transform:rotate(' + deg.toFixed(1) + 'deg)"><path d="M3 11h14M12 6l5 5-5 5" fill="none" stroke="' + color + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      var txt = div('kps-stxt', sl);
      var sv = div('kps-sval', txt); sv.style.color = CONFIG.valueColor; sv.style.fontSize = '1.25em'; sv.textContent = ch.text;
      if (ch.label) { var sb = div('kps-slbl', txt); sb.textContent = ch.label; }
      return;
    }
    var chip = div('kps-chip', chips); chip.style.fontSize = CONFIG.changeFontSize + 'px';
    if (CONFIG.changeStyle === 'chip') { chip.className += ' kps-box-' + uid; chip.style.background = rgba(color, 0.12); chip.style.borderColor = rgba(color, 0.35); }
    if (ch.label) { var l = div('kps-lbl', chip, 'span'); l.textContent = ch.label; }
    var d = div('kps-delta', chip, 'span'); d.style.color = color;
    d.textContent = (ch.sign > 0 ? '\\u25B2 ' : ch.sign < 0 ? '\\u25BC ' : '') + ch.text;
  });
}
rootEl.appendChild(card);

/* ── Fit value to width ───────────────────────────────────────── */
function fit() {
  var size = CONFIG.valueFontSize;
  valueEl.style.fontSize = size + 'px';
  var avail = card.clientWidth - 32;
  if (CONFIG.changesPosition === 'right' && chips) avail -= chips.offsetWidth + 16;
  while (size > 14 && valueEl.scrollWidth > avail) { size -= 1; valueEl.style.fontSize = size + 'px'; }
}
if (window.ResizeObserver) new ResizeObserver(function() { requestAnimationFrame(fit); }).observe(card);
else window.addEventListener('resize', fit);
fit();
if (useGrid && window.mstrmojo) mstrGridWatch(function() { readGrid(); renderValues(); fit(); }, 'kps-card-' + uid);
})();
<\/script>
</body>
</html>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 17. KPI BREAKDOWN
// ══════════════════════════════════════════════════════════════
{
  id: 'kpi-breakdown',
  name: 'KPI Breakdown',
  hasPreview: true,
  description: 'Headline total with up to eight sub-rows (label, value, share of the total as a bar). Percentages are calculated automatically. Data from MSTR metric fields or from a grid on the page (page selectors work).',
  effectDescription: 'One big headline value (the total) with a colored dot and title, then a divider and up to eight rows. Each row shows a label, its value and its share of the total (value ÷ total) as a percentage and a horizontal bar. Percentages can also be calculated from the sum of the rows instead. Row labels can be plain text or MSTR fields. With a grid that has one row per period, the change of the total against an earlier row can be shown under it. A row whose MSTR metric is left empty is hidden.',
  groups: [
    { name: 'Basic', open: true, fields: [
      { key: 'title',          label: 'Title',                        type: 'text',    default: 'Customer Count' },
      { key: 'dotShow',        label: 'Show colored dot before title', type: 'boolean', default: true },
      { key: 'dotColor',       label: 'Dot color',                    type: 'color',   default: '#24DBC9' },
      { key: 'valueFormat',    label: 'Value format',                 type: 'select',  default: 'full', options: [{v:'full',l:'Full (2,748,275)'},{v:'compact',l:'Compact (2.75M)'}] },
      { key: 'valueDecimals',  label: 'Value decimal places',         type: 'number',  default: 0, min: 0, max: 4 },
      { key: 'helpId',         label: 'Help Overlay ID (leave empty to skip)', type: 'text', default: '' },
    ]},
    { name: 'Data source', open: true, fields: [
      { key: 'dataSource',     label: 'Read data from',               type: 'select',  default: 'fields', options: [{v:'fields',l:'MSTR metric fields (spans below)'},{v:'grid',l:'Grid visualization on the page'}] },
      { key: 'gridName',       label: 'Grid: title (aria-label)',     type: 'text',    default: 'DS Customers KPI' },
      { key: 'gridRow',        label: 'Grid: which row',              type: 'select',  default: 'last', options: [{v:'last',l:'Last row (newest period / Total at the bottom)'},{v:'first',l:'First row (newest period / Total at the top)'}] },
      { key: 'totalColumn',    label: 'Grid: headline total column (header name)', type: 'text', default: 'Customers' },
      { key: 'gridRowAttr',    label: 'Grid: attribute whose values are the rows, e.g. Switch Type (empty = rows are grid columns)', type: 'text', default: '' },
      { key: 'gridTotalLabel', label: 'Grid: label of Total rows to skip (used with the attribute above)', type: 'text', default: 'Total' },
      { key: 'gridHide',       label: 'Grid: hide it (stays on the page as data source)', type: 'boolean', default: false },
    ]},
    { name: 'Change', open: true, fields: [
      { key: 'changeMode',     label: 'Show change under the total as (needs a grid with one row per period)', type: 'select', default: 'none', options: [{v:'none',l:'Do not show'},{v:'abs',l:'Difference (+46)'},{v:'percent',l:'Percent (+3.1%)'},{v:'both',l:'Difference and percent: +46 (+3.1%)'}] },
      { key: 'changeLag',      label: 'Compare with how many rows back', type: 'number', default: 1, min: 1, max: 400 },
      { key: 'changeText',     label: 'Text after the change; [[Period]] = label of the compared row, empty = none', type: 'text', default: 'vs [[Period]]' },
      { key: 'changeArrow',    label: 'Show arrow ▲ / ▼',             type: 'boolean', default: true },
      { key: 'changeDecimals', label: 'Change percent decimal places', type: 'number', default: 1, min: 0, max: 3 },
      { key: 'changeFontSize', label: 'Change font size (px)',        type: 'number',  default: 13, min: 8, max: 24 },
      { key: 'changeUpColor',  label: 'Increase color',               type: 'color',   default: '#24DBC9' },
      { key: 'changeDownColor', label: 'Decrease color',              type: 'color',   default: '#E0157A' },
      { key: 'changeFlatColor', label: 'No change color',             type: 'color',   default: '#ABABAB' },
      { key: 'changeTextColor', label: 'Text after the change: color', type: 'color',  default: '#ABABAB' },
    ]},
    { name: 'Rows', open: true, fields: [
      { key: 'row1Label',      label: 'Row 1 label (text or MSTR field; grid: empty = column name)', type: 'text',  default: 'With option' },
      { key: 'row1Column',     label: 'Row 1 grid column (header name) or attribute value; empty = hidden', type: 'text', default: 'Customers Option' },
      { key: 'row1Color',      label: 'Row 1 bar color',              type: 'color',   default: '#24DBC9' },
      { key: 'row1Muted',      label: 'Row 1 muted (gray label)',     type: 'boolean', default: false },
      { key: 'row2Label',      label: 'Row 2 label (text or MSTR field; grid: empty = column name)', type: 'text',  default: 'Option at Day 0' },
      { key: 'row2Column',     label: 'Row 2 grid column (header name) or attribute value; empty = hidden', type: 'text', default: 'Customers Option Day 0' },
      { key: 'row2Color',      label: 'Row 2 bar color',              type: 'color',   default: '#1E9C90' },
      { key: 'row2Muted',      label: 'Row 2 muted (gray label)',     type: 'boolean', default: false },
      { key: 'row3Label',      label: 'Row 3 label (text or MSTR field; grid: empty = column name)', type: 'text',  default: 'No option' },
      { key: 'row3Column',     label: 'Row 3 grid column (header name) or attribute value; empty = hidden', type: 'text', default: 'Customers Option None' },
      { key: 'row3Color',      label: 'Row 3 bar color',              type: 'color',   default: '#5A5F6B' },
      { key: 'row3Muted',      label: 'Row 3 muted (gray label)',     type: 'boolean', default: true },
      { key: 'row4Label',      label: 'Row 4 label (text or MSTR field; grid: empty = column name)', type: 'text',  default: '' },
      { key: 'row4Column',     label: 'Row 4 grid column (header name) or attribute value; empty = hidden', type: 'text', default: '' },
      { key: 'row4Color',      label: 'Row 4 bar color',              type: 'color',   default: '#3FA9D0' },
      { key: 'row4Muted',      label: 'Row 4 muted (gray label)',     type: 'boolean', default: false },
      { key: 'row5Label',      label: 'Row 5 label (text or MSTR field; grid: empty = column name)', type: 'text',  default: '' },
      { key: 'row5Column',     label: 'Row 5 grid column (header name) or attribute value; empty = hidden', type: 'text', default: '' },
      { key: 'row5Color',      label: 'Row 5 bar color',              type: 'color',   default: '#9A8FC4' },
      { key: 'row5Muted',      label: 'Row 5 muted (gray label)',     type: 'boolean', default: false },
      { key: 'row6Label',      label: 'Row 6 label (text or MSTR field; grid: empty = column name)', type: 'text',  default: '' },
      { key: 'row6Column',     label: 'Row 6 grid column (header name) or attribute value; empty = hidden', type: 'text', default: '' },
      { key: 'row6Color',      label: 'Row 6 bar color',              type: 'color',   default: '#C98500' },
      { key: 'row6Muted',      label: 'Row 6 muted (gray label)',     type: 'boolean', default: false },
      { key: 'row7Label',      label: 'Row 7 label (text or MSTR field; grid: empty = column name)', type: 'text',  default: '' },
      { key: 'row7Column',     label: 'Row 7 grid column (header name) or attribute value; empty = hidden', type: 'text', default: '' },
      { key: 'row7Color',      label: 'Row 7 bar color',              type: 'color',   default: '#14A89A' },
      { key: 'row7Muted',      label: 'Row 7 muted (gray label)',     type: 'boolean', default: false },
      { key: 'row8Label',      label: 'Row 8 label (text or MSTR field; grid: empty = column name)', type: 'text',  default: '' },
      { key: 'row8Column',     label: 'Row 8 grid column (header name) or attribute value; empty = hidden', type: 'text', default: '' },
      { key: 'row8Color',      label: 'Row 8 bar color',              type: 'color',   default: '#8B7BE0' },
      { key: 'row8Muted',      label: 'Row 8 muted (gray label)',     type: 'boolean', default: false },
    ]},
    { name: 'Percentages', open: true, fields: [
      { key: 'pctBase',        label: 'Percentage of',                type: 'select',  default: 'total', options: [{v:'total',l:'Headline total (rows may overlap)'},{v:'sum',l:'Sum of the rows (always adds up to 100 %)'}] },
      { key: 'pctDecimals',    label: 'Percent decimal places',       type: 'number',  default: 1, min: 0, max: 3 },
      { key: 'showRowValue',   label: 'Show row value',               type: 'boolean', default: true },
      { key: 'showPct',        label: 'Show percentage',              type: 'boolean', default: true },
    ]},
    { name: 'Layout', open: true, fields: [
      { key: 'valueFontSize',  label: 'Value font size (px, shrinks to fit)', type: 'number', default: 44, min: 14, max: 90 },
      { key: 'titleFontSize',  label: 'Title font size (px)',         type: 'number',  default: 12, min: 8, max: 24 },
      { key: 'rowFontSize',    label: 'Row font size (px)',           type: 'number',  default: 13, min: 8, max: 24 },
      { key: 'barHeight',      label: 'Bar height (px)',              type: 'number',  default: 6, min: 2, max: 16 },
      { key: 'rowGap',         label: 'Space between rows (px)',      type: 'number',  default: 12, min: 0, max: 40 },
      { key: 'dividerShow',    label: 'Divider between total and rows', type: 'boolean', default: true },
    ]},
    { name: 'Colors', open: false, fields: [
      { key: 'titleColor',     label: 'Title color',                  type: 'color',   default: '#919FB4' },
      { key: 'valueColor',     label: 'Value color',                  type: 'color',   default: '#F4F4F4' },
      { key: 'labelColor',     label: 'Row label color',              type: 'color',   default: '#DEDEDE' },
      { key: 'mutedColor',     label: 'Muted row label color',        type: 'color',   default: '#8A9BB0' },
      { key: 'pctColor',       label: 'Percentage color',             type: 'color',   default: '#8A9BB0' },
      { key: 'trackColor',     label: 'Bar track color',              type: 'color',   default: '#2A2D38' },
      { key: 'dividerColor',   label: 'Divider color',                type: 'color',   default: '#393D52' },
      { key: 'bgColor',        label: 'Background',                   type: 'color',   default: '#16161E' },
      { key: 'bgTransparent',  label: 'Transparent background',       type: 'boolean', default: false },
      { key: 'borderShow',     label: 'Show border',                  type: 'boolean', default: true },
      { key: 'borderColor',    label: 'Border color',                 type: 'color',   default: '#393D52' },
    ]},
  ],
  mstrVars: [
    { key: 'totalData', label: 'Metric — headline total',                 default: 'Customer Count',               fakeValue: '56' },
    { key: 'row1Data',  label: 'Metric — row 1 (empty = hidden)',         default: 'Customer Count With Option',   fakeValue: '33' },
    { key: 'row2Data',  label: 'Metric — row 2 (empty = hidden)',         default: 'Customer Count Option Day 0',  fakeValue: '24' },
    { key: 'row3Data',  label: 'Metric — row 3 (empty = hidden)',         default: 'Customer Count No Option',     fakeValue: '23' },
    { key: 'row4Data',  label: 'Metric — row 4 (empty = hidden)',         default: '',                             fakeValue: '' },
    { key: 'row5Data',  label: 'Metric — row 5 (empty = hidden)',         default: '',                             fakeValue: '' },
    { key: 'row6Data',  label: 'Metric — row 6 (empty = hidden)',         default: '',                             fakeValue: '' },
    { key: 'row7Data',  label: 'Metric — row 7 (empty = hidden)',         default: '',                             fakeValue: '' },
    { key: 'row8Data',  label: 'Metric — row 8 (empty = hidden)',         default: '',                             fakeValue: '' },
  ],
  generateCode(c, v) {
    function field(name) { return name ? '{[' + name + ']}' : ''; }
    function esc(s) { return String(s).split('&').join('&amp;').split('<').join('&lt;').split('>').join('&gt;'); }
    var rowSpans = [1, 2, 3, 4, 5, 6, 7, 8].map(function(i) {
      return `<span id="mstr-data-r${i}-INSTANCE" style="display:none">${field(v['row' + i + 'Data'])}</span>`;
    }).join('\n');
    var labelSpans = [1, 2, 3, 4, 5, 6, 7, 8].map(function(i) {
      return `<span id="mstr-data-l${i}-INSTANCE" style="display:none">${esc(c['row' + i + 'Label'])}</span>`;
    }).join('\n');
    var rowStyles = [1, 2, 3, 4, 5, 6, 7, 8].map(function(i) {
      return `  { column: ${JSON.stringify(c['row' + i + 'Column'])}, color: ${JSON.stringify(c['row' + i + 'Color'])}, muted: ${c['row' + i + 'Muted']} }`;
    }).join(',\n');
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style id="style-INSTANCE">
/* ═══════════════════════════════════════════════════════════════
   KPI BREAKDOWN — MicroStrategy HTML Container
   Styles are scoped via INSTANCE placeholder (replaced at runtime).
   ═══════════════════════════════════════════════════════════════ */
.kpb-card-INSTANCE { position:absolute; top:5px; left:5px; right:5px; bottom:5px; box-sizing:border-box; border-radius:8px; padding:14px 20px; display:flex; flex-direction:column; justify-content:center; justify-content:safe center; overflow:hidden; font-family:Tahoma, Arial, sans-serif; color:#DEDEDE; }
.kpb-head-INSTANCE { display:flex; align-items:center; gap:8px; min-width:0; }
.kpb-dot-INSTANCE { width:9px; height:9px; border-radius:50%; flex-shrink:0; }
.kpb-title-INSTANCE { letter-spacing:1.5px; text-transform:uppercase; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.kpb-value-INSTANCE { font-weight:bold; line-height:1.1; white-space:nowrap; margin-top:6px; }
.kpb-change-INSTANCE { margin-top:6px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; flex-shrink:0; }
.kpb-div-INSTANCE { height:1px; margin:14px 0 12px; flex-shrink:0; }
.kpb-rows-INSTANCE { display:flex; flex-direction:column; min-width:0; }
.kpb-row-INSTANCE { min-width:0; }
.kpb-rhead-INSTANCE { display:flex; justify-content:space-between; align-items:baseline; gap:10px; white-space:nowrap; }
.kpb-lbl-INSTANCE { overflow:hidden; text-overflow:ellipsis; }
.kpb-num-INSTANCE { flex-shrink:0; }
.kpb-rv-INSTANCE { font-weight:bold; }
.kpb-track-INSTANCE { position:relative; margin-top:5px; border-radius:1px; overflow:hidden; }
.kpb-fill-INSTANCE { position:absolute; left:0; top:0; height:100%; transition:width 0.4s ease; }
</style>
</head>
<body>
<!-- Data source "grid": values come from the grid named in CONFIG.gridName (columns picked by header name, see CONFIG.rows);
     the metric spans below are then used only outside MSTR (configurator preview). Row labels still apply. -->
<!-- [INPUT][DATA] Metric — headline total, e.g. "56" -->
<span id="mstr-data-t-INSTANCE" style="display:none">${field(v.totalData)}</span>
<!-- [INPUT][DATA] Metrics — row values, e.g. "33" (empty = row hidden) -->
${rowSpans}
<!-- [INPUT] Row labels — plain text or MSTR fields, e.g. "{[Option Name]}" -->
${labelSpans}
<div id="kpb-root-INSTANCE"></div>
<script>
(function() {
/* ═══════════════════════════════════════════════════════════════
   CONFIGURATION — edit values below
   ═══════════════════════════════════════════════════════════════ */
var CONFIG = {
  dataSource:     ${JSON.stringify(c.dataSource)},  // 'fields' = metric spans | 'grid' = read a grid visualization on the page
  gridName:       ${JSON.stringify(c.gridName)},    // grid title (aria-label)
  gridRow:        ${JSON.stringify(c.gridRow)},     // 'last' | 'first' — which grid row holds the values
  totalColumn:    ${JSON.stringify(c.totalColumn)}, // grid column (header name) for the headline total
  gridRowAttr:    ${JSON.stringify(c.gridRowAttr)},  // attribute column whose values are the rows (e.g. "Switch Type"); empty = the rows are grid columns
  gridTotalLabel: ${JSON.stringify(c.gridTotalLabel)},
  gridHide:       ${c.gridHide},                   // hide the grid visually (it stays rendered as data source)
  title:          ${JSON.stringify(c.title)},
  dotShow:        ${c.dotShow},
  dotColor:       ${JSON.stringify(c.dotColor)},
  valueFormat:    ${JSON.stringify(c.valueFormat)},   // 'full' | 'compact'
  valueDecimals:  ${c.valueDecimals},
  pctBase:        ${JSON.stringify(c.pctBase)},   // 'total' = row ÷ headline total, 'sum' = row ÷ sum of rows
  pctDecimals:    ${c.pctDecimals},
  showRowValue:   ${c.showRowValue},
  showPct:        ${c.showPct},
  changeMode:     ${JSON.stringify(c.changeMode)},   // 'none' | 'abs' | 'percent' | 'both' — change of the total between two grid rows
  changeLag:      ${c.changeLag},                   // compare with how many rows back
  changeText:     ${JSON.stringify(c.changeText)},  // [[Period]] = label of the compared row
  changeArrow:    ${c.changeArrow},
  changeDecimals: ${c.changeDecimals},
  changeFontSize: ${c.changeFontSize},
  changeUpColor:  ${JSON.stringify(c.changeUpColor)},
  changeDownColor: ${JSON.stringify(c.changeDownColor)},
  changeFlatColor: ${JSON.stringify(c.changeFlatColor)},
  changeTextColor: ${JSON.stringify(c.changeTextColor)},
  valueFontSize:  ${c.valueFontSize},
  titleFontSize:  ${c.titleFontSize},
  rowFontSize:    ${c.rowFontSize},
  barHeight:      ${c.barHeight},
  rowGap:         ${c.rowGap},
  dividerShow:    ${c.dividerShow},
  titleColor:     ${JSON.stringify(c.titleColor)},
  valueColor:     ${JSON.stringify(c.valueColor)},
  labelColor:     ${JSON.stringify(c.labelColor)},
  mutedColor:     ${JSON.stringify(c.mutedColor)},
  pctColor:       ${JSON.stringify(c.pctColor)},
  trackColor:     ${JSON.stringify(c.trackColor)},
  dividerColor:   ${JSON.stringify(c.dividerColor)},
  bgColor:        ${c.bgTransparent ? "'transparent'" : JSON.stringify(c.bgColor)},
  borderShow:     ${c.borderShow},
  borderColor:    ${JSON.stringify(c.borderColor)},
  rows: [   // grid column (header name) or gridRowAttr value (grid mode) + bar color + muted (gray label) per row
${rowStyles}
  ],
};
/* ═══════════════════════════════════════════════════════════════ */
var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
var styleEl = document.getElementById('style-INSTANCE');
if (styleEl) { styleEl.id = 'style-' + uid; styleEl.textContent = styleEl.textContent.split('INSTANCE').join(uid); }
function grab(key) { var el = document.getElementById('mstr-data-' + key + '-INSTANCE'); if (!el) return ''; el.id = 'mstr-data-' + key + '-' + uid; return (el.textContent || '').trim(); }
var rootEl = document.getElementById('kpb-root-INSTANCE');
if (rootEl) rootEl.id = 'kpb-root-' + uid;

/* ── Data ─────────────────────────────────────────────────────── */
${NUM_JS}
function parseNum(s) {
  s = s.split(' ').join('').split(String.fromCharCode(160)).join('').split('%').join('');
  s = numNorm(s);
  return /^[-+]?([0-9]+([.][0-9]*)?|[.][0-9]+)$/.test(s) ? parseFloat(s) : NaN;
}
function fmtFull(x) { return x.toLocaleString('en-US', { minimumFractionDigits: CONFIG.valueDecimals, maximumFractionDigits: CONFIG.valueDecimals }); }
function fmtCompact(x) {
  var a = Math.abs(x), d = Math.max(CONFIG.valueDecimals, 2);
  if (a >= 1e9) return (x / 1e9).toFixed(d) + 'B';
  if (a >= 1e6) return (x / 1e6).toFixed(d) + 'M';
  if (a >= 1e3) return (x / 1e3).toFixed(Math.min(d, 1)) + 'K';
  return fmtFull(x);
}
function fmt(raw, num) { return isNaN(num) ? (raw || '\\u2014') : CONFIG.valueFormat === 'compact' ? fmtCompact(num) : fmtFull(num); }

/* metric spans — read once (they also serve as preview data in grid mode) */
var FIELDS = { total: grab('t'), rows: [1, 2, 3, 4, 5, 6, 7, 8].map(function(i) { return { raw: grab('r' + i), label: grab('l' + i) }; }), warn: '' };
${GRID_JS}
/* configurator preview (no grid there): made-up previous value so the change line is visible */
function previewData() {
  var t = parseNum(FIELDS.total);
  return { total: FIELDS.total, rows: FIELDS.rows, warn: '', prev: isNaN(t) ? null : { raw: String(Math.round(t * 0.97) - 1), label: '2026-W47' } };
}
/* grid with the row types in an attribute column (gridRowAttr, e.g. "Switch Type"): one group of grid rows per period
   (= the values of the other attribute columns); CONFIG.rows[i].column is an attribute value and totalColumn the metric.
   Headline = sum of all types of the period; Total rows of the grid are skipped. */
function readAttrRows(g) {
  function fail(why) { return { total: '', rows: [], warn: why }; }
  if (!g.rows.length) return fail(g.warn || 'Grid "' + CONFIG.gridName + '" has no rows');
  var ai = mstrGridCol(g.attrCols, CONFIG.gridRowAttr);
  if (ai < 0) return fail('Attribute "' + CONFIG.gridRowAttr + '" not in grid "' + CONFIG.gridName + '" (has: ' + g.attrCols.join(', ') + ')');
  var vi = CONFIG.totalColumn ? mstrGridCol(g.cols, CONFIG.totalColumn) : 0;
  if (vi < 0) return fail('Column "' + CONFIG.totalColumn + '" not in grid "' + CONFIG.gridName + '" (has: ' + g.cols.join(', ') + ')');
  var tot = String(CONFIG.gridTotalLabel).trim().toLowerCase(), groups = [], seen = {}, found = {}, names = {};
  g.rows.forEach(function(r) {
    if (tot && r.attrs.some(function(a) { return String(a || '').toLowerCase() === tot; })) return;
    var name = r.attrs.filter(function(a, i) { return i !== ai; }).join(' \\u00b7 ');
    var p = seen['k' + name];
    if (!p) { p = seen['k' + name] = { label: name, sum: 0, vals: {} }; groups.push(p); }
    var v = parseNum(r.vals[vi]), type = 'k' + String(r.attrs[ai] || '').toLowerCase();
    if (r.attrs[ai]) names[type] = r.attrs[ai];
    if (isNaN(v)) return;
    p.sum += v; p.vals[type] = (p.vals[type] || 0) + v; found[type] = true;
  });
  if (!groups.length) return fail('Grid "' + CONFIG.gridName + '" has only Total rows');
  var first = CONFIG.gridRow === 'first', at = first ? 0 : groups.length - 1, cur = groups[at], missing = [];
  var rws = CONFIG.rows.map(function(rs, i) {
    if (!rs.column) return { raw: '', label: '' };
    var type = 'k' + rs.column.trim().toLowerCase();
    if (!found[type]) missing.push(rs.column);
    var v = cur.vals[type] || 0;
    return { raw: String(v), num: v, label: FIELDS.rows[i].label || rs.column };
  });
  var old = groups[first ? at + CONFIG.changeLag : at - CONFIG.changeLag];
  /* a type with no data yet is just 0. It is a mistake only when the grid also has a type no row asks for (misspelled or renamed value) */
  var used = CONFIG.rows.map(function(rs) { return 'k' + rs.column.trim().toLowerCase(); });
  var spare = Object.keys(names).filter(function(k) { return used.indexOf(k) < 0; }).map(function(k) { return names[k]; });
  var warn = g.warn || (missing.length && spare.length ? 'No row with ' + CONFIG.gridRowAttr + ' = ' + missing.join(', ') + ' in grid "' + CONFIG.gridName + '", but it has unused: ' + spare.join(', ') + ' \\u2014 check the spelling' : '');
  return { total: String(cur.sum), totalNum: cur.sum, rows: rws, warn: warn, prev: old ? { raw: String(old.sum), num: old.sum, label: old.label } : null };
}
function readData() {
  if (CONFIG.dataSource !== 'grid') return FIELDS;
  var g = mstrGridRead(CONFIG.gridName, true, CONFIG.gridHide);
  if (!g) return window.mstrmojo ? { total: '', rows: [], warn: 'Grid "' + CONFIG.gridName + '" not found on this page \\u2014 check its title' } : previewData();
  if (CONFIG.gridRowAttr) return readAttrRows(g);
  var first = CONFIG.gridRow === 'first', at = first ? 0 : g.rows.length - 1, row = g.rows[at] || null, missing = [];
  function val(col) { var k = mstrGridCol(g.cols, col); if (k < 0) missing.push(col); return k < 0 || !row ? '' : row.vals[k]; }
  var total = CONFIG.totalColumn ? val(CONFIG.totalColumn) : '';
  var rws = CONFIG.rows.map(function(rs, i) { return rs.column ? { raw: val(rs.column), label: FIELDS.rows[i].label || rs.column } : { raw: '', label: '' }; });
  var warn = g.warn || (missing.length ? 'Not in grid "' + CONFIG.gridName + '": ' + missing.join(', ') 
    : CONFIG.changeMode === 'none' && g.rows.length > 1 ? 'Grid has ' + g.rows.length + ' rows \\u2014 using the ' + CONFIG.gridRow + ' one' : '');
  /* compared row: changeLag rows before the current one (null when the grid has too few rows → no change line) */
  var old = g.rows[first ? at + CONFIG.changeLag : at - CONFIG.changeLag], k = mstrGridCol(g.cols, CONFIG.totalColumn);
  return { total: total, rows: rws, warn: warn, prev: old && k >= 0 ? { raw: old.vals[k], label: old.label } : null };
}

function mount(data) {
var rawTotal = data.total, total = typeof data.totalNum === 'number' ? data.totalNum : parseNum(rawTotal);   // sums come as numbers: "1234.567" as text would read as thousands
var rows = [];
data.rows.forEach(function(d, i) {
  if (!d.raw) return;
  rows.push({ label: d.label, raw: d.raw, num: typeof d.num === 'number' ? d.num : parseNum(d.raw), style: CONFIG.rows[i] });
});
var base = total;
if (CONFIG.pctBase === 'sum') { base = 0; rows.forEach(function(r) { if (!isNaN(r.num)) base += r.num; }); }
rows.forEach(function(r) { r.share = !isNaN(r.num) && base > 0 ? r.num / base : NaN; });

/* ── DOM ──────────────────────────────────────────────────────── */
function rgba(hex, a) { var h = hex.replace('#', ''); if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2]; return 'rgba(' + parseInt(h.slice(0,2),16) + ',' + parseInt(h.slice(2,4),16) + ',' + parseInt(h.slice(4,6),16) + ',' + a + ')'; }
function div(cls, parent, tag) { var e = document.createElement(tag || 'div'); e.className = cls + '-' + uid; if (parent) parent.appendChild(e); return e; }

var card = div('kpb-card');
card.style.background = CONFIG.bgColor;
card.style.border = CONFIG.borderShow ? '1px solid ' + CONFIG.borderColor : 'none';
${c.helpId ? `card.setAttribute('data-help-id', ${JSON.stringify(c.helpId)});` : ''}

var head = div('kpb-head', card);
if (CONFIG.dotShow) { var dot = div('kpb-dot', head); dot.style.background = CONFIG.dotColor; dot.style.boxShadow = '0 0 6px 1px ' + rgba(CONFIG.dotColor, 0.55); }
var title = div('kpb-title', head, 'span'); title.textContent = CONFIG.title;
title.style.fontSize = CONFIG.titleFontSize + 'px'; title.style.color = CONFIG.titleColor;

var valueEl = div('kpb-value', card); valueEl.textContent = fmt(rawTotal, total);
valueEl.style.color = CONFIG.valueColor;

var prevNum = !data.prev ? NaN : typeof data.prev.num === 'number' ? data.prev.num : parseNum(data.prev.raw);
if (CONFIG.changeMode !== 'none' && !isNaN(total) && !isNaN(prevNum)) {
  var diff = total - prevNum, sign = diff > 0 ? '+' : diff < 0 ? '\\u2212' : '';
  var absT = sign + (CONFIG.valueFormat === 'compact' ? fmtCompact(Math.abs(diff)) : fmtFull(Math.abs(diff)));
  var pctT = prevNum === 0 ? (diff === 0 ? '0%' : 'N/A') : sign + Math.abs(diff / prevNum * 100).toFixed(CONFIG.changeDecimals) + '%';
  var chEl = div('kpb-change', card); chEl.style.fontSize = CONFIG.changeFontSize + 'px';
  var chVal = div('kpb-chval', chEl, 'span');
  chVal.style.color = diff > 0 ? CONFIG.changeUpColor : diff < 0 ? CONFIG.changeDownColor : CONFIG.changeFlatColor;
  chVal.textContent = (CONFIG.changeArrow && diff ? (diff > 0 ? '\\u25B2 ' : '\\u25BC ') : '') + (CONFIG.changeMode === 'abs' ? absT : CONFIG.changeMode === 'percent' ? pctT : absT + ' (' + pctT + ')');
  var chText = CONFIG.changeText.split('[[Period]]').join(data.prev.label).trim();
  if (chText) { var chT = div('kpb-chtext', chEl, 'span'); chT.textContent = ' ' + chText; chT.style.color = CONFIG.changeTextColor; }
}

if (rows.length) {
  if (CONFIG.dividerShow) { var hr = div('kpb-div', card); hr.style.background = CONFIG.dividerColor; }
  else (chEl || valueEl).style.marginBottom = '12px';
  var list = div('kpb-rows', card);
  list.style.gap = CONFIG.rowGap + 'px';
  list.style.fontSize = CONFIG.rowFontSize + 'px';
  rows.forEach(function(r) {
    var row = div('kpb-row', list);
    var rh = div('kpb-rhead', row);
    var lbl = div('kpb-lbl', rh, 'span'); lbl.textContent = r.label;
    lbl.style.color = r.style.muted ? CONFIG.mutedColor : CONFIG.labelColor;
    var num = div('kpb-num', rh, 'span');
    if (CONFIG.showRowValue) { var rv = div('kpb-rv', num, 'span'); rv.textContent = fmt(r.raw, r.num); rv.style.color = r.style.muted ? CONFIG.mutedColor : CONFIG.valueColor; }
    if (CONFIG.showPct && !isNaN(r.share)) {
      var pc = div('kpb-pct', num, 'span'); pc.style.color = CONFIG.pctColor;
      pc.textContent = (CONFIG.showRowValue ? ' \\u00B7 ' : '') + (r.share * 100).toFixed(CONFIG.pctDecimals) + '%';
    }
    var track = div('kpb-track', row);
    track.style.height = CONFIG.barHeight + 'px'; track.style.background = CONFIG.trackColor;
    var fill = div('kpb-fill', track); fill.style.background = r.style.color;
    fill.style.width = (isNaN(r.share) ? 0 : Math.max(0, Math.min(1, r.share)) * 100) + '%';
  });
}
if (data.warn) {
  var warnEl = document.createElement('div'); warnEl.textContent = '\u26A0'; warnEl.title = data.warn;
  warnEl.style.cssText = 'position:absolute;top:6px;right:8px;font-size:12px;line-height:1;color:#E5A04B;cursor:help;opacity:0.85;';
  card.appendChild(warnEl);
  if (window.console) console.warn('[KPI Breakdown] ' + data.warn);
}
rootEl.appendChild(card);

/* ── Fit value to width ───────────────────────────────────────── */
function fit() {
  var size = CONFIG.valueFontSize;
  valueEl.style.fontSize = size + 'px';
  var avail = card.clientWidth - 40;
  while (size > 14 && valueEl.scrollWidth > avail) { size -= 1; valueEl.style.fontSize = size + 'px'; }
}
var ro = null;
if (window.ResizeObserver) { ro = new ResizeObserver(function() { requestAnimationFrame(fit); }); ro.observe(card); }
else window.addEventListener('resize', fit);
fit();
return function() { if (ro) ro.disconnect(); if (card.parentNode) card.parentNode.removeChild(card); };
}  // end mount()

/* ── Load data, re-load when the source grid re-renders (page selector / filter change) ── */
var destroy = null, lastSig = null;
function load() {
  var data = readData(), sig = JSON.stringify(data);
  if (sig === lastSig) return;
  lastSig = sig;
  if (destroy) destroy();
  destroy = mount(data);
}
load();
if (CONFIG.dataSource === 'grid') mstrGridWatch(load, 'kpb-card-' + uid);
})();
<\/script>
</body>
</html>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 18. MULTI-SERIES TREND CHART
// ══════════════════════════════════════════════════════════════
{
  id: 'trend-line-multi',
  name: 'Multi-Series Trend Chart',
  hasPreview: true,
  description: 'Trend Line Chart with up to four lines on one shared time axis (e.g. Customer count + With option), legend in the header. Data from separator-joined concats OR straight from a grid on the page (page selectors work).',
  effectDescription: 'Variant of the Trend Line Chart for several metrics over the same periods. All series share ONE time-label concat; each series has its own values concat (aligned to the latest period). Series 1 drives the header value + change; hover shows all series at once. Smooth line chart with area fill and value labels. Unlike native MSTR charts it opens scrolled to the RIGHT (latest data) and stays pinned there on resize. Drag, mouse wheel or the scrollbar reveal history; the » button jumps back to the latest point.',
  groups: [
    { name: 'Basic', open: true, fields: [
      { key: 'title',           label: 'Title (empty = no header)',  type: 'text',    default: 'Customers by period' },
      { key: 'titleColor',      label: 'Title color',                type: 'color',   default: '#919FB4' },
      { key: 'headerValueShow', label: 'Show last value + change in header', type: 'boolean', default: true },
      { key: 'separator',       label: 'Data separator (MSTR concat)', type: 'text',  default: ';' },
      { key: 'valueFormat',     label: 'Value label format',         type: 'select',  default: 'compact', options: [{v:'compact',l:'Compact (3.03M)'},{v:'full',l:'Full (3,031,235)'}] },
      { key: 'decimals',        label: 'Decimal places',             type: 'number',  default: 2, min: 0, max: 4 },
      { key: 'helpId',          label: 'Help Overlay ID (leave empty to skip)', type: 'text', default: '' },
    ]},
    { name: 'Data source', open: true, fields: [
      { key: 'dataSource',      label: 'Read data from',             type: 'select',  default: 'concat', options: [{v:'concat',l:'MSTR concat metrics (spans below)'},{v:'grid',l:'Grid visualization on the page'}] },
      { key: 'gridName',        label: 'Grid: title (aria-label)',   type: 'text',    default: 'Visualization 1' },
      { key: 'gridEmptyZero',   label: 'Grid: empty cells count as 0 (off = gap in the line)', type: 'boolean', default: true },
      { key: 'gridHide',        label: 'Grid: hide it (stays on the page as data source)', type: 'boolean', default: false },
      { key: 'fillMissing',     label: 'Missing periods (between the first and last one)', type: 'select', default: 'none', options: [{v:'none',l:'Leave out (only periods in the data)'},{v:'zero',l:'Fill with 0'},{v:'gap',l:'Gap in the lines (N/A)'}] },
    ]},
    { name: 'Scrolling', open: true, fields: [
      { key: 'scrollEnable',    label: 'Allow scrolling (off = always fit all data into the box)', type: 'boolean', default: true },
      { key: 'startPosition',   label: 'Initial position',           type: 'select',  default: 'right', options: [{v:'right',l:'Right — latest data'},{v:'left',l:'Left — oldest data'},{v:'today',l:'Centered on today (day / week / month by the labels)'}] },
      { key: 'visiblePoints',   label: 'Points visible at once',     type: 'number',  default: 14, min: 3, max: 200 },
      { key: 'minPointSpacing', label: 'Min. spacing between points (px)', type: 'number', default: 28, min: 6, max: 200 },
      { key: 'wheelScroll',     label: 'Mouse wheel scrolls horizontally', type: 'boolean', default: true },
      { key: 'dragScroll',      label: 'Drag to scroll',             type: 'boolean', default: true },
    ]},
    { name: 'Line', open: true, fields: [
      { key: 'lineWidth',       label: 'Line width (px)',            type: 'number',  default: 2.5, min: 1, max: 8, step: 0.5 },
      { key: 'smooth',          label: 'Smooth curve',               type: 'boolean', default: true },
      { key: 'areaFill',        label: 'Gradient area under line',   type: 'select',  default: 'first', options: [{v:'first',l:'Series 1 only'},{v:'all',l:'All series'},{v:'none',l:'None'}] },
      { key: 'areaOpacity',     label: 'Area opacity (0–1)',         type: 'number',  default: 0.28, min: 0, max: 1, step: 0.02 },
      { key: 'dotShow',         label: 'Show points',                type: 'boolean', default: true },
      { key: 'dotRadius',       label: 'Point radius (px)',          type: 'number',  default: 3.5, min: 1, max: 10, step: 0.5 },
      { key: 'lastPulse',       label: 'Pulsing halo on last point', type: 'boolean', default: true },
    ]},
    { name: 'Series', open: true, fields: [
      { key: 's1Show',           label: 'Series 1 — show (first shown series drives the header value)', type: 'boolean', default: true },
      { key: 's1Column',         label: 'Series 1 — grid column (header name; empty = 1st metric column)', type: 'text', default: 'Customers' },
      { key: 's1Name',           label: 'Series 1 — display name (empty = column name)', type: 'text', default: '' },
      { key: 'lineColor',        label: 'Series 1 — color',                   type: 'color',   default: '#2EC4B6' },
      { key: 's2Show',           label: 'Series 2 — show',                    type: 'boolean', default: true },
      { key: 's2Column',         label: 'Series 2 — grid column (empty = 2nd metric column)', type: 'text', default: 'Customers Option' },
      { key: 's2Name',           label: 'Series 2 — display name (empty = column name)', type: 'text', default: 'With option' },
      { key: 's2Color',          label: 'Series 2 — color',                   type: 'color',   default: '#E0157A' },
      { key: 's3Show',           label: 'Series 3 — show',                    type: 'boolean', default: false },
      { key: 's3Column',         label: 'Series 3 — grid column (empty = 3rd metric column)', type: 'text', default: 'Customers Option Day 0' },
      { key: 's3Name',           label: 'Series 3 — display name (empty = column name)', type: 'text', default: '' },
      { key: 's3Color',          label: 'Series 3 — color',                   type: 'color',   default: '#8B7CF6' },
      { key: 's4Show',           label: 'Series 4 — show',                    type: 'boolean', default: false },
      { key: 's4Column',         label: 'Series 4 — grid column (empty = 4th metric column)', type: 'text', default: 'Customers Option None' },
      { key: 's4Name',           label: 'Series 4 — display name (empty = column name)', type: 'text', default: '' },
      { key: 's4Color',          label: 'Series 4 — color',                   type: 'color',   default: '#FF7F27' },
      { key: 'legendShow',       label: 'Show legend in header',              type: 'boolean', default: true },
      { key: 'valueLabelSeries', label: 'Value labels on',                    type: 'select',  default: 'first', options: [{v:'first',l:'Series 1 only'},{v:'all',l:'All series'}] },
    ]},
    { name: 'Labels & axes', open: true, fields: [
      { key: 'valueLabels',     label: 'Value labels',               type: 'select',  default: 'all', options: [{v:'all',l:'All (thinned when crowded)'},{v:'minmax',l:'Min, max and last'},{v:'last',l:'Last only'},{v:'none',l:'None'}] },
      { key: 'labelColor',      label: 'Value label color',          type: 'color',   default: '#DEDEDE' },
      { key: 'labelFontSize',   label: 'Value label size (px)',      type: 'number',  default: 10, min: 7, max: 18 },
      { key: 'xLabelColor',     label: 'X-axis label color',         type: 'color',   default: '#919FB4' },
      { key: 'xLabelFontSize',  label: 'X-axis label size (px)',     type: 'number',  default: 10, min: 7, max: 18 },
      { key: 'xLabelRotate',    label: 'X-axis label rotation',      type: 'select',  default: '0', options: [{v:'0',l:'Horizontal (thinned)'},{v:'-45',l:'-45°'},{v:'-90',l:'Vertical'}] },
      { key: 'yAxisShow',       label: 'Show Y-axis labels',         type: 'boolean', default: true },
      { key: 'gridShow',        label: 'Show horizontal gridlines',  type: 'boolean', default: true },
      { key: 'yFromZero',       label: 'Y-axis starts at zero',      type: 'boolean', default: false },
    ]},
    { name: 'Expand', open: false, fields: [
      { key: 'expandShow',          label: 'Show expand button (⤢) in header', type: 'boolean', default: true },
      { key: 'expandSize',          label: 'Expanded size (% of window)',      type: 'number',  default: 90, min: 50, max: 100 },
      { key: 'expandVisiblePoints', label: 'Points visible when expanded',     type: 'number',  default: 40, min: 3, max: 400 },
      { key: 'expandFitDefault',    label: 'Expanded view opens in',           type: 'select',  default: 'scroll', options: [{v:'scroll',l:'Scroll (latest data)'},{v:'fit',l:'Fit all data'}] },
    ]},
    { name: 'Title tooltip', open: false, fields: [
      { key: 'tipShow',      label: 'Show tooltip on title hover', type: 'boolean',  default: false },
      { key: 'tipHtml',      label: 'Tooltip body (HTML) — {VALUE1}, {VALUE2} from MSTR; {LAST}, {PERIOD}, {CHANGE} from chart', type: 'textarea', default: 'Live TV users create<ul style="margin:6px 0 0 0;padding-left:16px;"><li><strong style="color:#FF7F27;">{VALUE1}</strong> of all Total Platform users</li><li><strong style="color:#FF7F27;">{VALUE2}</strong> of Linear TV users</li></ul>' },
      { key: 'tipFont',      label: 'Tooltip font',                type: 'text',     default: 'Tahoma, Arial, sans-serif' },
      { key: 'tipFontSize',  label: 'Tooltip font size',           type: 'text',     default: '12px' },
      { key: 'tipTextColor', label: 'Tooltip text color',          type: 'color',    default: '#b0bec5' },
    ]},
    { name: 'Card', open: false, fields: [
      { key: 'bgColor',         label: 'Background (also edge fades)', type: 'color', default: '#16161E' },
      { key: 'borderShow',      label: 'Show border',                type: 'boolean', default: true },
      { key: 'borderColor',     label: 'Border color',               type: 'color',   default: '#393D52' },
      { key: 'changePosColor',  label: 'Change ▲ color',             type: 'color',   default: '#3FA9D0' },
      { key: 'changeNegColor',  label: 'Change ▼ color',             type: 'color',   default: '#9A8FC4' },
    ]},
  ],
  mstrVars: [
    { key: 'xData', label: 'Time labels — shared X-axis (separator-joined strings)', default: 'Timeinterval Concat',
      fakeValue: '2026-W39;2026-W40;2026-W42;2026-W43;2026-W44;2026-W45;2026-W46;2026-W47;2026-W48;2026-W49' },
    { key: 'yData', label: 'Series 1 values (one per time label)', default: 'Customer Count Concat',
      fakeValue: '2;1;4;10;2;2;21;9;3;2' },
    { key: 'y2Data', label: 'Series 2 values (one per time label)', default: 'Customers With Option Concat',
      fakeValue: '1;0;4;3;0;0;18;5;2;0' },
    { key: 'y3Data', label: 'Series 3 values (optional)', default: 'Series 3 Concat',
      fakeValue: '1;1;2;6;1;1;12;6;2;1' },
    { key: 'y4Data', label: 'Series 4 values (optional)', default: 'Series 4 Concat',
      fakeValue: '0;1;1;2;1;0;5;3;1;1' },
    { key: 'tipValue1', label: 'Title tooltip {VALUE1} (optional, empty = unused)', default: 'UAA - Live TV % of Total',     fakeValue: '41.2%' },
    { key: 'tipValue2', label: 'Title tooltip {VALUE2} (optional, empty = unused)', default: 'UAA - Live TV % of Linear TV', fakeValue: '63.8%' },
  ],
  generateCode(c, v) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style id="style-INSTANCE">
/* ═══════════════════════════════════════════════════════════════
   MULTI-SERIES TREND CHART — MicroStrategy HTML Container
   Styles are scoped via INSTANCE placeholder (replaced at runtime).
   ═══════════════════════════════════════════════════════════════ */
.tlc-card-INSTANCE { position:absolute; top:5px; left:5px; right:5px; bottom:5px; box-sizing:border-box; border-radius:8px; padding:10px 12px 6px 12px; display:flex; flex-direction:column; overflow:hidden; font-family:Tahoma, Arial, sans-serif; color:#DEDEDE; }
.tlc-header-INSTANCE { display:flex; align-items:baseline; gap:10px; flex-shrink:0; margin-bottom:4px; min-width:0; }
.tlc-title-INSTANCE { font-size:11px; color:#919FB4; letter-spacing:1.2px; text-transform:uppercase; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.tlc-period-INSTANCE { font-size:10px; color:#6B7890; white-space:nowrap; }
.tlc-hval-INSTANCE { margin-left:auto; font-size:16px; font-weight:bold; color:#F4F4F4; white-space:nowrap; }
.tlc-hchg-INSTANCE { font-size:11px; font-weight:600; white-space:nowrap; }
.tlc-body-INSTANCE { position:relative; flex:1; min-height:0; }
.tlc-scroll-INSTANCE { position:absolute; top:0; left:0; right:0; bottom:0; overflow-x:auto; overflow-y:hidden; scrollbar-width:thin; scrollbar-color:rgba(145,159,180,0.35) transparent; }
.tlc-scroll-INSTANCE::-webkit-scrollbar { height:5px; }
.tlc-scroll-INSTANCE::-webkit-scrollbar-track { background:transparent; }
.tlc-scroll-INSTANCE::-webkit-scrollbar-thumb { background:rgba(145,159,180,0.35); border-radius:3px; }
.tlc-scroll-INSTANCE.tlc-drag-INSTANCE { cursor:grab; }
.tlc-scroll-INSTANCE.tlc-dragging-INSTANCE { cursor:grabbing; }
.tlc-scroll-INSTANCE svg { display:block; user-select:none; }
.tlc-yaxis-INSTANCE { position:absolute; top:0; left:0; bottom:0; pointer-events:none; z-index:2; }
.tlc-fade-INSTANCE { position:absolute; top:0; width:26px; pointer-events:none; z-index:2; transition:opacity 0.2s ease; }
.tlc-jump-INSTANCE { position:absolute; top:0; right:2px; width:22px; height:22px; border-radius:50%; display:flex; align-items:center; justify-content:center; cursor:pointer; z-index:3; color:#DEDEDE; background:rgba(57,61,82,0.85); opacity:0; pointer-events:none; transition:opacity 0.2s ease, box-shadow 0.2s ease; }
.tlc-jump-INSTANCE:hover { box-shadow:0 0 8px 2px rgba(255,255,255,0.2); }
.tlc-jump-INSTANCE.tlc-on-INSTANCE { opacity:1; pointer-events:auto; }
.tlc-tip-INSTANCE { position:fixed; background:#151E2B; border:1px solid rgba(74,158,191,0.3); border-radius:5px; padding:5px 9px; font-family:Tahoma, Arial, sans-serif; font-size:11px; color:#DEDEDE; white-space:nowrap; pointer-events:none; opacity:0; transition:opacity 0.12s ease; z-index:10000; box-shadow:0 4px 12px rgba(0,0,0,0.4); }
.tlc-tip-lbl-INSTANCE { color:#8A9BB0; margin-right:6px; }
.tlc-tip-val-INSTANCE { font-weight:bold; color:#FFFFFF; }
.tlc-exp-INSTANCE { display:inline-flex; align-items:center; justify-content:center; align-self:center; flex-shrink:0; width:20px; height:20px; border-radius:4px; color:#919FB4; cursor:pointer; transition:color 0.15s ease, background 0.15s ease; }
.tlc-exp-INSTANCE:hover { color:#FFFFFF; background:rgba(145,159,180,0.18); }
.tlc-hfloat-INSTANCE { position:absolute; top:6px; right:8px; z-index:4; margin:0; }
.tlc-hfloat-INSTANCE .tlc-exp-INSTANCE { background:rgba(22,22,30,0.75); }
.tlc-hfloat-INSTANCE .tlc-exp-INSTANCE:hover { background:rgba(57,61,82,0.95); }
.tlc-backdrop-INSTANCE { position:fixed; top:0; left:0; right:0; bottom:0; z-index:9000; background:rgba(0,0,0,0.6); display:flex; align-items:center; justify-content:center; animation:tlc-fadein-INSTANCE 0.18s ease-out; }
.tlc-modal-INSTANCE { position:relative; max-width:calc(100vw - 16px); max-height:calc(100vh - 16px); border-radius:10px; box-shadow:0 12px 48px rgba(0,0,0,0.6); }
@keyframes tlc-fadein-INSTANCE { from { opacity:0; } to { opacity:1; } }
.tlc-big-INSTANCE { top:0; left:0; right:0; bottom:0; padding:16px 20px 10px 20px; }
.tlc-big-INSTANCE .tlc-title-INSTANCE { font-size:14px; }
.tlc-big-INSTANCE .tlc-period-INSTANCE { font-size:12px; }
.tlc-big-INSTANCE .tlc-hval-INSTANCE { font-size:24px; }
.tlc-big-INSTANCE .tlc-hchg-INSTANCE { font-size:14px; }
.tlc-legend-INSTANCE { display:inline-flex; align-items:center; gap:10px; align-self:center; font-size:10px; color:#919FB4; white-space:nowrap; overflow:hidden; }
.tlc-legend-INSTANCE i { display:inline-block; width:7px; height:7px; border-radius:50%; margin-right:4px; vertical-align:middle; }
.tlc-hbtns-INSTANCE { display:inline-flex; align-items:center; gap:10px; align-self:center; flex-shrink:0; }
.tlc-seg-INSTANCE { display:none; border:1px solid rgba(145,159,180,0.35); border-radius:11px; overflow:hidden; font-size:11px; line-height:1; }
.tlc-big-INSTANCE .tlc-seg-INSTANCE.tlc-on-INSTANCE { display:inline-flex; }
.tlc-seg-opt-INSTANCE { padding:4px 10px; color:#919FB4; cursor:pointer; transition:color 0.15s ease, background 0.15s ease; white-space:nowrap; }
.tlc-seg-opt-INSTANCE:hover { color:#FFFFFF; }
.tlc-seg-opt-INSTANCE.tlc-act-INSTANCE { color:#FFFFFF; background:rgba(145,159,180,0.25); cursor:default; }
@keyframes tlc-pulse-INSTANCE { 0% { opacity:0.55; r:4px; } 100% { opacity:0; r:13px; } }
.tlc-pulse-INSTANCE { animation:tlc-pulse-INSTANCE 1.8s ease-out infinite; }
</style>
</head>
<body>
<!-- Data source "grid": the chart reads the grid named in CONFIG.gridName (last attribute column = X-axis; each series picks a metric column by its header name).
     The data spans below are then used only outside MSTR (configurator preview) — their names may stay or be cleared. -->
<!-- [INPUT][DATA] Attribute — shared X-axis time labels (separator-joined strings), e.g. "2026-W47;2026-W48;2026-W49" -->
<span id="mstr-data-x-INSTANCE" style="display:none">{[${v.xData}]}</span>
<!-- [INPUT][DATA] Series 1..4 — values, ONE per time label in the same order, e.g. "9;3;2" (series 1 drives the header value) -->
<span id="mstr-data-y-INSTANCE" style="display:none">{[${v.yData}]}</span>
<span id="mstr-data-y2-INSTANCE" style="display:none">${c.s2Show && v.y2Data ? '{[' + v.y2Data + ']}' : ''}</span>
<span id="mstr-data-y3-INSTANCE" style="display:none">${c.s3Show && v.y3Data ? '{[' + v.y3Data + ']}' : ''}</span>
<span id="mstr-data-y4-INSTANCE" style="display:none">${c.s4Show && v.y4Data ? '{[' + v.y4Data + ']}' : ''}</span>
<!-- [INPUT][DATA] Metric — title tooltip {VALUE1} / {VALUE2} (optional), e.g. "41.2%" -->
<span id="mstr-data-t1-INSTANCE" style="display:none">${c.tipShow && v.tipValue1 ? '{[' + v.tipValue1 + ']}' : ''}</span>
<span id="mstr-data-t2-INSTANCE" style="display:none">${c.tipShow && v.tipValue2 ? '{[' + v.tipValue2 + ']}' : ''}</span>
<div id="tlc-root-INSTANCE"></div>
<script>
(function() {
/* ═══════════════════════════════════════════════════════════════
   CONFIGURATION — edit values below
   ═══════════════════════════════════════════════════════════════ */
var CONFIG = {
  title:           ${JSON.stringify(c.title)},
  titleColor:      ${JSON.stringify(c.titleColor)},
  headerValueShow: ${c.headerValueShow},
  separator:       ${JSON.stringify(c.separator)},
  dataSource:      ${JSON.stringify(c.dataSource)},    // 'concat' = spans below | 'grid' = read a grid visualization on the page
  gridName:        ${JSON.stringify(c.gridName)},      // grid title (aria-label); last attribute column = X-axis, metric columns = series
  gridEmptyZero:   ${c.gridEmptyZero},                // grid: empty cell = 0 (off = gap in the line)
  gridHide:        ${c.gridHide},                     // grid: hide it visually (it stays rendered, so the data stays readable)
  fillMissing:     ${JSON.stringify(c.fillMissing)},   // missing periods (weeks, months, days, quarters, years): 'none' = leave out | 'zero' = add with 0 | 'gap' = add as N/A, lines are interrupted
  valueFormat:     ${JSON.stringify(c.valueFormat)},   // 'compact' | 'full'
  decimals:        ${c.decimals},
  scrollEnable:    ${c.scrollEnable},                  // false = always fit all data, never a scrollbar
  startPosition:   ${JSON.stringify(c.startPosition)}, // 'right' = open on latest data, 'left' = oldest, 'today' = today in the middle
  visiblePoints:   ${c.visiblePoints},
  minPointSpacing: ${c.minPointSpacing},
  wheelScroll:     ${c.wheelScroll},
  dragScroll:      ${c.dragScroll},
  lineColor:       ${JSON.stringify(c.lineColor)},
  lineWidth:       ${c.lineWidth},
  smooth:          ${c.smooth},
  areaFill:        ${JSON.stringify(c.areaFill)},     // 'first' | 'all' | 'none'
  areaOpacity:     ${c.areaOpacity},
  dotShow:         ${c.dotShow},
  dotRadius:       ${c.dotRadius},
  lastPulse:       ${c.lastPulse},
  valueLabels:     ${JSON.stringify(c.valueLabels)},   // 'all' | 'minmax' | 'last' | 'none'
  labelColor:      ${JSON.stringify(c.labelColor)},
  labelFontSize:   ${c.labelFontSize},
  xLabelColor:     ${JSON.stringify(c.xLabelColor)},
  xLabelFontSize:  ${c.xLabelFontSize},
  xLabelRotate:    ${parseInt(c.xLabelRotate, 10) || 0},  // 0 | -45 | -90
  yAxisShow:       ${c.yAxisShow},
  gridShow:        ${c.gridShow},
  yFromZero:       ${c.yFromZero},
  bgColor:         ${JSON.stringify(c.bgColor)},
  borderShow:      ${c.borderShow},
  borderColor:     ${JSON.stringify(c.borderColor)},
  changePosColor:  ${JSON.stringify(c.changePosColor)},
  changeNegColor:  ${JSON.stringify(c.changeNegColor)},
};
var SER = {
  legendShow:  ${c.legendShow},                          // legend with series names in the header
  labelSeries: ${JSON.stringify(c.valueLabelSeries)},   // value labels on 'first' series only | 'all'
  /* show = draw it; column = grid metric column header (grid mode; empty = Nth metric column); name = legend name (empty = column name)
     concat mode: series N reads span mstr-data-y / y2 / y3 / y4 */
  list: [
    { show: ${c.s1Show}, column: ${JSON.stringify(c.s1Column)}, name: ${JSON.stringify(c.s1Name)}, color: ${JSON.stringify(c.lineColor)} },
    { show: ${c.s2Show}, column: ${JSON.stringify(c.s2Column)}, name: ${JSON.stringify(c.s2Name)}, color: ${JSON.stringify(c.s2Color)} },
    { show: ${c.s3Show}, column: ${JSON.stringify(c.s3Column)}, name: ${JSON.stringify(c.s3Name)}, color: ${JSON.stringify(c.s3Color)} },
    { show: ${c.s4Show}, column: ${JSON.stringify(c.s4Column)}, name: ${JSON.stringify(c.s4Name)}, color: ${JSON.stringify(c.s4Color)} },
  ],
};
var EXPAND = {
  show:          ${c.expandShow},           // ⤢ button in header opens the chart in an overlay
  size:          ${c.expandSize},           // overlay size in % of the browser window
  visiblePoints: ${c.expandVisiblePoints},  // points visible at once when expanded
  fitDefault:    ${JSON.stringify(c.expandFitDefault === 'fit')},  // true = expanded view opens with ALL data fitted (no scroll)
};
var TOOLTIP = {
  show:      ${c.tipShow},
  html:      ${JSON.stringify(c.tipHtml)},  /* {VALUE1}/{VALUE2} = MSTR values; {LAST}, {PERIOD}, {CHANGE} = from chart data */
  font:      ${JSON.stringify(c.tipFont)},
  fontSize:  ${JSON.stringify(c.tipFontSize)},
  textColor: ${JSON.stringify(c.tipTextColor)},
};
/* ═══════════════════════════════════════════════════════════════ */
var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
var styleEl = document.getElementById('style-INSTANCE');
if (styleEl) { styleEl.id = 'style-' + uid; styleEl.textContent = styleEl.textContent.split('INSTANCE').join(uid); }
['mstr-data-x-INSTANCE','mstr-data-y-INSTANCE','mstr-data-y2-INSTANCE','mstr-data-y3-INSTANCE','mstr-data-y4-INSTANCE','mstr-data-t1-INSTANCE','mstr-data-t2-INSTANCE','tlc-root-INSTANCE'].forEach(function(id) { var el = document.getElementById(id); if (el) el.id = id.split('INSTANCE').join(uid); });
var rootEl = document.getElementById('tlc-root-' + uid);
var SVGNS = 'http://www.w3.org/2000/svg';

/* ── Data ─────────────────────────────────────────────────────── */
${NUM_JS}
function parseNum(s) {
  s = s.split(' ').join('').split(String.fromCharCode(160)).join('');
  if (/^[(].*[)]$/.test(s)) return -parseNum(s.slice(1, -1));  // MSTR negative format "(1,234)"
  s = numNorm(s);
  return parseFloat(s);
}
function grab(id) { var s = ((document.getElementById(id + '-' + uid) || {}).textContent || '').trim(); return s ? s.split(CONFIG.separator) : []; }
/* every reader returns { rawX: [labels], raws: [[series 1 values], [series 2 values], ...], names: [series names or ''], warn: '' } */
function readConcat() {
  return { rawX: grab('mstr-data-x').map(function(s) { return s.trim(); }),
    raws: ['', '2', '3', '4'].map(function(k) { return grab('mstr-data-y' + k); }), warn: '' };
}
${GRID_JS}
${PERIOD_JS}
${TODAY_JS}
function readGrid() {
  var g = mstrGridRead(CONFIG.gridName, CONFIG.gridEmptyZero, CONFIG.gridHide);
  if (!g) {
    if (!window.mstrmojo) return readConcat();  // outside MSTR (configurator preview) → sample data from the spans
    return { rawX: [], raws: [], names: [], warn: 'Grid "' + CONFIG.gridName + '" not found on this page \\u2014 check its title' };
  }
  var rawX = g.rows.map(function(r) { return r.label; });
  /* several period formats (2026-W40, 2026-10, 2026-10-03) = the grid is not filtered to one granularity */
  var shapes = {}; rawX.forEach(function(l) { shapes[l.replace(/[0-9]/g, '9')] = 1; });
  var warn = g.warn || (Object.keys(shapes).length > 1 ? 'Grid mixes ' + Object.keys(shapes).length + ' label formats \\u2014 filter it to one granularity (page selector)' : '');
  return { rawX: rawX, cols: g.cols, colVals: g.cols.map(function(c, k) { return g.rows.map(function(r) { return r.vals[k]; }); }), warn: warn };
}

function mount(src) {
var dead = false;
var rawX = src.rawX;
var SERIES = [], missing = [];
SER.list.forEach(function(s, k) {
  if (!s.show) return;
  if (src.cols) {  /* grid: the column with this header name (empty = Nth metric column) */
    var idx = s.column ? mstrGridCol(src.cols, s.column) : k;
    if (idx < 0 || idx >= src.cols.length) { if (s.column) missing.push(s.column); return; }
    SERIES.push({ name: s.name || src.cols[idx], color: s.color, raw: src.colVals[idx] });
  } else SERIES.push({ name: s.name || s.column || 'Series ' + (k + 1), color: s.color, raw: src.raws[k] || [] });
});
if (!SERIES.length) SERIES.push({ name: '', color: CONFIG.lineColor, raw: [] });  // everything switched off / not found
/* every series is aligned to the END (latest period) of the shared time axis; extra or missing entries are the oldest ones */
var N = rawX.length;
SERIES.forEach(function(s) { N = Math.max(N, s.raw.length); });
SERIES.forEach(function(s) {
  var off = N - s.raw.length; s.data = [];
  for (var j = 0; j < N; j++) { var v = j < off ? NaN : parseNum(s.raw[j - off]); s.data.push(isNaN(v) ? null : v); }
});
var xOff = N - rawX.length, labels = [], i;
for (i = 0; i < N; i++) labels.push(i < xOff ? '' : rawX[i - xOff]);
var cut = 0;  // drop leading periods where no series has a value
while (cut < N && SERIES.every(function(s) { return s.data[cut] === null; })) cut++;
labels = labels.slice(cut); SERIES.forEach(function(s) { s.data = s.data.slice(cut); });
var mismatch = SERIES.filter(function(s) { return rawX.length > 1 && s.raw.length > 0 && s.raw.length !== rawX.length; });
SERIES = SERIES.filter(function(s, k) { return k === 0 || s.data.some(function(v) { return v !== null; }); });  // an optional series with no data just disappears
var multi = SERIES.length > 1;
var n = labels.length;
SERIES.forEach(function(s) { s.first = -1; s.last = -1; for (var j = 0; j < n; j++) if (s.data[j] !== null) { if (s.first < 0) s.first = j; s.last = j; } });
var main = SERIES[0], values = main.data;  // series 1 drives the header value + change
var mLast = main.last, mPrev = -1;
for (i = mLast - 1; i >= 0; i--) if (values[i] !== null) { mPrev = i; break; }
/* X-axis diagnostics — shown inside the chart so a broken MSTR binding is visible, not silent */
var xCount = rawX.filter(function(s) { return s.length > 0; }).length;
var xWarn = n === 0 ? src.warn : xCount === 0 ? 'X-axis data is empty \\u2014 check the X attribute in the container'
  : xCount === 1 && n > 1 ? 'X-axis: 1 label for ' + n + ' values \\u2014 check separator "' + CONFIG.separator + '"'
  : xCount < n ? 'X-axis: ' + xCount + ' labels for ' + n + ' values \\u2014 oldest ' + (n - xCount) + ' points have no date'
  : '';
/* a series with a different count than the time labels usually means MSTR skipped empty periods → its points may be shifted */
mismatch.forEach(function(s) { xWarn += (xWarn ? ' | ' : '') + s.name + ': ' + s.raw.length + ' values for ' + rawX.length + ' labels \\u2014 aligned to the latest period'; });
if (n > 0 && src.warn) xWarn += (xWarn ? ' | ' : '') + src.warn;
if (missing.length) xWarn += (xWarn ? ' | ' : '') + 'Not in grid "' + CONFIG.gridName + '": ' + missing.join(', ');
if (xWarn && window.console) console.warn('[Multi-Series Trend Chart] ' + xWarn);
var MAX_LBL = 20;
labels = labels.map(function(s) { return s.length > MAX_LBL ? s.slice(0, MAX_LBL - 1) + '\\u2026' : s; });

function fmtFull(x) { return x.toLocaleString('en-US', { maximumFractionDigits: CONFIG.decimals }); }
function fmtCompact(x) {
  var a = Math.abs(x);
  if (a >= 1e9) return (x / 1e9).toFixed(CONFIG.decimals) + 'B';
  if (a >= 1e6) return (x / 1e6).toFixed(CONFIG.decimals) + 'M';
  if (a >= 1e3) return (x / 1e3).toFixed(Math.min(CONFIG.decimals, 1)) + 'K';
  return fmtFull(x);
}
function fmt(x) { return CONFIG.valueFormat === 'full' ? fmtFull(x) : fmtCompact(x); }
function fmtAxis(x) { var a = Math.abs(x); if (a >= 1e9) return +(x / 1e9).toFixed(2) + 'B'; if (a >= 1e6) return +(x / 1e6).toFixed(2) + 'M'; if (a >= 1e3) return +(x / 1e3).toFixed(1) + 'K'; return +x.toFixed(2) + ''; }

/* ── DOM skeleton ─────────────────────────────────────────────── */
var card = document.createElement('div'); card.className = 'tlc-card-' + uid;
card.style.background = CONFIG.bgColor;
card.style.border = CONFIG.borderShow ? '1px solid ' + CONFIG.borderColor : 'none';
${c.helpId ? `card.setAttribute('data-help-id', ${JSON.stringify(c.helpId)});` : ''}
var header = null;
if (CONFIG.title || CONFIG.headerValueShow || EXPAND.show) {
  header = document.createElement('div'); header.className = 'tlc-header-' + uid;
  var headerFloat = !CONFIG.title && !CONFIG.headerValueShow;  // only buttons left → float them in the corner, no empty band
  if (headerFloat) header.className += ' tlc-hfloat-' + uid;
  if (CONFIG.title) { var t = document.createElement('span'); t.className = 'tlc-title-' + uid; t.textContent = CONFIG.title; if (CONFIG.titleColor) t.style.color = CONFIG.titleColor; header.appendChild(t); }
  var addLegend = function() {
    if (!multi || !SER.legendShow) return;
    var lg = document.createElement('span'); lg.className = 'tlc-legend-' + uid;
    SERIES.forEach(function(s) { var it = document.createElement('span'); it.innerHTML = '<i style="background:' + s.color + '"></i>'; it.appendChild(document.createTextNode(s.name)); lg.appendChild(it); });
    header.appendChild(lg);
  };
  if (CONFIG.headerValueShow && mLast >= 0) {
    var per = document.createElement('span'); per.className = 'tlc-period-' + uid; per.textContent = labels[mLast]; header.appendChild(per);
    addLegend();
    var hv = document.createElement('span'); hv.className = 'tlc-hval-' + uid; hv.textContent = fmtFull(values[mLast]); header.appendChild(hv);
    if (mPrev >= 0 && values[mPrev] !== 0) {
      var pct = (values[mLast] - values[mPrev]) / Math.abs(values[mPrev]) * 100;
      var hc = document.createElement('span'); hc.className = 'tlc-hchg-' + uid;
      hc.textContent = (pct > 0 ? '\\u25B2 +' : pct < 0 ? '\\u25BC ' : '\\u25A0 ') + pct.toFixed(1) + '%';
      hc.style.color = pct >= 0 ? CONFIG.changePosColor : CONFIG.changeNegColor;
      header.appendChild(hc);
    }
  } else addLegend();
  card.appendChild(header);
}
var body = document.createElement('div'); body.className = 'tlc-body-' + uid; card.appendChild(body);
var scroller = document.createElement('div'); scroller.className = 'tlc-scroll-' + uid + (CONFIG.dragScroll ? ' tlc-drag-' + uid : ''); body.appendChild(scroller);
var yAxis = document.createElement('div'); yAxis.className = 'tlc-yaxis-' + uid; body.appendChild(yAxis);
var fadeL = document.createElement('div'); fadeL.className = 'tlc-fade-' + uid; body.appendChild(fadeL);
var fadeR = document.createElement('div'); fadeR.className = 'tlc-fade-' + uid; fadeR.style.right = '0'; body.appendChild(fadeR);
var jumpBtn = document.createElement('div'); jumpBtn.className = 'tlc-jump-' + uid; jumpBtn.title = 'Jump to latest';
jumpBtn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 6 12 12 6 18"/><polyline points="12 6 18 12 12 18"/></svg>';
body.appendChild(jumpBtn);
if (xWarn) {
  var warnEl = document.createElement('div');
  if (xCount > 1) {
    /* axis still has labels → compact icon in the top-left corner, full text on hover */
    warnEl.textContent = '\\u26A0'; warnEl.title = xWarn;
    warnEl.style.cssText = 'position:absolute;left:44px;top:0;z-index:3;font-size:12px;line-height:1;color:#E5A04B;cursor:help;opacity:0.85;';
  } else {
    /* no usable labels → the axis area is empty, show the full message there */
    warnEl.textContent = '\\u26A0 ' + xWarn;
    warnEl.style.cssText = 'position:absolute;left:44px;right:8px;bottom:10px;z-index:3;font-size:10px;color:#E5A04B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;';
  }
  body.appendChild(warnEl);
}
rootEl.appendChild(card);
var tip = document.createElement('div'); tip.className = 'tlc-tip-' + uid; document.body.appendChild(tip);

/* ── Title tooltip (hover on header) ──────────────────────────── */
if (TOOLTIP.show && header) {
  var tv1 = ((document.getElementById('mstr-data-t1-' + uid) || {}).textContent || '').trim();
  var tv2 = ((document.getElementById('mstr-data-t2-' + uid) || {}).textContent || '').trim();
  var chg = mPrev >= 0 && values[mPrev] !== 0 ? (values[mLast] - values[mPrev]) / Math.abs(values[mPrev]) * 100 : null;
  var titleTip = document.createElement('div');
  titleTip.style.cssText = 'position:fixed;background:#1a2535;border:1px solid #2e3f55;box-shadow:0 4px 16px rgba(0,0,0,0.45);border-radius:6px;padding:10px 13px;min-width:200px;max-width:280px;white-space:normal;line-height:1.5;pointer-events:none;opacity:0;transition:opacity 0.15s ease;z-index:9999;font-family:' + TOOLTIP.font + ';font-size:' + TOOLTIP.fontSize + ';color:' + TOOLTIP.textColor + ';';
  titleTip.innerHTML = TOOLTIP.html.split('{VALUE1}').join(tv1).split('{VALUE2}').join(tv2)
    .split('{LAST}').join(mLast >= 0 ? fmtFull(values[mLast]) : '')
    .split('{PERIOD}').join(mLast >= 0 ? labels[mLast] : '')
    .split('{CHANGE}').join(chg === null ? '' : (chg >= 0 ? '+' : '') + chg.toFixed(1) + '%');
  document.body.appendChild(titleTip);
  header.style.cursor = 'help';
  header.addEventListener('mousemove', function(e) {
    var tw = titleTip.offsetWidth, th = titleTip.offsetHeight, px = e.clientX + 14, py = e.clientY + 14;
    if (px + tw > window.innerWidth) px = e.clientX - tw - 14;
    if (py + th > window.innerHeight) py = e.clientY - th - 14;
    titleTip.style.left = px + 'px'; titleTip.style.top = py + 'px'; titleTip.style.opacity = '1';
  });
  header.addEventListener('mouseleave', function() { titleTip.style.opacity = '0'; });
}

/* ── Helpers ──────────────────────────────────────────────────── */
function el(tag, attrs, parent) { var e = document.createElementNS(SVGNS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
function linePath(p) {
  var d = 'M' + p[0].x + ',' + p[0].y, k;
  if (!CONFIG.smooth || p.length < 3) { for (k = 1; k < p.length; k++) d += 'L' + p[k].x + ',' + p[k].y; return d; }
  /* monotone cubic (Fritsch–Carlson) — smooth, never overshoots the data */
  var m = [], tg = [], len = p.length;
  for (k = 0; k < len - 1; k++) m[k] = (p[k + 1].y - p[k].y) / (p[k + 1].x - p[k].x);
  tg[0] = m[0]; tg[len - 1] = m[len - 2];
  for (k = 1; k < len - 1; k++) tg[k] = m[k - 1] * m[k] <= 0 ? 0 : (m[k - 1] + m[k]) / 2;
  for (k = 0; k < len - 1; k++) {
    if (m[k] === 0) { tg[k] = 0; tg[k + 1] = 0; continue; }
    var a = tg[k] / m[k], b = tg[k + 1] / m[k], s = a * a + b * b;
    if (s > 9) { var q = 3 / Math.sqrt(s); tg[k] = q * a * m[k]; tg[k + 1] = q * b * m[k]; }
  }
  for (k = 0; k < len - 1; k++) {
    var h = (p[k + 1].x - p[k].x) / 3;
    d += 'C' + (p[k].x + h) + ',' + (p[k].y + tg[k] * h) + ',' + (p[k + 1].x - h) + ',' + (p[k + 1].y - tg[k + 1] * h) + ',' + p[k + 1].x + ',' + p[k + 1].y;
  }
  return d;
}
function niceStep(range, count) { var raw = range / count, p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), f = raw / p; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p; }

/* ── Scroll state ─────────────────────────────────────────────── */
var todayIdx = CONFIG.startPosition === 'today' ? periodTodayIndex(labels) : -1, todayDone = false;   // 'today': the period that contains today in the middle
var stickEnd = CONFIG.startPosition !== 'left' && todayIdx < 0;
function atEnd() { return scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 2; }
function updateEdges() {
  var end = atEnd();
  fadeL.style.opacity = scroller.scrollLeft > 2 ? '1' : '0';
  fadeR.style.opacity = end ? '0' : '1';
  if (end) jumpBtn.classList.remove('tlc-on-' + uid); else jumpBtn.classList.add('tlc-on-' + uid);
}
function scrollToEnd() { scroller.scrollLeft = scroller.scrollWidth; }
scroller.addEventListener('scroll', function() { stickEnd = atEnd(); updateEdges(); hideTip(); });
jumpBtn.addEventListener('click', function(e) { e.stopPropagation(); if (scroller.scrollTo) scroller.scrollTo({ left: scroller.scrollWidth, behavior: 'smooth' }); else scrollToEnd(); });
if (CONFIG.wheelScroll) {
  scroller.addEventListener('wheel', function(e) {
    var d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; var before = scroller.scrollLeft;
    scroller.scrollLeft += d; if (scroller.scrollLeft !== before) e.preventDefault();
  }, { passive: false });
}
var drag = null;
if (CONFIG.dragScroll) {
  scroller.addEventListener('mousedown', function(e) { if (e.button !== 0) return; drag = { x: e.clientX, s: scroller.scrollLeft }; scroller.classList.add('tlc-dragging-' + uid); e.preventDefault(); });
  document.addEventListener('mousemove', function(e) { if (drag) scroller.scrollLeft = drag.s - (e.clientX - drag.x); });
  document.addEventListener('mouseup', function() { if (drag) { drag = null; scroller.classList.remove('tlc-dragging-' + uid); } });
}
function hideTip() { tip.style.opacity = '0'; }

/* ── Render ───────────────────────────────────────────────────── */
/* Narrow container: keep the title readable — hide period, legend and change % (in this order) until the header fits */
function fitHeader() {
  if (!header) return;
  if (headerFloat) { jumpBtn.style.right = (header.offsetWidth + 4) + 'px'; return; }  // sit left of the floating buttons/legend
  var opt = [per, header.querySelector('.tlc-legend-' + uid), hc];
  opt.forEach(function(e) { if (e) e.style.display = ''; });
  for (var k = 0; k < opt.length; k++) {
    var over = header.scrollWidth > header.clientWidth + 1 || (t && t.scrollWidth > t.clientWidth + 1);
    if (!over) break;
    if (opt[k]) opt[k].style.display = 'none';
  }
}
var lastW = 0, lastH = 0;
function render() {
  var W = body.clientWidth, H = body.clientHeight;
  if (W < 20 || H < 20 || n === 0) return;
  if (W === lastW && H === lastH) return; lastW = W; lastH = H;
  fitHeader();
  var prevRatio = scroller.scrollWidth > scroller.clientWidth ? scroller.scrollLeft / (scroller.scrollWidth - scroller.clientWidth) : 0;
  var big = expanded ? 1.15 : 1, vp = expanded ? EXPAND.visiblePoints : CONFIG.visiblePoints;
  var rot = CONFIG.xLabelRotate, xf = Math.round(CONFIG.xLabelFontSize * big), lf = Math.round(CONFIG.labelFontSize * big);
  var maxLblChars = 0; for (var i = 0; i < n; i++) maxLblChars = Math.max(maxLblChars, labels[i].length);
  var lblTextW = maxLblChars * xf * 0.58;
  var xAxisH = rot === 0 ? xf + 8 : rot === -90 ? lblTextW + 8 : lblTextW * 0.72 + 10;
  var padL = CONFIG.yAxisShow ? 40 : 6, padR = CONFIG.valueLabels === 'none' ? 12 : 26, padT = CONFIG.valueLabels === 'none' ? 8 : lf + 8, padB = xAxisH + 8;
  var gapL = 12;  // keeps the first point and its labels clear of the pinned y-axis
  var avail = W - padL - gapL - padR;
  var fits = !CONFIG.scrollEnable || n <= vp || (expanded && fitAll);
  var spacing = n <= 1 ? 0 : fits ? avail / (n - 1) : Math.max(CONFIG.minPointSpacing, avail / (vp - 1));
  var dense = spacing > 0 && spacing < CONFIG.dotRadius * 2 + 3;  // points would merge → draw only the last one
  /* data fits → exactly the box width and no scrollbar at all (sub-pixel rounding in MSTR would otherwise show one) */
  var totalW = fits ? W : Math.max(W, padL + gapL + spacing * (n - 1) + padR);
  scroller.style.overflowX = fits ? 'hidden' : 'auto';
  /* measure the real horizontal scrollbar (MSTR/browser may ignore the thin style) and draw only above it */
  scroller.innerHTML = '<div style="width:' + totalW + 'px;height:1px"></div>';
  H -= Math.max(0, scroller.offsetHeight - scroller.clientHeight);
  var plotH = Math.max(10, H - padT - padB);

  var allVals = []; SERIES.forEach(function(s) { s.data.forEach(function(v) { if (v !== null) allVals.push(v); }); });
  var lo = Math.min.apply(null, allVals), hi = Math.max.apply(null, allVals);
  var pad = (hi - lo) * 0.12 || Math.abs(hi) * 0.1 || 1; lo -= pad; hi += pad;
  if (CONFIG.yFromZero && Math.min.apply(null, allVals) >= 0) lo = 0;
  var step = niceStep(hi - lo, Math.max(2, Math.min(4, Math.floor(plotH / 28))));
  function Y(val) { return padT + (hi - val) / (hi - lo) * plotH; }
  function X(idx) { return n === 1 ? padL + gapL + avail / 2 : padL + gapL + idx * spacing; }
  SERIES.forEach(function(s) { s.pts = s.data.map(function(val, idx) { return val === null ? null : { x: X(idx), y: Y(val) }; }); });
  var pts = main.pts;
  var baseY = padT + plotH;

  scroller.innerHTML = '';
  var svg = el('svg', { width: totalW, height: H }, scroller);
  var defs = el('defs', {}, svg);
  SERIES.forEach(function(s, k) {
    var grad = el('linearGradient', { id: 'tlc-grad-' + uid + '-' + k, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    el('stop', { offset: '0%', 'stop-color': s.color, 'stop-opacity': CONFIG.areaOpacity * (k === 0 ? 1 : 0.6) }, grad);
    el('stop', { offset: '100%', 'stop-color': s.color, 'stop-opacity': 0 }, grad);
  });
  var glow = el('filter', { id: 'tlc-glow-' + uid, filterUnits: 'userSpaceOnUse', x: 0, y: 0, width: totalW, height: H }, defs);  // absolute region: a flat line has no bounding-box height and would vanish
  el('feGaussianBlur', { stdDeviation: 3, result: 'b' }, glow);
  var mg = el('feMerge', {}, glow); el('feMergeNode', { in: 'b' }, mg); el('feMergeNode', { in: 'SourceGraphic' }, mg);

  /* gridlines + y-axis labels (labels in a pinned overlay) */
  yAxis.innerHTML = ''; yAxis.style.width = padL + 'px';
  yAxis.style.bottom = 'auto'; yAxis.style.height = H + 'px';  // stop above the horizontal scrollbar so its thumb stays visible
  yAxis.style.background = CONFIG.bgColor;
  var ySvg = el('svg', { width: padL, height: H }, yAxis);
  for (var tv = Math.ceil(lo / step) * step; tv <= hi; tv += step) {
    var gy = Math.round(Y(tv)) + 0.5;
    if (CONFIG.gridShow) el('line', { x1: 0, x2: totalW, y1: gy, y2: gy, stroke: 'rgba(145,159,180,0.12)', 'stroke-width': 1 }, svg);
    if (CONFIG.yAxisShow) { var yt = el('text', { x: padL - 8, y: gy + 3, 'text-anchor': 'end', fill: '#6B7890', 'font-size': 9, 'font-family': 'Tahoma, Arial, sans-serif' }, ySvg); yt.textContent = fmtAxis(tv); }
  }
  fadeL.style.left = padL + 'px'; fadeL.style.height = H + 'px';
  fadeL.style.background = 'linear-gradient(to right,' + CONFIG.bgColor + ', transparent)';
  fadeR.style.height = H + 'px';
  fadeR.style.background = 'linear-gradient(to left,' + CONFIG.bgColor + ', transparent)';

  /* area + line per series (series 1 on top); gaps are not bridged */
  for (var k = SERIES.length - 1; k >= 0; k--) {
    var sr = SERIES[k], run = [];
    for (i = 0; i <= n; i++) {
      var rp = i < n ? sr.pts[i] : null;
      if (rp) { run.push(rp); continue; }
      if (run.length > 1) {
        var d = linePath(run);
        if (CONFIG.areaFill === 'all' || (CONFIG.areaFill === 'first' && k === 0)) el('path', { d: d + 'L' + run[run.length - 1].x + ',' + baseY + 'L' + run[0].x + ',' + baseY + 'Z', fill: 'url(#tlc-grad-' + uid + '-' + k + ')' }, svg);
        el('path', { d: d, fill: 'none', stroke: sr.color, 'stroke-width': CONFIG.lineWidth, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', filter: 'url(#tlc-glow-' + uid + ')' }, svg);
      }
      run = [];
    }
  }
  /* x-axis labels — thinned, anchored to the LAST point so the latest period is always labelled */
  var need = rot === 0 ? lblTextW + 14 : xf * 1.5;
  var xStep = spacing > 0 ? Math.max(1, Math.ceil(need / spacing)) : 1;
  var lastLeft = X(n - 1) + 6 - labels[n - 1].length * xf * 0.58;  // the last label is right-anchored → keep others clear of it
  for (i = n - 1; i >= 0; i -= xStep) {
    var lx = X(i), ly = baseY + 6 + xf;
    if (rot === 0 && i !== n - 1 && lx + labels[i].length * xf * 0.29 > lastLeft - 8) continue;
    var xt = el('text', { x: lx, y: ly, fill: CONFIG.xLabelColor, 'font-size': xf, 'font-family': 'Tahoma, Arial, sans-serif', 'text-anchor': rot === 0 ? 'middle' : 'end' }, svg);
    if (rot !== 0) xt.setAttribute('transform', 'rotate(' + rot + ' ' + lx + ' ' + (baseY + 8) + ')'), xt.setAttribute('y', baseY + 8 + xf * 0.35);
    if (i === n - 1) { xt.setAttribute('fill', '#DEDEDE'); if (rot === 0) xt.setAttribute('text-anchor', 'end'), xt.setAttribute('x', lx + 6); }
    else if (i === 0 && rot === 0) { xt.setAttribute('text-anchor', 'start'); xt.setAttribute('x', lx - 6); }
    xt.textContent = labels[i];
  }

  /* points */
  var dotLayer = el('g', {}, svg);
  /* a value between two gaps has no line → its point is always drawn */
  function lone(s, j) { return n > 1 && !s.pts[j - 1] && !s.pts[j + 1]; }
  SERIES.forEach(function(s, k) {
    for (var j = 0; j < n; j++) { var q = s.pts[j]; if (q && (lone(s, j) || (CONFIG.dotShow && (!dense || j === s.last)))) el('circle', { cx: q.x, cy: q.y, r: k === 0 && j === s.last ? CONFIG.dotRadius + 1 : CONFIG.dotRadius, fill: s.color, stroke: CONFIG.bgColor, 'stroke-width': 1.5 }, dotLayer); }
  });
  if (CONFIG.lastPulse && mLast >= 0) el('circle', { cx: pts[mLast].x, cy: pts[mLast].y, r: 4, fill: 'none', stroke: main.color, 'stroke-width': 2, 'class': 'tlc-pulse-' + uid }, svg);

  /* value labels — per series; with several series at one date the higher value is labelled above */
  var vMode = dense && CONFIG.valueLabels === 'all' ? 'minmax' : CONFIG.valueLabels;  // compressed data → only min, max, last
  var vStep = spacing > 0 ? Math.max(1, Math.ceil((fmt(hi).length * lf * 0.6 + 8) / spacing)) : 1;
  SERIES.forEach(function(s, k) {
    if (CONFIG.valueLabels === 'none' || s.last < 0 || (SER.labelSeries === 'first' && k > 0)) return;
    var dv = s.data, show = {}, j;
    if (vMode === 'all') for (j = s.last; j >= s.first; j -= vStep) if (dv[j] !== null) show[j] = 1;
    if (vMode === 'minmax') { var mn = -1, mx = -1; for (j = s.first; j <= s.last; j++) if (dv[j] !== null) { if (mn < 0 || dv[j] < dv[mn]) mn = j; if (mx < 0 || dv[j] > dv[mx]) mx = j; } show[mn] = 1; show[mx] = 1; }
    show[s.last] = 1;
    for (var key in show) {
      j = +key; var q = s.pts[j]; if (!q) continue;
      var others = []; SERIES.forEach(function(o) { if (o !== s && o.data[j] !== null) others.push(o.data[j]); });
      var above;
      if (others.length) above = dv[j] >= Math.max.apply(null, others);
      else { var a1 = j > 0 ? dv[j - 1] : null, a2 = j < n - 1 ? dv[j + 1] : null; var nb = a1 !== null && a2 !== null ? (a1 + a2) / 2 : a1 !== null ? a1 : a2; above = nb === null || dv[j] >= nb; }
      var isMainLast = k === 0 && j === s.last;
      var vy = above ? q.y - CONFIG.dotRadius - 5 : q.y + CONFIG.dotRadius + lf + 3;
      if (vy > baseY - 2) vy = q.y - CONFIG.dotRadius - 5;
      var vt = el('text', { x: q.x, y: vy, 'text-anchor': j === n - 1 ? 'end' : 'middle', fill: isMainLast ? '#FFFFFF' : (multi && k > 0 ? s.color : CONFIG.labelColor), 'font-size': lf, 'font-weight': isMainLast ? 'bold' : 'normal', 'font-family': 'Tahoma, Arial, sans-serif', stroke: CONFIG.bgColor, 'stroke-width': 3, 'paint-order': 'stroke', 'stroke-linejoin': 'round' }, svg);
      if (j === n - 1) vt.setAttribute('x', q.x + 4);
      else if (j === 0) { vt.setAttribute('text-anchor', 'start'); vt.setAttribute('x', q.x - 4); }
      vt.textContent = fmt(dv[j]);
    }
  });

  /* hover: crosshair + tooltip */
  var cross = el('line', { y1: padT - 4, y2: baseY, stroke: 'rgba(222,222,222,0.35)', 'stroke-width': 1, 'stroke-dasharray': '3 3', opacity: 0 }, svg);
  var hDots = SERIES.map(function(s) { return el('circle', { r: CONFIG.dotRadius + 2.5, fill: s.color, stroke: '#FFFFFF', 'stroke-width': 2, opacity: 0 }, svg); });
  var hit = el('rect', { x: 0, y: 0, width: totalW, height: H, fill: 'transparent' }, svg);
  hit.addEventListener('mousemove', function(e) {
    if (drag) return;
    var r = svg.getBoundingClientRect(), mx = e.clientX - r.left;
    var idx = n === 1 ? 0 : Math.max(0, Math.min(n - 1, Math.round((mx - padL - gapL) / spacing)));
    var p = { x: X(idx), y: Infinity }, rows = '';
    SERIES.forEach(function(s, k) {
      var q = s.pts[idx];
      hDots[k].setAttribute('opacity', q ? 1 : 0);
      if (q) { hDots[k].setAttribute('cx', q.x); hDots[k].setAttribute('cy', q.y); p.y = Math.min(p.y, q.y); }
      rows += '<div style="margin-top:2px"><i style="display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:6px;background:' + s.color + '"></i><span class="tlc-tip-lbl-' + uid + '">' + s.name + '</span><span class="tlc-tip-val-' + uid + '">' + (q ? fmtFull(s.data[idx]) : 'N/A') + '</span></div>';
    });
    if (p.y === Infinity) p.y = baseY;  // gap in every series at this period
    cross.setAttribute('x1', p.x); cross.setAttribute('x2', p.x); cross.setAttribute('opacity', 1);
    tip.innerHTML = multi ? '<div class="tlc-tip-lbl-' + uid + '">' + labels[idx] + '</div>' + rows
      : '<span class="tlc-tip-lbl-' + uid + '">' + labels[idx] + '</span><span class="tlc-tip-val-' + uid + '">' + (values[idx] === null ? 'N/A' : fmtFull(values[idx])) + '</span>';
    tip.style.opacity = '1';
    var tw = tip.offsetWidth, th = tip.offsetHeight, tl = r.left + p.x - tw / 2, tt = r.top + p.y - th - 12;
    if (tl < 4) tl = 4; if (tl + tw > window.innerWidth - 4) tl = window.innerWidth - tw - 4; if (tt < 4) tt = r.top + p.y + 14;
    tip.style.left = tl + 'px'; tip.style.top = tt + 'px';
  });
  hit.addEventListener('mouseleave', function() { cross.setAttribute('opacity', 0); hDots.forEach(function(h) { h.setAttribute('opacity', 0); }); hideTip(); });

  if (todayIdx >= 0 && !todayDone) { todayDone = true; scroller.scrollLeft = Math.max(0, X(todayIdx) - (padL + scroller.clientWidth) / 2); }
  else if (stickEnd) scrollToEnd(); else scroller.scrollLeft = prevRatio * (scroller.scrollWidth - scroller.clientWidth);
  updateEdges();
}

/* MSTR often lays out the container after the script runs → re-render on every size change */
/* ── Expand: move the card into a centered overlay (90 % of the window by default) ── */
var expanded = false, fitAll = EXPAND.fitDefault;
if (EXPAND.show && header) {
  var EXPAND_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';
  var CLOSE_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>';
  var expBtn = document.createElement('span'); expBtn.className = 'tlc-exp-' + uid; expBtn.title = 'Expand'; expBtn.innerHTML = EXPAND_SVG;
  /* Scroll / Fit all switch — visible only in the expanded view and only when data does not fit anyway */
  var seg = document.createElement('span'); seg.className = 'tlc-seg-' + uid;
  var segScroll = document.createElement('span'); segScroll.className = 'tlc-seg-opt-' + uid; segScroll.textContent = 'Scroll'; segScroll.title = 'Scroll through history, latest data on the right';
  var segFit = document.createElement('span'); segFit.className = 'tlc-seg-opt-' + uid; segFit.textContent = 'Fit all'; segFit.title = 'Compress all data to the window width';
  seg.appendChild(segScroll); seg.appendChild(segFit);
  var setFit = function(on) {
    fitAll = on; lastW = 0; hideTip();
    segFit.classList.toggle('tlc-act-' + uid, on); segScroll.classList.toggle('tlc-act-' + uid, !on);
    if (expanded) schedule();
  };
  segScroll.addEventListener('click', function(e) { e.stopPropagation(); if (fitAll) setFit(false); });
  segFit.addEventListener('click', function(e) { e.stopPropagation(); if (!fitAll) setFit(true); });
  seg.addEventListener('mousemove', function(e) { e.stopPropagation(); if (titleTip) titleTip.style.opacity = '0'; });
  setFit(fitAll);
  var hBtns = document.createElement('span'); hBtns.className = 'tlc-hbtns-' + uid;
  hBtns.style.marginLeft = hv ? '8px' : 'auto';  // far right; pushes itself right when the header value is hidden
  hBtns.appendChild(seg); hBtns.appendChild(expBtn);
  header.appendChild(hBtns);
  var backdrop = document.createElement('div'); backdrop.className = 'tlc-backdrop-' + uid;
  var modal = document.createElement('div'); modal.className = 'tlc-modal-' + uid;
  modal.style.width = EXPAND.size + 'vw'; modal.style.height = EXPAND.size + 'vh';
  backdrop.appendChild(modal);
  var setExpanded = function(on) {
    expanded = on; lastW = 0; hideTip(); if (titleTip) titleTip.style.opacity = '0';
    if (CONFIG.scrollEnable && n > EXPAND.visiblePoints) seg.classList.add('tlc-on-' + uid);
    if (on) { document.body.appendChild(backdrop); modal.appendChild(card); card.classList.add('tlc-big-' + uid); expBtn.innerHTML = CLOSE_SVG; expBtn.title = 'Close'; }
    else { rootEl.appendChild(card); if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop); card.classList.remove('tlc-big-' + uid); expBtn.innerHTML = EXPAND_SVG; expBtn.title = 'Expand'; }
    schedule();
  };
  expBtn.addEventListener('click', function(e) { e.stopPropagation(); setExpanded(!expanded); });
  expBtn.addEventListener('mousemove', function(e) { e.stopPropagation(); if (titleTip) titleTip.style.opacity = '0'; });
  backdrop.addEventListener('mousedown', function(e) { if (e.target === backdrop) setExpanded(false); });
  document.addEventListener('keydown', function(e) { if (expanded && (e.key === 'Escape' || e.keyCode === 27)) setExpanded(false); });
}

var rafId = 0;
function schedule() { if (dead) return; cancelAnimationFrame(rafId); rafId = requestAnimationFrame(render); }
var ro = null;
if (window.ResizeObserver) { ro = new ResizeObserver(schedule); ro.observe(body); } else window.addEventListener('resize', schedule);
schedule();
setTimeout(schedule, 300);
/* destroy — called before re-mounting with new data (grid changed after a selector change) */
return function() {
  dead = true; expanded = false; cancelAnimationFrame(rafId); if (ro) ro.disconnect();
  [card, tip, typeof titleTip !== 'undefined' ? titleTip : null, typeof backdrop !== 'undefined' ? backdrop : null].forEach(function(e) { if (e && e.parentNode) e.parentNode.removeChild(e); });
};
}  // end mount()

/* ── Load data, re-load when the source grid re-renders (page selector / filter change) ── */
var destroy = null, lastSig = null;
function load() {
  var data = CONFIG.dataSource === 'grid' ? readGrid() : readConcat();
  if (CONFIG.fillMissing !== 'none') {
    var f = periodFill(data.rawX, data.cols ? data.colVals : data.raws, CONFIG.fillMissing === 'gap' ? '' : '0');  // '' = no value
    data.rawX = f.rawX; if (data.cols) data.colVals = f.cols; else data.raws = f.cols;
    if (f.warn) data.warn = (data.warn ? data.warn + ' | ' : '') + f.warn;
  }
  var sig = JSON.stringify(data);
  if (sig === lastSig) return;  // nothing changed → keep the chart (and its scroll position)
  lastSig = sig;
  if (destroy) destroy();
  destroy = mount(data);
}
load();
if (CONFIG.dataSource === 'grid') mstrGridWatch(load, 'tlc-card-' + uid);
})();
<\/script>
</body>
</html>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 19. SEGMENTED BAR CARD
// ══════════════════════════════════════════════════════════════
{
  id: 'segmented-bar',
  name: 'Segmented Bar Card',
  hasPreview: true,
  description: 'One group from a grid (e.g. Netflix) as a headline value, its share of the grid Total and a stacked bar split by a second attribute (e.g. Day 0 / Days 1-4 / Days 5+). One grid can feed several cards — each card filters its own group.',
  effectDescription: 'Reads a grid with two attribute columns (group + bucket) and one metric. Keeps only the rows whose group column equals the filter value (empty filter = the whole grid), sums them into the headline value and shows that as a percentage of the grid Total row (detected by the text "Total", top or bottom). Below, a stacked bar with one segment per bucket (in the configured order, missing buckets = 0) and a legend with the bucket values. Segment colors are shades of the main color unless listed explicitly. Re-reads the grid when a page selector changes it.',
  groups: [
    { name: 'Basic', open: true, fields: [
      { key: 'title',          label: 'Title (empty = the filter value)', type: 'text', default: '' },
      { key: 'squareShow',     label: 'Show colored square before title', type: 'boolean', default: true },
      { key: 'mainColor',      label: 'Main color (square + first segment)', type: 'color', default: '#FF8C1A' },
      { key: 'valueDecimals',  label: 'Value decimal places',             type: 'number',  default: 0, min: 0, max: 4 },
      { key: 'helpId',         label: 'Help Overlay ID (leave empty to skip)', type: 'text', default: '' },
    ]},
    { name: 'Grid data', open: true, fields: [
      { key: 'gridName',       label: 'Grid: title (aria-label)',         type: 'text',    default: 'DS Options' },
      { key: 'groupColumn',    label: 'Filter column (header name; empty = first attribute column)', type: 'text', default: '' },
      { key: 'groupValue',     label: 'Filter value (e.g. Netflix; empty = whole grid)', type: 'text', default: 'Netflix' },
      { key: 'bucketColumn',   label: 'Segment column (header name; empty = last attribute column)', type: 'text', default: '' },
      { key: 'metricColumn',   label: 'Metric column (header name; empty = first metric)', type: 'text', default: 'Customers' },
      { key: 'totalLabel',     label: 'Total row text (detects the Total row, top or bottom)', type: 'text', default: 'Total' },
      { key: 'gridHide',       label: 'Grid: hide it (stays on the page as data source)', type: 'boolean', default: false },
    ]},
    { name: 'Segments', open: true, fields: [
      { key: 'buckets',        label: 'Segments in order, ";"-separated (empty = grid order; shown text, matching ignores dash type)', type: 'text', default: 'Day 0; Days 1–4; Days 5+' },
      { key: 'segmentColors',  label: 'Segment colors, ";"-separated (empty = shades of the main color)', type: 'text', default: '' },
      { key: 'shadeStep',      label: 'Shade step (0–0.5, how much darker each next segment is)', type: 'number', default: 0.35, min: 0, max: 0.5, step: 0.05 },
      { key: 'showZero',       label: 'Show segments with 0 in the legend', type: 'boolean', default: true },
      { key: 'legendShow',     label: 'Show legend under the bar',         type: 'boolean', default: true },
    ]},
    { name: 'Percentage', open: true, fields: [
      { key: 'pctBase',        label: 'Percentage of',                    type: 'select',  default: 'total', options: [{v:'total',l:'Grid Total row (fallback: sum of all rows)'},{v:'sum',l:'Sum of all grid rows'},{v:'none',l:'No percentage'}] },
      { key: 'pctDecimals',    label: 'Percent decimal places',           type: 'number',  default: 1, min: 0, max: 3 },
      { key: 'pctSuffix',      label: 'Text after the percentage',        type: 'text',    default: 'of options' },
    ]},
    { name: 'Layout', open: true, fields: [
      { key: 'titleFontSize',  label: 'Title font size (px)',             type: 'number',  default: 15, min: 8, max: 30 },
      { key: 'valueFontSize',  label: 'Value font size (px)',             type: 'number',  default: 34, min: 12, max: 80 },
      { key: 'pctFontSize',    label: 'Percentage font size (px)',        type: 'number',  default: 15, min: 8, max: 30 },
      { key: 'barHeight',      label: 'Bar height (px)',                  type: 'number',  default: 18, min: 2, max: 60 },
      { key: 'barRadius',      label: 'Bar corner radius (px)',           type: 'number',  default: 0, min: 0, max: 30 },
      { key: 'legendFontSize', label: 'Legend font size (px)',            type: 'number',  default: 13, min: 8, max: 24 },
    ]},
    { name: 'Colors', open: false, fields: [
      { key: 'titleColor',     label: 'Title color',                      type: 'color',   default: '#DEDEDE' },
      { key: 'valueColor',     label: 'Value color',                      type: 'color',   default: '#FFFFFF' },
      { key: 'pctColor',       label: 'Percentage color',                 type: 'color',   default: '#A0A0A0' },
      { key: 'legendColor',    label: 'Legend label color',               type: 'color',   default: '#CFCFCF' },
      { key: 'legendValueColor', label: 'Legend value color',             type: 'color',   default: '#FFFFFF' },
      { key: 'trackColor',     label: 'Bar track color (also the shading target)', type: 'color', default: '#2A2A2A' },
      { key: 'bgColor',        label: 'Background',                       type: 'color',   default: '#1C1C1C' },
      { key: 'bgTransparent',  label: 'Transparent background',           type: 'boolean', default: false },
      { key: 'borderShow',     label: 'Show border',                      type: 'boolean', default: true },
      { key: 'borderColor',    label: 'Border color',                     type: 'color',   default: '#2E2E2E' },
    ]},
  ],
  mstrVars: [],
  generateCode(c) {
    function list(s) { return String(s || '').split(';').map(function(x) { return x.trim(); }).filter(function(x) { return x.length > 0; }); }
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style id="style-INSTANCE">
/* ═══════════════════════════════════════════════════════════════
   SEGMENTED BAR CARD — MicroStrategy HTML Container
   Styles are scoped via INSTANCE placeholder (replaced at runtime).
   ═══════════════════════════════════════════════════════════════ */
.sbc-card-INSTANCE { position:absolute; top:5px; left:5px; right:5px; bottom:5px; box-sizing:border-box; border-radius:8px; padding:16px 22px; display:flex; flex-direction:column; justify-content:center; justify-content:safe center; overflow:hidden; font-family:Tahoma, Arial, sans-serif; color:#DEDEDE; }
.sbc-head-INSTANCE { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:6px 14px; min-width:0; }
.sbc-name-INSTANCE { display:flex; align-items:center; gap:10px; min-width:0; }
.sbc-sq-INSTANCE { width:11px; height:11px; border-radius:2px; flex-shrink:0; }
.sbc-title-INSTANCE { font-weight:bold; letter-spacing:3px; text-transform:uppercase; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.sbc-kpi-INSTANCE { display:flex; align-items:baseline; gap:10px; white-space:nowrap; flex-shrink:0; }
.sbc-val-INSTANCE { font-weight:bold; line-height:1; }
.sbc-bar-INSTANCE { display:flex; overflow:hidden; margin-top:16px; flex-shrink:0; }
.sbc-seg-INSTANCE { height:100%; flex-shrink:0; transition:width 0.4s ease; }
.sbc-legend-INSTANCE { display:grid; gap:4px 12px; margin-top:10px; }
.sbc-li-INSTANCE { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.sbc-lv-INSTANCE { font-weight:bold; margin-left:6px; }
</style>
</head>
<body>
<!-- Data: read from the grid named in CONFIG.gridName (no MSTR fields needed). Outside MSTR (configurator preview)
     a built-in sample grid is used instead. -->
<div id="sbc-root-INSTANCE"></div>
<script>
(function() {
/* ═══════════════════════════════════════════════════════════════
   CONFIGURATION — edit values below
   ═══════════════════════════════════════════════════════════════ */
var CONFIG = {
  /* [INPUT][DATA] grid source */
  gridName:       ${JSON.stringify(c.gridName)},     // grid title (aria-label)
  groupColumn:    ${JSON.stringify(c.groupColumn)},  // filter column (header name), '' = first attribute column
  groupValue:     ${JSON.stringify(c.groupValue)},   // keep rows with this value in the filter column, '' = whole grid
  bucketColumn:   ${JSON.stringify(c.bucketColumn)}, // segment column (header name), '' = last attribute column
  metricColumn:   ${JSON.stringify(c.metricColumn)}, // metric column (header name), '' = first metric
  totalLabel:     ${JSON.stringify(c.totalLabel)},   // text that marks the Total row (top or bottom)
  gridHide:       ${c.gridHide},                     // hide the grid visually (it stays rendered as data source)
  buckets:        ${JSON.stringify(list(c.buckets))},  // segment order + shown text ([] = grid order)
  segmentColors:  ${JSON.stringify(list(c.segmentColors))},  // [] = shades of mainColor
  shadeStep:      ${c.shadeStep},
  showZero:       ${c.showZero},
  legendShow:     ${c.legendShow},
  title:          ${JSON.stringify(c.title)},        // '' = the filter value
  squareShow:     ${c.squareShow},
  mainColor:      ${JSON.stringify(c.mainColor)},
  valueDecimals:  ${c.valueDecimals},
  pctBase:        ${JSON.stringify(c.pctBase)},      // 'total' = grid Total row | 'sum' = sum of all rows | 'none'
  pctDecimals:    ${c.pctDecimals},
  pctSuffix:      ${JSON.stringify(c.pctSuffix)},
  titleFontSize:  ${c.titleFontSize},
  valueFontSize:  ${c.valueFontSize},
  pctFontSize:    ${c.pctFontSize},
  barHeight:      ${c.barHeight},
  barRadius:      ${c.barRadius},
  legendFontSize: ${c.legendFontSize},
  titleColor:     ${JSON.stringify(c.titleColor)},
  valueColor:     ${JSON.stringify(c.valueColor)},
  pctColor:       ${JSON.stringify(c.pctColor)},
  legendColor:    ${JSON.stringify(c.legendColor)},
  legendValueColor: ${JSON.stringify(c.legendValueColor)},
  trackColor:     ${JSON.stringify(c.trackColor)},
  bgColor:        ${c.bgTransparent ? "'transparent'" : JSON.stringify(c.bgColor)},
  borderShow:     ${c.borderShow},
  borderColor:    ${JSON.stringify(c.borderColor)},
};
/* ═══════════════════════════════════════════════════════════════ */
var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
var styleEl = document.getElementById('style-INSTANCE');
if (styleEl) { styleEl.id = 'style-' + uid; styleEl.textContent = styleEl.textContent.split('INSTANCE').join(uid); }
var rootEl = document.getElementById('sbc-root-INSTANCE');
if (rootEl) rootEl.id = 'sbc-root-' + uid;

/* ── Data ─────────────────────────────────────────────────────── */
${NUM_JS}
function parseNum(s) {
  s = String(s || '').split(' ').join('').split(String.fromCharCode(160)).join('').split('%').join('');
  s = numNorm(s);
  return /^[-+]?([0-9]+([.][0-9]*)?|[.][0-9]+)$/.test(s) ? parseFloat(s) : NaN;
}
/* compare texts ignoring case, dash type (- – —) and spaces around dashes */
function norm(s) { return String(s || '').toLowerCase().replace(/[\\u2010-\\u2015\\u2212]/g, '-').replace(/\\s+/g, ' ').replace(/ ?- ?/g, '-').trim(); }
function fmt(x) { return isNaN(x) ? '\\u2014' : x.toLocaleString('en-US', { minimumFractionDigits: CONFIG.valueDecimals, maximumFractionDigits: CONFIG.valueDecimals }); }
${GRID_JS}
/* sample grid for the configurator preview (outside MSTR) — same shape as mstrGridRead() returns */
function previewGrid() {
  var d = [['Disney+', 'Day 0', 10], ['Disney+', 'Days 5+', 4], ['HBO', 'Day 0', 8], ['HBO', 'Days 5+', 4],
           ['Netflix', 'Day 0', 7], ['Netflix', 'Days 1-4', 2], ['Netflix', 'Days 5+', 2], [CONFIG.totalLabel, CONFIG.totalLabel, 32]];
  return { cols: [CONFIG.metricColumn || 'Customers'], attrCols: [CONFIG.groupColumn || 'Group', CONFIG.bucketColumn || 'Bucket'],
           rows: d.map(function(r) { return { label: r[1], attrs: [r[0], r[1]], vals: [String(r[2])] }; }), warn: '' };
}
function readData() {
  var g = window.mstrmojo ? mstrGridRead(CONFIG.gridName, true, CONFIG.gridHide) : previewGrid();
  if (!g) return { buckets: [], value: NaN, base: NaN, warn: 'Grid "' + CONFIG.gridName + '" not found on this page \\u2014 check its title' };
  var warns = g.warn ? [g.warn] : [], ac = g.attrCols || [], k;
  function attrIdx(name, dflt) {
    if (!name) return dflt;
    for (k = 0; k < ac.length; k++) if (norm(ac[k]) === norm(name)) return k;
    warns.push('Column "' + name + '" not in grid'); return -1;
  }
  var gi = attrIdx(CONFIG.groupColumn, 0), bi = attrIdx(CONFIG.bucketColumn, ac.length - 1);
  var mi = CONFIG.metricColumn ? mstrGridCol(g.cols, CONFIG.metricColumn) : 0;
  if (mi < 0) { warns.push('Metric "' + CONFIG.metricColumn + '" not in grid'); mi = 0; }
  if (!ac.length) warns.push('Grid has no attribute columns');
  var TOT = norm(CONFIG.totalLabel), grand = NaN, sumAll = 0, sums = {}, names = [], matched = 0;
  g.rows.forEach(function(r) {
    var n = parseNum(r.vals[mi]), at = r.attrs || [];
    var isTot = TOT && at.some(function(a) { return norm(a) === TOT; });
    if (isTot) { if (norm(at[0]) === TOT || isNaN(grand)) grand = n; return; }  /* grand total wins over subtotals */
    if (!isNaN(n)) sumAll += n;
    if (CONFIG.groupValue && (gi < 0 || norm(at[gi]) !== norm(CONFIG.groupValue))) return;
    matched++;
    var b = bi < 0 ? '' : (at[bi] || ''), key = norm(b);
    if (!(key in sums)) { sums[key] = 0; names.push(b); }
    if (!isNaN(n)) sums[key] += n;
  });
  if (CONFIG.groupValue && !matched) warns.push('No rows with "' + CONFIG.groupValue + '" in the grid');
  /* segments: configured order first (missing = 0), then any other bucket found in the grid */
  var buckets = [], used = {};
  CONFIG.buckets.forEach(function(name) { var key = norm(name); used[key] = 1; buckets.push({ label: name, num: sums[key] || 0 }); });
  names.forEach(function(name) { var key = norm(name); if (used[key]) return; if (CONFIG.buckets.length) warns.push('Segment "' + name + '" not in the list \\u2014 added at the end'); buckets.push({ label: name || '(empty)', num: sums[key] }); });
  var value = 0; buckets.forEach(function(b) { value += b.num; });
  var base = NaN;
  if (CONFIG.pctBase === 'total') { base = grand; if (isNaN(base)) { base = sumAll; warns.push('No "' + CONFIG.totalLabel + '" row in the grid \\u2014 percentage of the sum of all rows'); } }
  else if (CONFIG.pctBase === 'sum') base = sumAll;
  return { buckets: buckets, value: value, base: base, warn: warns.join('; ') };
}

function mount(data) {
/* ── DOM ──────────────────────────────────────────────────────── */
function hexRgb(hex) { var h = String(hex).replace('#', ''); if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2]; return [parseInt(h.slice(0,2),16), parseInt(h.slice(2,4),16), parseInt(h.slice(4,6),16)]; }
function mix(a, b, t) { var x = hexRgb(a), y = hexRgb(b); if (isNaN(x[0]) || isNaN(y[0])) return a; return 'rgb(' + x.map(function(v, i) { return Math.round(v * (1 - t) + y[i] * t); }).join(',') + ')'; }
function segColor(i) { return CONFIG.segmentColors[i] || mix(CONFIG.mainColor, CONFIG.trackColor, Math.min(0.85, i * CONFIG.shadeStep)); }
function div(cls, parent, tag) { var e = document.createElement(tag || 'div'); e.className = cls + '-' + uid; if (parent) parent.appendChild(e); return e; }

var card = div('sbc-card');
card.style.background = CONFIG.bgColor;
card.style.border = CONFIG.borderShow ? '1px solid ' + CONFIG.borderColor : 'none';
${c.helpId ? `card.setAttribute('data-help-id', ${JSON.stringify(c.helpId)});` : ''}

var head = div('sbc-head', card), name = div('sbc-name', head);
if (CONFIG.squareShow) { var sq = div('sbc-sq', name); sq.style.background = CONFIG.mainColor; }
var title = div('sbc-title', name, 'span');
title.textContent = CONFIG.title || CONFIG.groupValue || 'Total';
title.style.fontSize = CONFIG.titleFontSize + 'px'; title.style.color = CONFIG.titleColor;

var kpi = div('sbc-kpi', head);
var val = div('sbc-val', kpi, 'span'); val.textContent = fmt(data.value);
val.style.fontSize = CONFIG.valueFontSize + 'px'; val.style.color = CONFIG.valueColor;
if (CONFIG.pctBase !== 'none' && data.base > 0) {
  var pct = div('sbc-pct', kpi, 'span');
  pct.textContent = (data.value / data.base * 100).toFixed(CONFIG.pctDecimals) + '%' + (CONFIG.pctSuffix ? ' ' + CONFIG.pctSuffix : '');
  pct.style.fontSize = CONFIG.pctFontSize + 'px'; pct.style.color = CONFIG.pctColor;
}

var bar = div('sbc-bar', card);
bar.style.height = CONFIG.barHeight + 'px'; bar.style.borderRadius = CONFIG.barRadius + 'px'; bar.style.background = CONFIG.trackColor;
data.buckets.forEach(function(b, i) {
  if (!(b.num > 0) || !(data.value > 0)) return;
  var seg = div('sbc-seg', bar), share = b.num / data.value;
  seg.style.width = (share * 100) + '%'; seg.style.background = segColor(i);
  seg.title = b.label + ': ' + fmt(b.num) + ' (' + (share * 100).toFixed(CONFIG.pctDecimals) + '%)';
});

if (CONFIG.legendShow) {
  var shown = data.buckets.filter(function(b) { return CONFIG.showZero || b.num > 0; });
  var legend = div('sbc-legend', card);
  legend.style.gridTemplateColumns = 'repeat(' + Math.max(1, shown.length) + ', minmax(0, 1fr))';
  legend.style.fontSize = CONFIG.legendFontSize + 'px';
  shown.forEach(function(b) {
    var li = div('sbc-li', legend); li.style.color = CONFIG.legendColor;
    li.appendChild(document.createTextNode(b.label));
    var lv = div('sbc-lv', li, 'span'); lv.textContent = fmt(b.num); lv.style.color = CONFIG.legendValueColor;
  });
}
if (data.warn) {
  var warnEl = document.createElement('div'); warnEl.textContent = '\\u26A0'; warnEl.title = data.warn;
  warnEl.style.cssText = 'position:absolute;top:4px;right:6px;font-size:12px;line-height:1;color:#E5A04B;cursor:help;opacity:0.85;';
  card.appendChild(warnEl);
  if (window.console) console.warn('[Segmented Bar Card] ' + data.warn);
}
rootEl.appendChild(card);
return function() { if (card.parentNode) card.parentNode.removeChild(card); };
}  // end mount()

/* ── Load data, re-load when the source grid re-renders (page selector / filter change) ── */
var destroy = null, lastSig = null;
function load() {
  var data = readData(), sig = JSON.stringify(data);
  if (sig === lastSig) return;
  lastSig = sig;
  if (destroy) destroy();
  destroy = mount(data);
}
load();
if (window.mstrmojo) mstrGridWatch(load, 'sbc-card-' + uid);
})();
<\/script>
</body>
</html>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 20. STACKED SHARE CHART
// ══════════════════════════════════════════════════════════════
{
  id: 'stacked-share',
  name: 'Stacked Share Chart',
  hasPreview: true,
  description: '100% stacked columns: share of each option (e.g. Netflix / Disney+ / HBO Max / No option selected) in every period. Data from a grid on the page (page selectors work).',
  effectDescription: 'Reads a grid with a period column, an option column and one metric (one row per period + option). Each period is one column that always adds up to 100 %; hover shows shares and values. An option with no row in a period counts as 0. Dashed lines mark month ends (daily and weekly data). The note under the chart lists them and the share of one chosen option. Preview uses made-up data.',
  groups: [
    { name: 'Basic', open: true, fields: [
      { key: 'title',          label: 'Title',                            type: 'text',    default: 'Share of active tariffs' },
      { key: 'titleSuffix',    label: 'Text after the title; [[Interval]] = Day / Week / Month (from the data), empty = none', type: 'text', default: '[[Interval]]' },
      { key: 'legendShow',     label: 'Show legend',                      type: 'boolean', default: true },
      { key: 'pctDecimals',    label: 'Percent decimal places',           type: 'number',  default: 1, min: 0, max: 3 },
      { key: 'helpId',         label: 'Help Overlay ID (leave empty to skip)', type: 'text', default: '' },
    ]},
    { name: 'Grid data', open: true, fields: [
      { key: 'gridName',       label: 'Grid: title (aria-label)',         type: 'text',    default: 'DS Inventory Options' },
      { key: 'periodColumn',   label: 'Period column (header name; empty = first attribute column)', type: 'text', default: 'Period Label' },
      { key: 'optionColumn',   label: 'Option column (header name; empty = last attribute column)', type: 'text', default: 'Option' },
      { key: 'metricColumn',   label: 'Metric column (header name; empty = first metric)', type: 'text', default: 'Products' },
      { key: 'totalLabel',     label: 'Total row text (these rows are skipped)', type: 'text', default: 'Total' },
      { key: 'maxPeriods',     label: 'Show only the newest N periods (0 = all)', type: 'number', default: 0, min: 0, max: 2000 },
      { key: 'fillMissing',    label: 'Missing periods (between the first and last one)', type: 'select', default: 'none', options: [{v:'none',l:'Leave out (only periods in the data)'},{v:'gap',l:'Empty column'},{v:'prev',l:'Repeat the previous period'}] },
      { key: 'gridHide',       label: 'Grid: hide it (stays on the page as data source)', type: 'boolean', default: false },
    ]},
    { name: 'Options (top to bottom)', open: true, fields: [
      { key: 's1Name',         label: 'Option 1 — text in the grid',      type: 'text',    default: 'Netflix' },
      { key: 's1Color',        label: 'Option 1 — color',                 type: 'color',   default: '#FF8C2B' },
      { key: 's2Name',         label: 'Option 2 — text in the grid',      type: 'text',    default: 'Disney+' },
      { key: 's2Color',        label: 'Option 2 — color',                 type: 'color',   default: '#8B8BFF' },
      { key: 's3Name',         label: 'Option 3 — text in the grid',      type: 'text',    default: 'HBO Max' },
      { key: 's3Color',        label: 'Option 3 — color',                 type: 'color',   default: '#DAD52B' },
      { key: 's4Name',         label: 'Option 4 — text in the grid',      type: 'text',    default: 'No option selected' },
      { key: 's4Color',        label: 'Option 4 — color',                 type: 'color',   default: '#5C5C5C' },
      { key: 's5Name',         label: 'Option 5 — text in the grid',      type: 'text',    default: '' },
      { key: 's5Color',        label: 'Option 5 — color',                 type: 'color',   default: '#24DBC9' },
      { key: 's6Name',         label: 'Option 6 — text in the grid',      type: 'text',    default: '' },
      { key: 's6Color',        label: 'Option 6 — color',                 type: 'color',   default: '#E0157A' },
      { key: 'otherColors',    label: 'Colors of options not listed above, ";"-separated', type: 'text', default: '#3FA9D0; #9A8FC4; #4CAF7A; #C9796B' },
    ]},
    { name: 'Month ends & note', open: true, fields: [
      { key: 'monthLines',     label: 'Dashed line at month ends (daily and weekly data)', type: 'boolean', default: true },
      { key: 'noteLines',      label: 'Note about the lines; [[Periods]] = their labels, empty = none', type: 'text', default: 'Dashed lines = month-end snapshots ([[Periods]])' },
      { key: 'noteOption',     label: 'Share trend in the note: option (empty = none)', type: 'text', default: 'No option selected' },
      { key: 'noteShare',      label: 'Share trend text; [[Shares]] = first period → month ends (or last period)', type: 'text', default: 'No-option share: [[Shares]]' },
      { key: 'noteMax',        label: 'Month ends listed in the note at most (newest)', type: 'number', default: 6, min: 1, max: 24 },
    ]},
    { name: 'Layout', open: true, fields: [
      { key: 'barGap',         label: 'Gap between columns (px)',         type: 'number',  default: 3, min: 0, max: 20 },
      { key: 'yAxisShow',      label: 'Show Y-axis labels',               type: 'boolean', default: true },
      { key: 'lastBold',       label: 'Highlight the last period label',  type: 'boolean', default: true },
      { key: 'titleFontSize',  label: 'Title font size (px)',             type: 'number',  default: 13, min: 8, max: 24 },
      { key: 'legendFontSize', label: 'Legend font size (px)',            type: 'number',  default: 12, min: 8, max: 24 },
      { key: 'axisFontSize',   label: 'Axis font size (px)',              type: 'number',  default: 11, min: 7, max: 20 },
      { key: 'noteFontSize',   label: 'Note font size (px)',              type: 'number',  default: 12, min: 8, max: 20 },
    ]},
    { name: 'Colors', open: false, fields: [
      { key: 'titleColor',     label: 'Title color',                      type: 'color',   default: '#CFCFCF' },
      { key: 'suffixColor',    label: 'Text after the title: color',      type: 'color',   default: '#24DBC9' },
      { key: 'legendColor',    label: 'Legend color',                     type: 'color',   default: '#CFCFCF' },
      { key: 'axisColor',      label: 'Axis label color',                 type: 'color',   default: '#8F8F8F' },
      { key: 'lastColor',      label: 'Last period label color',          type: 'color',   default: '#FFFFFF' },
      { key: 'lineColor',      label: 'Dashed line color',                type: 'color',   default: '#FFFFFF' },
      { key: 'noteColor',      label: 'Note color',                       type: 'color',   default: '#8F8F8F' },
      { key: 'bgColor',        label: 'Background',                       type: 'color',   default: '#1C1C1C' },
      { key: 'bgTransparent',  label: 'Transparent background',           type: 'boolean', default: false },
      { key: 'borderShow',     label: 'Show border',                      type: 'boolean', default: true },
      { key: 'borderColor',    label: 'Border color',                     type: 'color',   default: '#2E2E2E' },
    ]},
  ],
  mstrVars: [],
  generateCode(c, v) {
    var J = JSON.stringify;
    var series = [1, 2, 3, 4, 5, 6].map(function(i) { return `  { name: ${J(c['s' + i + 'Name'])}, color: ${J(c['s' + i + 'Color'])} }`; }).join(',\n');
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style id="style-INSTANCE">
/* ═══════════════════════════════════════════════════════════════
   STACKED SHARE CHART — MicroStrategy HTML Container
   Styles are scoped via INSTANCE placeholder (replaced at runtime).
   ═══════════════════════════════════════════════════════════════ */
.ssc-card-INSTANCE { position:absolute; top:5px; left:5px; right:5px; bottom:5px; box-sizing:border-box; border-radius:8px; padding:14px 18px 12px; display:flex; flex-direction:column; overflow:hidden; font-family:Tahoma, Arial, sans-serif; }
.ssc-head-INSTANCE { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:4px 20px; flex-shrink:0; margin-bottom:10px; }
.ssc-title-INSTANCE { letter-spacing:1.6px; text-transform:uppercase; font-weight:bold; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; min-width:0; }
.ssc-legend-INSTANCE { display:flex; flex-wrap:wrap; gap:4px 16px; margin-left:auto; }
.ssc-item-INSTANCE { display:flex; align-items:center; gap:6px; white-space:nowrap; }
.ssc-sq-INSTANCE { width:10px; height:10px; flex-shrink:0; }
.ssc-body-INSTANCE { position:relative; flex:1; min-height:0; }
.ssc-body-INSTANCE svg { position:absolute; left:0; top:0; display:block; user-select:none; }
.ssc-note-INSTANCE { display:flex; flex-wrap:wrap; gap:2px 22px; flex-shrink:0; margin-top:8px; }
.ssc-empty-INSTANCE { position:absolute; top:0; left:0; right:0; bottom:0; display:flex; align-items:center; justify-content:center; font-size:12px; color:#8F8F8F; }
.ssc-tip-INSTANCE { position:fixed; z-index:99999; background:#151E2B; border:1px solid rgba(74,158,191,0.3); border-radius:5px; padding:7px 10px; font-family:Tahoma, Arial, sans-serif; font-size:11px; line-height:1.5; color:#DEDEDE; white-space:nowrap; pointer-events:none; display:none; }
.ssc-tip-INSTANCE td { padding:0 0 0 12px; text-align:right; }
.ssc-tip-INSTANCE td:first-child { padding:0; text-align:left; }
</style>
</head>
<body>
<!-- Data come from the grid named in CONFIG.gridName: period column, option column, one metric. -->
<div id="ssc-root-INSTANCE"></div>
<script>
(function() {
/* ═══════════════════════════════════════════════════════════════
   CONFIGURATION — edit values below
   ═══════════════════════════════════════════════════════════════ */
var CONFIG = {
  gridName:       ${J(c.gridName)},      // grid title (aria-label)
  periodColumn:   ${J(c.periodColumn)},  // header name, '' = first attribute column
  optionColumn:   ${J(c.optionColumn)},  // header name, '' = last attribute column
  metricColumn:   ${J(c.metricColumn)},  // header name, '' = first metric
  totalLabel:     ${J(c.totalLabel)},    // rows with this text are skipped
  maxPeriods:     ${c.maxPeriods},       // only the newest N periods, 0 = all
  fillMissing:    ${J(c.fillMissing)},   // 'none' | 'gap' | 'prev'
  gridHide:       ${c.gridHide},
  title:          ${J(c.title)},
  titleSuffix:    ${J(c.titleSuffix)},   // [[Interval]] = Day / Week / Month ...
  legendShow:     ${c.legendShow},
  pctDecimals:    ${c.pctDecimals},
  otherColors:    ${J(c.otherColors)},
  monthLines:     ${c.monthLines},
  noteLines:      ${J(c.noteLines)},     // [[Periods]] = labels of the month ends
  noteOption:     ${J(c.noteOption)},
  noteShare:      ${J(c.noteShare)},     // [[Shares]] = shares of noteOption
  noteMax:        ${c.noteMax},
  barGap:         ${c.barGap},
  yAxisShow:      ${c.yAxisShow},
  lastBold:       ${c.lastBold},
  titleFontSize:  ${c.titleFontSize},
  legendFontSize: ${c.legendFontSize},
  axisFontSize:   ${c.axisFontSize},
  noteFontSize:   ${c.noteFontSize},
  titleColor:     ${J(c.titleColor)},
  suffixColor:    ${J(c.suffixColor)},
  legendColor:    ${J(c.legendColor)},
  axisColor:      ${J(c.axisColor)},
  lastColor:      ${J(c.lastColor)},
  lineColor:      ${J(c.lineColor)},
  noteColor:      ${J(c.noteColor)},
  bgColor:        ${c.bgTransparent ? "'transparent'" : J(c.bgColor)},
  borderShow:     ${c.borderShow},
  borderColor:    ${J(c.borderColor)},
  series: [   // stacked from top to bottom; name = text in the grid
${series}
  ],
};
/* ═══════════════════════════════════════════════════════════════ */
var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
var styleEl = document.getElementById('style-INSTANCE');
if (styleEl) { styleEl.id = 'style-' + uid; styleEl.textContent = styleEl.textContent.split('INSTANCE').join(uid); }
var rootEl = document.getElementById('ssc-root-INSTANCE');
if (rootEl) rootEl.id = 'ssc-root-' + uid;

${GRID_JS}
${PERIOD_JS}
/* ── Data ─────────────────────────────────────────────────────── */
${NUM_JS}
function parseNum(s) {
  s = s.split(' ').join('').split(String.fromCharCode(160)).join('').split('%').join('');
  s = numNorm(s);
  return /^[-+]?([0-9]+([.][0-9]*)?|[.][0-9]+)$/.test(s) ? parseFloat(s) : NaN;
}
function norm(s) { return String(s).trim().toLowerCase(); }
/* configurator preview (no grid there): made-up daily data */
function previewRows() {
  var out = [], names = CONFIG.series.filter(function(s) { return s.name; }).map(function(s) { return s.name; });
  for (var d = 0; d < 62; d++) names.forEach(function(nm, i) {
    var last = i === names.length - 1, w = last ? 290 - d * 1.7 : [250, 300, 180, 120, 90][i % 5] + d * (i ? 0.4 : 0.9);
    out.push({ p: new Date(Date.UTC(2026, 9, 1 + d)).toISOString().slice(0, 10), o: nm, v: Math.round(w + Math.sin(d * 1.9 + i * 2) * 130 / (d + 2)) });
  });
  return out;
}
/* returns { labels: [], options: [{ name, color, vals: [] }], warn } */
function readData() {
  var g = mstrGridRead(CONFIG.gridName, true, CONFIG.gridHide), raw = [], warn = '';
  if (!g) {
    if (window.mstrmojo) return { labels: [], options: [], warn: 'Grid "' + CONFIG.gridName + '" not found on this page \\u2014 check its title' };
    raw = previewRows();
  } else if (!g.rows.length) return { labels: [], options: [], warn: g.warn };
  else {
    var pc = CONFIG.periodColumn ? mstrGridCol(g.attrCols, CONFIG.periodColumn) : 0;
    var oc = CONFIG.optionColumn ? mstrGridCol(g.attrCols, CONFIG.optionColumn) : g.attrCols.length - 1;
    var mc = CONFIG.metricColumn ? mstrGridCol(g.cols, CONFIG.metricColumn) : 0;
    var miss = [];
    if (pc < 0) miss.push(CONFIG.periodColumn); if (oc < 0) miss.push(CONFIG.optionColumn); if (mc < 0) miss.push(CONFIG.metricColumn);
    if (miss.length) return { labels: [], options: [], warn: 'Not in grid "' + CONFIG.gridName + '": ' + miss.join(', ') };
    var tot = norm(CONFIG.totalLabel), bad = 0;
    g.rows.forEach(function(r) {
      var p = r.attrs[pc] || '', o = r.attrs[oc] || '';
      if (!p || !o || (tot && (norm(p) === tot || norm(o) === tot))) return;
      var x = parseNum(r.vals[mc]);
      if (isNaN(x) || x < 0) { bad++; x = 0; }
      raw.push({ p: p, o: o, v: x });
    });
    if (bad) warn = bad + ' value(s) are not positive numbers \\u2014 counted as 0';
  }
  /* periods in time order when every label is a known period, otherwise in grid order */
  var labels = [], at = {}, opts = [], byName = {}, k;
  raw.forEach(function(r) { if (!at['_' + r.p]) { at['_' + r.p] = 1; labels.push(r.p); } });
  var ps = labels.map(function(l) { return { l: l, p: periodParse(l) }; });
  if (ps.length && ps.every(function(x) { return x.p && x.p.kind === ps[0].p.kind; })) labels = ps.sort(function(a, b) { return a.p.no - b.p.no; }).map(function(x) { return x.l; });
  labels.forEach(function(l, i) { at['_' + l] = i; });
  /* listed options first, then the others in grid order */
  CONFIG.series.forEach(function(s) { if (s.name && !byName['_' + norm(s.name)]) { var o = { name: s.name, color: s.color, vals: [], used: false }; byName['_' + norm(s.name)] = o; opts.push(o); } });
  var extra = CONFIG.otherColors.split(';').map(function(s) { return s.trim(); }).filter(Boolean), nx = 0;
  if (!extra.length) extra = ['#7F8C9B'];
  raw.forEach(function(r) {
    var key = '_' + norm(r.o), o = byName[key];
    if (!o) { o = byName[key] = { name: r.o, color: extra[nx++ % extra.length], vals: [] }; opts.push(o); }
    o.used = true;
    var i = at['_' + r.p]; o.vals[i] = (o.vals[i] || 0) + r.v;
  });
  opts = opts.filter(function(o) { return o.used; });
  opts.forEach(function(o) { for (k = 0; k < labels.length; k++) o.vals[k] = o.vals[k] || 0; });
  if (CONFIG.fillMissing !== 'none' && labels.length > 1) {
    var f = periodFill(labels, opts.map(function(o) { return o.vals; }), null);
    if (f.warn) warn = warn || f.warn;
    labels = f.rawX;
    opts.forEach(function(o, q) {
      o.vals = f.cols[q];
      for (k = 0; k < o.vals.length; k++) if (o.vals[k] === null) o.vals[k] = CONFIG.fillMissing === 'prev' ? o.vals[k - 1] : 0;
    });
  }
  if (CONFIG.maxPeriods > 0 && labels.length > CONFIG.maxPeriods) {
    labels = labels.slice(-CONFIG.maxPeriods);
    opts.forEach(function(o) { o.vals = o.vals.slice(-CONFIG.maxPeriods); });
  }
  return { labels: labels, options: opts, warn: warn };
}

function mount(data) {
var n = data.labels.length, opts = data.options;
var totals = data.labels.map(function(l, i) { return opts.reduce(function(a, o) { return a + o.vals[i]; }, 0); });
function pct(o, i) { return totals[i] > 0 ? (o.vals[i] / totals[i] * 100).toFixed(CONFIG.pctDecimals) + '%' : 'N/A'; }
var ps = data.labels.map(periodParse), kind = n && ps.every(function(p) { return p && p.kind === ps[0].kind; }) ? ps[0].kind : '';

/* month of a period; weeks belong to the month of their Thursday (ISO) */
function monthOf(no) {
  var dt = new Date(kind === 'w' ? Date.UTC(1970, 0, 8) + no * 7 * 86400000 : no * 86400000);
  return dt.getUTCFullYear() * 12 + dt.getUTCMonth();
}
/* month ends = last period shown of each month; the newest period only when it really ends its month */
var snaps = [];
if (CONFIG.monthLines && (kind === 'd' || kind === 'w')) ps.forEach(function(p, i) {
  if (monthOf(p.no) !== monthOf(i + 1 < n ? ps[i + 1].no : p.no + 1)) snaps.push(i);
});

/* ── DOM ──────────────────────────────────────────────────────── */
function div(cls, parent, tag) { var e = document.createElement(tag || 'div'); e.className = cls + '-' + uid; if (parent) parent.appendChild(e); return e; }
var card = div('ssc-card');
card.style.background = CONFIG.bgColor;
card.style.border = CONFIG.borderShow ? '1px solid ' + CONFIG.borderColor : 'none';
${c.helpId ? `card.setAttribute('data-help-id', ${J(c.helpId)});` : ''}

var suffix = CONFIG.titleSuffix.split('[[Interval]]').join({ d: 'Day', w: 'Week', m: 'Month', q: 'Quarter', y: 'Year' }[kind] || '').trim();
var head = div('ssc-head', card);
if (CONFIG.title || suffix) {
  var title = div('ssc-title', head); title.style.fontSize = CONFIG.titleFontSize + 'px'; title.style.color = CONFIG.titleColor;
  title.textContent = CONFIG.title;
  if (suffix) { var sf = document.createElement('span'); sf.style.color = CONFIG.suffixColor; sf.textContent = (CONFIG.title ? ' \\u00B7 ' : '') + suffix; title.appendChild(sf); }
}
if (CONFIG.legendShow) {
  var legend = div('ssc-legend', head); legend.style.fontSize = CONFIG.legendFontSize + 'px'; legend.style.color = CONFIG.legendColor;
  opts.forEach(function(o) {
    var it = div('ssc-item', legend), sq = div('ssc-sq', it, 'span'); sq.style.background = o.color;
    it.appendChild(document.createTextNode(o.name));
  });
}
var body = div('ssc-body', card);

if (n) {
  var listed = snaps.slice(-CONFIG.noteMax), parts = [];
  if (CONFIG.noteLines && listed.length) parts.push(CONFIG.noteLines.split('[[Periods]]').join(listed.map(function(i) { return data.labels[i]; }).join(' \\u00B7 ')));
  var no = CONFIG.noteOption ? opts.filter(function(o) { return norm(o.name) === norm(CONFIG.noteOption); })[0] : null;
  if (no && CONFIG.noteShare) {
    var idx = listed.length ? listed.slice() : [n - 1];
    if (idx[0] !== 0) idx.unshift(0);
    parts.push(CONFIG.noteShare.split('[[Shares]]').join(idx.map(function(i) { return pct(no, i); }).join(' \\u2192 ')));
  }
  if (parts.length) {
    var note = div('ssc-note', card); note.style.fontSize = CONFIG.noteFontSize + 'px'; note.style.color = CONFIG.noteColor;
    parts.forEach(function(t) { var s = document.createElement('span'); s.textContent = t; note.appendChild(s); });
  }
} else { var em = div('ssc-empty', body); em.textContent = data.warn || 'No data'; }

if (data.warn) {
  var warnEl = document.createElement('div'); warnEl.textContent = '\\u26A0'; warnEl.title = data.warn;
  warnEl.style.cssText = 'position:absolute;top:4px;right:6px;font-size:12px;line-height:1;color:#E5A04B;cursor:help;opacity:0.85;';
  card.appendChild(warnEl);
  if (window.console) console.warn('[Stacked Share Chart] ' + data.warn);
}
rootEl.appendChild(card);

/* ── Chart ────────────────────────────────────────────────────── */
var NS = 'http://www.w3.org/2000/svg', svg = null, geo = null, hoverEl = null;
function mk(tag, at, parent) { var e = document.createElementNS(NS, tag); for (var a in at) e.setAttribute(a, at[a]); parent.appendChild(e); return e; }
function text(str, x, y, anchor, color, bold) {
  var t = mk('text', { x: x, y: y, 'text-anchor': anchor, fill: color, 'font-size': CONFIG.axisFontSize, 'font-family': 'Tahoma, Arial, sans-serif' }, svg);
  if (bold) t.setAttribute('font-weight', 'bold');
  t.textContent = str; return t;
}
function draw() {
  var W = body.clientWidth, H = body.clientHeight, fs = CONFIG.axisFontSize;
  if (svg) { body.removeChild(svg); svg = null; }
  hideTip();
  if (!n || W < 40 || H < 40) return;
  svg = mk('svg', { width: W, height: H }, body);
  var L = CONFIG.yAxisShow ? Math.round(fs * 3.4) : 0, top = Math.ceil(fs / 2), bot = H - fs - 12, PH = bot - top, PW = W - L;
  if (CONFIG.yAxisShow) [0, 25, 50, 75, 100].forEach(function(v) { if (PH > fs * 7 || v % 50 === 0) text(v + '%', L - 9, bot - PH * v / 100 + fs * 0.36, 'end', CONFIG.axisColor); });
  var slot = PW / n, gap = Math.min(CONFIG.barGap, slot * 0.25);
  geo = { L: L, top: top, PH: PH, slot: slot, gap: gap };
  for (var i = 0; i < n; i++) {
    if (!(totals[i] > 0)) continue;
    var cum = 0;
    opts.forEach(function(o) {
      var h = o.vals[i] / totals[i] * PH;
      if (h > 0) mk('rect', { x: L + i * slot + gap / 2, y: top + cum, width: Math.max(0.5, slot - gap), height: h, fill: o.color }, svg);
      cum += h;
    });
  }
  hoverEl = mk('rect', { x: 0, y: top, width: Math.max(0.5, slot - gap), height: PH, fill: '#FFFFFF', 'fill-opacity': 0.16, visibility: 'hidden' }, svg);
  snaps.forEach(function(i) {
    var x = Math.min(W - 1, L + (i + 1) * slot);
    mk('line', { x1: x, x2: x, y1: top, y2: bot, stroke: '#000000', 'stroke-opacity': 0.55, 'stroke-width': 3 }, svg);
    mk('line', { x1: x, x2: x, y1: top, y2: bot, stroke: CONFIG.lineColor, 'stroke-width': 1.5, 'stroke-dasharray': '4 3' }, svg);
  });
  /* X labels: most important first, a label that would touch another one is left out */
  var order = [n - 1, 0], taken = [], j;
  if (kind === 'd' && n > 31) {
    order = order.concat(snaps);
    ps.forEach(function(p, q) { if (data.labels[q].slice(-2) === '15') order.push(q); });
  } else {
    var lw = text(data.labels[n - 1], 0, -50, 'start', '#000', true), step = Math.max(1, Math.ceil((lw.getComputedTextLength() + 18) / slot));
    svg.removeChild(lw);
    for (j = n - 1; j >= 0; j -= step) order.push(j);
  }
  var done = {};
  order.forEach(function(q) {
    if (done[q]) return; done[q] = 1;
    var last = q === n - 1 && CONFIG.lastBold, t = text(data.labels[q], 0, H - 4, 'start', last ? CONFIG.lastColor : CONFIG.axisColor, last);
    var w = t.getComputedTextLength(), x = Math.max(0, Math.min(W - w, L + (q + 0.5) * slot - w / 2));
    if (taken.some(function(z) { return x < z[1] + 12 && x + w > z[0] - 12; })) { svg.removeChild(t); return; }
    taken.push([x, x + w]); t.setAttribute('x', x);
  });
}

/* ── Hover ────────────────────────────────────────────────────── */
var tip = div('ssc-tip', document.body), tipAt = -1;
function hideTip() { tipAt = -1; tip.style.display = 'none'; if (hoverEl) hoverEl.setAttribute('visibility', 'hidden'); }
function cell(tr, str, color, bold) { var td = document.createElement('td'); td.textContent = str; if (color) td.style.color = color; if (bold) td.style.fontWeight = 'bold'; tr.appendChild(td); return td; }
function fillTip(i) {
  tip.textContent = '';
  var h = document.createElement('div'); h.textContent = data.labels[i]; h.style.cssText = 'font-weight:bold;color:#FFFFFF;margin-bottom:3px;'; tip.appendChild(h);
  var tb = document.createElement('table'); tb.style.borderCollapse = 'collapse'; tip.appendChild(tb);
  opts.forEach(function(o) {
    var tr = tb.insertRow(), td = cell(tr, '');
    var sq = div('ssc-sq', td, 'span'); sq.style.cssText = 'display:inline-block;margin-right:6px;background:' + o.color;
    td.appendChild(document.createTextNode(o.name));
    cell(tr, pct(o, i), '#FFFFFF', true); cell(tr, o.vals[i].toLocaleString('en-US'), '#8A9BB0');
  });
  var tt = tb.insertRow(); cell(tt, 'Total', '#8A9BB0'); cell(tt, ''); cell(tt, totals[i].toLocaleString('en-US'), '#8A9BB0');
}
body.addEventListener('mousemove', function(e) {
  if (!svg || !geo) return;
  var r = svg.getBoundingClientRect(), i = Math.floor((e.clientX - r.left - geo.L) / geo.slot), y = e.clientY - r.top;
  if (i < 0 || i >= n || y < geo.top || y > geo.top + geo.PH) { hideTip(); return; }
  if (i !== tipAt) {
    tipAt = i; fillTip(i); tip.style.display = 'block';
    hoverEl.setAttribute('x', geo.L + i * geo.slot + geo.gap / 2); hoverEl.setAttribute('visibility', 'visible');
  }
  var tw = tip.offsetWidth, th = tip.offsetHeight, x = e.clientX + 14, ty = e.clientY - th / 2;
  if (x + tw > window.innerWidth - 4) x = e.clientX - tw - 14;
  tip.style.left = Math.max(4, x) + 'px';
  tip.style.top = Math.max(4, Math.min(window.innerHeight - th - 4, ty)) + 'px';
});
body.addEventListener('mouseleave', hideTip);

var ro = null;
if (window.ResizeObserver) { ro = new ResizeObserver(function() { requestAnimationFrame(draw); }); ro.observe(body); }
else window.addEventListener('resize', draw);
draw();
return function() {
  if (ro) ro.disconnect(); else window.removeEventListener('resize', draw);
  if (tip.parentNode) tip.parentNode.removeChild(tip);
  if (card.parentNode) card.parentNode.removeChild(card);
};
}  // end mount()

/* ── Load data, re-load when the source grid re-renders (page selector / filter change) ── */
var destroy = null, lastSig = null;
function load() {
  var data = readData(), sig = JSON.stringify(data);
  if (sig === lastSig) return;
  lastSig = sig;
  if (destroy) destroy();
  destroy = mount(data);
}
load();
if (window.mstrmojo) mstrGridWatch(load, 'ssc-card-' + uid);
})();
<\/script>
</body>
</html>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 21. GRID TABLE
// ══════════════════════════════════════════════════════════════
{
  id: 'grid-table',
  name: 'Grid Table',
  hasPreview: true,
  description: 'Restyled copy of a grid on the page: group values stay visible while scrolling, percent of the nearest Total with an Excel-like bar, attribute chips that drive the page\'s Attribute/Metric selector, expand to 90 % of the window. Works for row grids and pivots (attributes in columns).',
  effectDescription: 'Reads the grid named in "Grid data" (it is hidden and stays on the page as the data source) and draws it again: header stays on top, merged group cells keep their value visible while you scroll through the group, Total rows are gray. For chosen metrics each value shows its share of the nearest Total above it (same metric, same column) as a small percent and a bar behind the number; the grand Total has none. Pink chips above the table switch attributes on/off by clicking the page\'s own Attribute/Metric selector, so MicroStrategy recalculates the data. Preview uses made-up data.',
  groups: [
    { name: 'Basic', open: true, fields: [
      { key: 'title',          label: 'Title (empty = none)',              type: 'text',    default: '' },
      { key: 'previewLayout',  label: 'Preview data (configurator only)',  type: 'select',  default: 'rows', options: [{v:'rows',l:'Attributes in rows (hierarchy)'},{v:'pivot',l:'Pivot (attributes in columns)'}] },
      { key: 'helpId',         label: 'Help Overlay ID (leave empty to skip)', type: 'text', default: '' },
    ]},
    { name: 'Grid data', open: true, fields: [
      { key: 'gridName',       label: 'Grid: title (aria-label)',          type: 'text',    default: 'Visualization 1' },
      { key: 'gridHide',       label: 'Grid: hide it (stays on the page as data source)', type: 'boolean', default: true },
      { key: 'totalLabel',     label: 'Total row text (";"-separated)',    type: 'text',    default: 'Total' },
      { key: 'totalOnce',      label: 'Total only once: attributes with Totals (";"-separated). When several of them are in the grid, only the Total of the highest one is shown', type: 'text', default: '' },
      { key: 'headerRows',     label: 'Header rows (0 = detect)',          type: 'number',  default: 0, min: 0, max: 10 },
      { key: 'attrCols',       label: 'Attribute columns on the left (0 = detect)', type: 'number', default: 0, min: 0, max: 30 },
    ]},
    { name: 'Attribute chips', open: true, fields: [
      { key: 'chipsShow',      label: 'Show chips above the table',        type: 'boolean', default: true },
      { key: 'selectorName',   label: 'Selector: title (aria-label; empty = find by attribute names)', type: 'text', default: '' },
      { key: 'chipItems',      label: 'Chips (";"-separated; empty = items of the selector)', type: 'text', default: '' },
      { key: 'selectorHide',   label: 'Hide the page\'s selector (chips replace it)', type: 'boolean', default: false },
      { key: 'chipOnBg',       label: 'Chip ON: background',               type: 'color',   default: '#E20074' },
      { key: 'chipOnColor',    label: 'Chip ON: text',                     type: 'color',   default: '#FFFFFF' },
      { key: 'chipOffBg',      label: 'Chip OFF: background',              type: 'color',   default: '#262626' },
      { key: 'chipOffColor',   label: 'Chip OFF: text',                    type: 'color',   default: '#9A9A9A' },
      { key: 'chipFontSize',   label: 'Chip font size (px)',               type: 'number',  default: 13, min: 8, max: 20 },
    ]},
    { name: 'Percent & bar', open: true, fields: [
      { key: 'pctColumns',     label: 'Metrics with percent (header names, ";"-separated; * = all)', type: 'text', default: 'Tariffs; Products' },
      { key: 'pctShow',        label: 'Show percent after the value',      type: 'boolean', default: true },
      { key: 'pctDecimals',    label: 'Percent decimal places',            type: 'number',  default: 1, min: 0, max: 3 },
      { key: 'pctColor',       label: 'Percent color',                     type: 'color',   default: '#8F8F8F' },
      { key: 'ratioColumns',   label: 'Percent of another column in the same row ("Column = base column (options)", ";"-separated). Only on Total rows unless "all rows" (a grid without Total rows shows it on every row); "line" = thin line under the value instead of the bar; "popup" = only in the hover summary', type: 'text', default: 'With Options = Tariffs (line); Day 0 = With Options (popup); Days 1-4 = With Options (popup); Days 5+ = With Options (popup)' },
      { key: 'lineOpacity',    label: 'Thin line opacity (%)',             type: 'number',  default: 70, min: 5, max: 100 },
      { key: 'barShow',        label: 'Show bar behind the value (like Excel data bars)', type: 'boolean', default: true },
      { key: 'barColor',       label: 'Bar color',                         type: 'color',   default: '#E20074' },
      { key: 'barOpacity',     label: 'Bar opacity (%)',                   type: 'number',  default: 45, min: 5, max: 100 },
    ]},
    { name: 'Header', open: false, fields: [
      { key: 'headerLine',     label: 'Pink line',                         type: 'select',  default: 'last', options: [{v:'last',l:'Only under the last header row'},{v:'all',l:'Under every header row'},{v:'none',l:'None'}] },
      { key: 'lineColor',      label: 'Line color',                        type: 'color',   default: '#E20074' },
      { key: 'headerColor',    label: 'Header text color',                 type: 'color',   default: '#FFFFFF' },
      { key: 'headerBg',       label: 'Header background',                 type: 'color',   default: '#1C1C1C' },
    ]},
    { name: 'Sorting & position', open: false, fields: [
      { key: 'sortShow',       label: 'Click a column header to sort',     type: 'boolean', default: true },
      { key: 'sortColumn',     label: 'Sorted by default: column (header name; empty = as the grid is)', type: 'text', default: 'Period Label' },
      { key: 'sortDir',        label: 'Default sort order',                type: 'select',  default: 'desc', options: [{v:'desc',l:'Descending (newest first)'},{v:'asc',l:'Ascending'}] },
      { key: 'todayCenter',    label: 'After loading, scroll so that today is in the middle', type: 'boolean', default: true },
      { key: 'todayColumn',    label: 'Today: column with the periods (header name; days, weeks, months, quarters or years)', type: 'text', default: 'Period Label' },
    ]},
    { name: 'Rows', open: false, fields: [
      { key: 'fontSize',       label: 'Font size (px)',                    type: 'number',  default: 12, min: 8, max: 20 },
      { key: 'rowHeight',      label: 'Row height (px)',                   type: 'number',  default: 34, min: 18, max: 60 },
      { key: 'stickyGroups',   label: 'Group values stay visible while scrolling', type: 'boolean', default: true },
      { key: 'freezeCols',     label: 'Label columns stay visible while scrolling right', type: 'boolean', default: true },
      { key: 'textColor',     label: 'Text color',                        type: 'color',   default: '#E6E6E6' },
      { key: 'totalBg',        label: 'Total row background',              type: 'color',   default: '#3A3E42' },
      { key: 'totalColor',     label: 'Total row text color',              type: 'color',   default: '#FFFFFF' },
      { key: 'rowLineColor',   label: 'Row line color',                    type: 'color',   default: '#3A3A3A' },
    ]},
    { name: 'Expand', open: false, fields: [
      { key: 'expandShow',     label: 'Show expand button (⤢)',            type: 'boolean', default: true },
      { key: 'expandSize',     label: 'Expanded size (% of window)',       type: 'number',  default: 90, min: 50, max: 100 },
    ]},
    { name: 'Download', open: false, fields: [
      { key: 'dlShow',         label: 'Show download button (data as Excel .xlsx)', type: 'boolean', default: true },
      { key: 'dlName',         label: 'File name (empty = title or grid name; the date is added)', type: 'text', default: '' },
    ]},
    { name: 'Hover summary', open: false, fields: [
      { key: 'tipShow',        label: 'Show a summary when the mouse is over a number', type: 'boolean', default: true },
      { key: 'tipMax',         label: 'Breakdown: most rows listed',       type: 'number',  default: 12, min: 3, max: 50 },
      { key: 'tipBg',          label: 'Background',                        type: 'color',   default: '#2A2D31' },
      { key: 'tipColor',       label: 'Text color',                        type: 'color',   default: '#E6E6E6' },
    ]},
    { name: 'Diagnostics', open: false, fields: [
      { key: 'debugShow',      label: 'Show diagnostics panel in the card (what was found in the grid and selector; Copy and send the text)', type: 'boolean', default: false },
    ]},
    { name: 'Card', open: false, fields: [
      { key: 'titleColor',     label: 'Title color',                       type: 'color',   default: '#CFCFCF' },
      { key: 'bgColor',        label: 'Background',                        type: 'color',   default: '#1C1C1C' },
      { key: 'bgTransparent',  label: 'Transparent background',            type: 'boolean', default: false },
      { key: 'borderShow',     label: 'Show border',                       type: 'boolean', default: true },
      { key: 'borderColor',    label: 'Border color',                      type: 'color',   default: '#2E2E2E' },
      { key: 'scrollColor',    label: 'Scrollbar color',                   type: 'color',   default: '#4A4F55' },
    ]},
  ],
  mstrVars: [],
  generateCode(c, v) {
    var J = JSON.stringify;
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style id="style-INSTANCE">
/* ═══════════════════════════════════════════════════════════════
   GRID TABLE — MicroStrategy HTML Container
   Styles are scoped via INSTANCE placeholder (replaced at runtime).
   ═══════════════════════════════════════════════════════════════ */
.gt-card-INSTANCE { position:absolute; top:5px; left:5px; right:5px; bottom:5px; box-sizing:border-box; border-radius:8px; padding:10px 12px; display:flex; flex-direction:column; overflow:hidden; font-family:Tahoma, Arial, sans-serif; }
.gt-head-INSTANCE { display:flex; align-items:center; gap:10px; flex-shrink:0; margin-bottom:8px; min-height:20px; }
.gt-title-INSTANCE { letter-spacing:1.6px; text-transform:uppercase; font-weight:bold; font-size:13px; white-space:nowrap; flex-shrink:0; }
.gt-chips-INSTANCE { display:flex; flex:1; gap:2px; min-width:0; }
.gt-chip-INSTANCE { flex:1 1 0; min-width:0; text-align:center; padding:6px 8px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; cursor:pointer; user-select:none; transition:background 0.15s ease, color 0.15s ease, opacity 0.15s ease; }
.gt-chip-INSTANCE:hover { filter:brightness(1.15); }
.gt-wait-INSTANCE { opacity:0.5; cursor:progress; }
.gt-sp-INSTANCE { flex:1; }
.gt-warn-INSTANCE { font-size:12px; line-height:1; color:#E5A04B; cursor:help; opacity:0.85; flex-shrink:0; }
.gt-load-INSTANCE { display:inline-flex; align-items:center; gap:6px; flex-shrink:0; font-size:11px; color:#919FB4; white-space:nowrap; }
.gt-spin-INSTANCE { width:12px; height:12px; box-sizing:border-box; border:2px solid rgba(145,159,180,0.3); border-top-color:#E20074; border-radius:50%; animation:gt-spin-INSTANCE 0.8s linear infinite; }
@keyframes gt-spin-INSTANCE { to { transform:rotate(360deg); } }
.gt-exp-INSTANCE { display:inline-flex; align-items:center; justify-content:center; flex-shrink:0; width:20px; height:20px; border-radius:4px; color:#919FB4; cursor:pointer; transition:color 0.15s ease, background 0.15s ease; }
.gt-exp-INSTANCE:hover { color:#FFFFFF; background:rgba(145,159,180,0.18); }
.gt-scroll-INSTANCE { position:relative; flex:1; min-height:0; overflow:auto; scrollbar-width:thin; scrollbar-color:${c.scrollColor} transparent; }
.gt-scroll-INSTANCE::-webkit-scrollbar { width:8px; height:8px; }
.gt-scroll-INSTANCE::-webkit-scrollbar-track, .gt-scroll-INSTANCE::-webkit-scrollbar-corner { background:transparent; }
.gt-scroll-INSTANCE::-webkit-scrollbar-thumb { background:${c.scrollColor}; border-radius:4px; }
.gt-empty-INSTANCE { position:absolute; top:0; left:0; right:0; bottom:0; display:flex; align-items:center; justify-content:center; font-size:12px; color:#8F8F8F; text-align:center; padding:0 20px; }
.gt-tbl-INSTANCE { border-collapse:separate; border-spacing:0; min-width:100%; }
.gt-tbl-INSTANCE th { position:sticky; top:0; z-index:2; font-weight:bold; text-align:left; padding:9px 14px 8px; white-space:nowrap; vertical-align:bottom; }
.gt-tbl-INSTANCE th.gt-r-INSTANCE { text-align:right; }
.gt-sort-INSTANCE { cursor:pointer; user-select:none; }
.gt-sort-INSTANCE:hover { filter:brightness(1.3); }
.gt-arr-INSTANCE { margin-left:5px; font-size:0.75em; opacity:0.9; }
.gt-tbl-INSTANCE td { padding:0 14px; white-space:nowrap; vertical-align:middle; }
.gt-tbl-INSTANCE td.gt-grp-INSTANCE { vertical-align:top; }
.gt-stick-INSTANCE { position:sticky; }
.gt-tbl-INSTANCE td.gt-fz-INSTANCE { position:sticky; z-index:1; }
.gt-tbl-INSTANCE th.gt-fz-INSTANCE { z-index:3; }
.gt-tbl-INSTANCE .gt-fzl-INSTANCE { box-shadow:6px 0 6px -4px rgba(0,0,0,0.55); }
.gt-tbl-INSTANCE td.gt-v-INSTANCE { text-align:right; }
.gt-tbl-INSTANCE tr:hover > td:not(.gt-grp-INSTANCE) { background-image:linear-gradient(rgba(255,255,255,0.05), rgba(255,255,255,0.05)); }
.gt-tot-INSTANCE { font-weight:bold; }
.gt-vc-INSTANCE { position:relative; display:flex; justify-content:flex-end; align-items:center; gap:8px; }
.gt-bar-INSTANCE { position:absolute; left:0; top:5px; bottom:5px; border-radius:2px; pointer-events:none; }
.gt-line-INSTANCE { position:absolute; left:0; bottom:3px; height:2px; border-radius:1px; pointer-events:none; }
.gt-n-INSTANCE, .gt-p-INSTANCE { position:relative; }
.gt-p-INSTANCE { min-width:3.4em; text-align:right; font-size:0.88em; font-weight:normal; }
.gt-tip-INSTANCE { position:fixed; z-index:100000; display:none; pointer-events:none; max-width:380px; padding:9px 11px; border-radius:6px; box-shadow:0 6px 20px rgba(0,0,0,0.5); font:12px/1.5 Tahoma, Arial, sans-serif; }
.gt-tip-INSTANCE .t-head { font-weight:bold; margin-bottom:5px; }
.gt-tip-INSTANCE .t-sec { margin:7px 0 3px; padding-top:6px; font-size:10px; letter-spacing:0.8px; text-transform:uppercase; opacity:0.6; }
.gt-tip-INSTANCE table { border-collapse:collapse; width:100%; }
.gt-tip-INSTANCE td { padding:1px 0; white-space:nowrap; }
.gt-tip-INSTANCE td + td { padding-left:12px; text-align:right; }
.gt-tip-INSTANCE td.t-of { text-align:left; opacity:0.65; font-size:0.92em; }
.gt-tip-INSTANCE tr.t-me td { font-weight:bold; }
.gt-tip-INSTANCE tr.t-sum td { opacity:0.75; }
.gt-tip-INSTANCE .t-bar { display:inline-block; height:6px; border-radius:1px; vertical-align:middle; }
.gt-backdrop-INSTANCE { position:fixed; top:0; left:0; right:0; bottom:0; z-index:9000; background:rgba(0,0,0,0.6); display:flex; align-items:center; justify-content:center; animation:gt-fadein-INSTANCE 0.18s ease-out; }
.gt-modal-INSTANCE { position:relative; max-width:calc(100vw - 16px); max-height:calc(100vh - 16px); border-radius:10px; box-shadow:0 12px 48px rgba(0,0,0,0.6); }
@keyframes gt-fadein-INSTANCE { from { opacity:0; } to { opacity:1; } }
.gt-big-INSTANCE { top:0; left:0; right:0; bottom:0; padding:14px 18px; }
.gt-dbg-INSTANCE { flex-shrink:0; height:38%; min-height:90px; margin-top:8px; display:flex; flex-direction:column; gap:4px; font:10px Consolas, monospace; color:#9FDFCF; }
.gt-dbg-INSTANCE textarea { flex:1; min-height:0; width:100%; box-sizing:border-box; resize:none; background:#0B0F15; color:#9FDFCF; font:10px Consolas, monospace; border:1px solid #2A3A50; white-space:pre; }
.gt-dbg-INSTANCE button { font:11px Tahoma, Arial, sans-serif; cursor:pointer; }
</style>
</head>
<body>
<!-- Data come from the grid named in CONFIG.gridName (any layout: attributes in rows and/or columns). -->
<div id="gt-root-INSTANCE"></div>
<script>
(function() {
/* ═══════════════════════════════════════════════════════════════
   CONFIGURATION — edit values below
   ═══════════════════════════════════════════════════════════════ */
var CONFIG = {
  gridName:      ${J(c.gridName)},      // grid title (aria-label)
  gridHide:      ${c.gridHide},         // hide the source grid (it stays on the page)
  totalLabel:    ${J(c.totalLabel)},    // text of Total rows, ";"-separated
  totalOnce:     ${J(c.totalOnce || '')},    // attributes, ";"-separated: of their Total rows only the highest level is shown
  sortShow:      ${c.sortShow},         // click a header to sort
  sortColumn:    ${J(c.sortColumn)},    // default sort: header name, '' = as the grid is
  sortDir:       ${J(c.sortDir)},       // 'desc' | 'asc'
  todayCenter:   ${c.todayCenter},      // after loading scroll to today
  todayColumn:   ${J(c.todayColumn)},   // column with the periods
  headerRows:    ${c.headerRows},       // 0 = detect
  attrCols:      ${c.attrCols},         // 0 = detect
  title:         ${J(c.title)},
  previewLayout: ${J(c.previewLayout)}, // configurator preview only: 'rows' | 'pivot'
  chipsShow:     ${c.chipsShow},
  selectorName:  ${J(c.selectorName)},  // aria-label of the Attribute/Metric selector, '' = find it by the attribute names
  chipItems:     ${J(c.chipItems)},     // ";"-separated, '' = items of the selector
  selectorHide:  ${c.selectorHide},
  chipOnBg:      ${J(c.chipOnBg)},
  chipOnColor:   ${J(c.chipOnColor)},
  chipOffBg:     ${J(c.chipOffBg)},
  chipOffColor:  ${J(c.chipOffColor)},
  chipFontSize:  ${c.chipFontSize},
  pctColumns:    ${J(c.pctColumns)},    // metric header names, ";"-separated, '*' = all
  pctShow:       ${c.pctShow},
  pctDecimals:   ${c.pctDecimals},
  pctColor:      ${J(c.pctColor)},
  ratioColumns:  ${J(c.ratioColumns)},  // "Column = base column (all rows, line); ..." → percent of the base column in the same row
  lineOpacity:   ${c.lineOpacity},      // % (thin line of the "line" pairs)
  barShow:      ${c.barShow},
  barColor:      ${J(c.barColor)},
  barOpacity:    ${c.barOpacity},       // %
  headerLine:    ${J(c.headerLine)},    // 'last' | 'all' | 'none'
  lineColor:     ${J(c.lineColor)},
  headerColor:   ${J(c.headerColor)},
  headerBg:      ${J(c.headerBg)},
  fontSize:      ${c.fontSize},
  rowHeight:     ${c.rowHeight},
  stickyGroups:  ${c.stickyGroups},
  freezeCols:    ${c.freezeCols},       // label columns (attributes on the left) stay visible while scrolling right
  textColor:     ${J(c.textColor)},
  totalBg:       ${J(c.totalBg)},
  totalColor:    ${J(c.totalColor)},
  rowLineColor:  ${J(c.rowLineColor)},
  dlShow:        ${c.dlShow},           // download button: the grid's data as Excel
  dlName:        ${J(c.dlName)},        // file name, '' = title or grid name (+ date)
  tipShow:       ${c.tipShow},         // summary of the row when the mouse is over a number
  tipMax:        ${c.tipMax},           // breakdown: most rows listed
  tipBg:         ${J(c.tipBg)},
  tipColor:      ${J(c.tipColor)},
  expandShow:    ${c.expandShow},
  expandSize:    ${c.expandSize},       // % of the browser window
  titleColor:    ${J(c.titleColor)},
  bgColor:       ${c.bgTransparent ? "'transparent'" : J(c.bgColor)},
  borderShow:    ${c.borderShow},
  borderColor:   ${J(c.borderColor)},
  debugShow:     ${c.debugShow},        // diagnostics panel at the bottom of the card
};
/* ═══════════════════════════════════════════════════════════════ */
var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
var styleEl = document.getElementById('style-INSTANCE');
if (styleEl) { styleEl.id = 'style-' + uid; styleEl.textContent = styleEl.textContent.split('INSTANCE').join(uid); }
var rootEl = document.getElementById('gt-root-INSTANCE');
if (rootEl) rootEl.id = 'gt-root-' + uid;

${GRID_JS}
${PERIOD_JS}
${TODAY_JS}
/* ── Helpers ──────────────────────────────────────────────────── */
function norm(s) { return String(s).replace(/\\s+/g, ' ').trim().toLowerCase(); }
function list(s) { return String(s).split(';').map(function(x) { return x.trim(); }).filter(Boolean); }
${NUM_JS}
function parseNum(s) {
  s = String(s).split(' ').join('').split(String.fromCharCode(160)).join('').split('%').join('');
  s = numNorm(s);
  return /^[-+]?([0-9]+([.][0-9]*)?|[.][0-9]+)$/.test(s) ? parseFloat(s) : NaN;
}
function numLike(t) { return t === '' || t === '-' || !isNaN(parseNum(t)); }
/* diagnostics (CONFIG.debugShow): text shown in a panel in the card */
var DBG = { grid: [], sel: [], selFind: [], clicks: [], pos: [] };
function desc(e) {
  if (!e || !e.tagName) return String(e);
  var cl = typeof e.className === 'string' ? e.className : (e.getAttribute('class') || '');
  var al = e.getAttribute && e.getAttribute('aria-label');
  return e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (cl.trim() ? '.' + cl.trim().split(/\\s+/).slice(0, 4).join('.') : '') + (al ? ' [aria-label="' + al.slice(0, 40) + '"]' : '');
}
function chain(e, stop, n) { var out = []; for (var d = 0; e && e !== stop && d < (n || 5); e = e.parentNode, d++) out.push(desc(e)); return out.join(' < '); }
var TOTALS = {}; list(CONFIG.totalLabel).forEach(function(t) { TOTALS[norm(t)] = 1; });
var PCT_ALL = CONFIG.pctColumns.trim() === '*', PCT = {}; list(CONFIG.pctColumns).forEach(function(t) { PCT[norm(t)] = 1; });
/* "Day 0 = With Options (all rows, line)" → RATIO['day 0'] = { base: 'with options', all: true, line: true } */
var RATIO = {}; list(CONFIG.ratioColumns).forEach(function(t) {
  var p = t.split('='); if (p.length !== 2 || !p[0].trim()) return;
  var opt = '', mo = /\\(([^)]*)\\)\\s*$/.exec(p[1]);
  if (mo) { opt = mo[1].toLowerCase(); p[1] = p[1].slice(0, mo.index); }
  if (!p[1].trim()) return;
  RATIO[norm(p[0])] = { base: norm(p[1]), all: /\\ball\\b/.test(opt), line: /\\bline\\b/.test(opt), tip: /\\bpopup\\b/.test(opt) };
});
function div(cls, parent, tag) { var e = document.createElement(tag || 'div'); if (cls) e.className = cls + '-' + uid; if (parent) parent.appendChild(e); return e; }

/* ── Configurator preview: made-up grids built like MSTR builds them (rowspan / colspan) ── */
function previewTable() {
  var t = document.createElement('table');
  function row(cells) { var tr = t.insertRow(); cells.forEach(function(x) { var td = tr.insertCell(); td.textContent = x[0]; if (x[1] > 1) td.rowSpan = x[1]; if (x[2] > 1) td.colSpan = x[2]; }); }
  function fmt(n) { return n ? n.toLocaleString('en-US') : ''; }
  function sum(rs) { return rs[0].map(function(_, k) { return rs.reduce(function(a, r) { return a + (r[k] || 0); }, 0); }); }
  if (CONFIG.previewLayout === 'pivot') {
    var wk = ['2026-W43', '2026-W44', '2026-W45', '2026-W46', '2026-W47', '2026-W48'];
    var op = [['Disney+', [0, 3, 4, 4, 10, 10]], ['HBO Max', [1, 4, 6, 6, 10, 10]], ['Netflix', [0, 1, 3, 3, 8, 11]], ['No option selected', [4, 8, 5, 6, 13, 18]]];
    row([['Tariff Group', 3], ['Granularity']].concat(wk.map(function() { return ['Week']; })));
    row([['Period Label']].concat(wk.map(function(w) { return [w]; })));
    row([['Option']].concat(wk.map(function() { return ['Products']; })));
    row([['Total', 1, 2]].concat(sum(op.map(function(o) { return o[1]; })).map(function(x) { return [fmt(x)]; })));
    op.forEach(function(o, i) { row((i ? [] : [['Smart+', op.length]]).concat([[o[0]]], o[1].map(function(x) { return [fmt(x)]; }))); });
    return t;
  }
  var data = [
    ['2026-12-01', [['Smart+', [['Disney+', [1, 1, 1, 0, 0]], ['Netflix', [2, 2, 1, 1, 0]], ['No option selected', [7, 0, 0, 0, 0]]]], ['Smart', [['HBO', [1, 1, 0, 1, 0]], ['No option selected', [5, 0, 0, 0, 0]]]]]],
    ['2026-12-02', [['Smart+', [['Disney+', [29, 29, 29, 0, 0]], ['HBO', [20, 20, 20, 0, 0]], ['Netflix', [81, 81, 81, 0, 0]], ['No option selected', [198, 0, 0, 0, 0]]]], ['Smart', [['Netflix', [6, 6, 4, 2, 0]], ['No option selected', [41, 0, 0, 0, 0]]]]]],
    ['2026-12-03', [['Smart+', [['HBO', [3, 3, 2, 1, 0]], ['Netflix', [5, 4, 4, 0, 0]], ['No option selected', [12, 0, 0, 0, 0]]]], ['Smart', [['Disney+', [2, 2, 1, 0, 1]], ['No option selected', [9, 0, 0, 0, 0]]]]]],
    ['2026-12-04', [['Smart+', [['Disney+', [14, 13, 12, 1, 0]], ['HBO', [9, 9, 8, 1, 0]], ['Netflix', [37, 35, 31, 3, 1]], ['No option selected', [102, 0, 0, 0, 0]]]], ['Smart', [['HBO', [4, 4, 4, 0, 0]], ['Netflix', [7, 7, 5, 2, 0]], ['No option selected', [33, 0, 0, 0, 0]]]]]],
  ];
  var vals = function(rs) { return rs.map(function(x) { return [fmt(x)]; }); };
  var planTot = function(pl) { return sum(pl[1].map(function(o) { return o[1]; })); };
  var perTot = function(pe) { return sum(pe[1].map(planTot)); };
  var all = data.reduce(function(a, pe) { return a + 1 + pe[1].reduce(function(b, pl) { return b + 1 + pl[1].length; }, 0); }, 0);
  row([['Granularity'], ['Period Label'], ['Plan'], ['Streaming Partner'], ['Tariffs'], ['With Options'], ['Day 0'], ['Days 1-4'], ['Days 5+']]);
  row([['Total', 1, 4]].concat(vals(sum(data.map(perTot)))));
  data.forEach(function(pe, i) {
    var n = 1 + pe[1].reduce(function(b, pl) { return b + 1 + pl[1].length; }, 0);
    row((i ? [] : [['Week', all]]).concat([[pe[0], n], ['Total', 1, 2]], vals(perTot(pe))));
    pe[1].forEach(function(pl) {
      row([[pl[0], 1 + pl[1].length], ['Total']].concat(vals(planTot(pl))));
      pl[1].forEach(function(o) { row([[o[0]]].concat(vals(o[1]))); });
    });
  });
  return t;
}

/* ── Read the grid table: cells into a matrix (rowspan / colspan resolved), then find the layout ──
   H = header rows, A = attribute columns on the left, the rest = value columns. */
function parse(tbl, gsi) {
  var R = tbl.rows, m = [], W = 0, r, c, k;
  for (r = 0; r < R.length; r++) {
    m[r] = m[r] || [];
    var cells = R[r].cells; c = 0;
    for (k = 0; k < cells.length; k++) {
      var el = cells[k];
      if (el.style && el.style.display === 'none') continue;
      while (m[r][c]) c++;
      var o = { t: el.textContent.replace(/\\s+/g, ' ').trim(), r: r, c: c, rs: Math.max(1, el.rowSpan || 1), cs: Math.max(1, el.colSpan || 1) };
      for (var dr = 0; dr < o.rs && r + dr < R.length; dr++) for (var dc = 0; dc < o.cs; dc++) (m[r + dr] = m[r + dr] || [])[c + dc] = o;
      c += o.cs;
    }
  }
  for (r = 0; r < m.length; r++) W = Math.max(W, m[r].length);
  for (r = 0; r < m.length; r++) for (c = 0; c < W; c++) if (!m[r][c]) m[r][c] = { t: '', r: r, c: c, rs: 1, cs: 1 };
  /* rows without any text of their own (placeholders in the MSTR table) would show as empty lines → left out */
  var blank = [], where = [];
  for (r = 1; r < m.length; r++) if (m[r].every(function(o) { return o.r !== r || o.t === ''; })) blank.push(r);
  var note = [];
  if (blank.length) {
    var ranges = [], from = blank[0];
    blank.forEach(function(x, q) { if (blank[q + 1] !== x + 1) { ranges.push(from === x ? String(x) : from + '-' + x); from = blank[q + 1]; } });
    note.push('BLANK rows left out: ' + blank.length + ' of ' + m.length + ', table rows ' + ranges.join(', ').slice(0, 300));
    [blank[0] - 1, blank[0], blank[blank.length - 1] + 1].forEach(function(x) { if (R[x]) note.push('  row ' + x + ': ' + R[x].outerHTML.slice(0, 500)); });
    /* between which rows (first column) the gaps are, for the warning */
    var label = function(q, step) { for (; q > 0 && q < m.length; q += step) if (blank.indexOf(q) < 0 && m[q][0].t) return m[q][0].t; return ''; };
    ranges.forEach(function(x) {
      var p = x.split('-'), a = +p[0], b = +(p[1] || p[0]), before = label(a - 1, -1), after = label(b + 1, 1);
      where.push((before ? 'after ' + before : 'at the start') + (after ? ', before ' + after : ', to the end') + ' (' + (b - a + 1) + ' empty)');
    });
    m = m.filter(function(row, q) { return blank.indexOf(q) < 0; });
  }
  /* trailing number-like cells per row; the most common count = value columns */
  var tail = m.map(function(row) { var n = 0; while (n < W && numLike(row[W - 1 - n].t)) n++; return n; });
  var freq = {}, V = 0, best = 0;
  tail.forEach(function(n) { if (n > 0 && n < W) freq[n] = (freq[n] || 0) + 1; });
  for (k in freq) if (freq[k] > best || (freq[k] === best && +k < V)) { best = freq[k]; V = +k; }
  var A = CONFIG.attrCols > 0 ? Math.min(W - 1, CONFIG.attrCols) : (V ? W - V : 0);
  V = W - A;
  function textRow(i) { for (var q = A; q < W; q++) if (!numLike(m[i][q].t)) return true; return false; }
  var H = 0;
  while (H < m.length - 1 && textRow(H)) H++;
  /* the grid model knows how many objects sit in the columns (attributes + "Metrics") — use it when the rows agree */
  var Hm = gsi && gsi.cols && gsi.cols.length;
  var Hh = H;
  if (Hm && Hm !== H && Hm < m.length && textRow(Hm - 1)) H = Hm;
  if (CONFIG.headerRows > 0) H = Math.min(m.length - 1, CONFIG.headerRows);
  var info = note.concat(['table rows ' + m.length + ', columns ' + W + ', value-column counts by row ' + JSON.stringify(freq),
    'header rows ' + H + ' (from text ' + Hh + ', from grid model ' + (Hm || '-') + ', setting ' + (CONFIG.headerRows || '-') + ')',
    'attribute columns ' + A + ' (setting ' + (CONFIG.attrCols || '-') + '), value columns ' + (W - A)]);
  for (r = 0; r < m.length && r < H + 4; r++) info.push((r < H ? 'H' : 'B') + r + ': ' + m[r].map(function(o) { return (o.r !== r || o.c < 0 ? '^' : '') + o.t + (o.rs > 1 ? ' {rs' + o.rs + '}' : '') + (o.cs > 1 ? ' {cs' + o.cs + '}' : ''); }).join(' | ').slice(0, 260));
  return { m: m, W: W, A: A, H: H, info: info, blank: blank.length, where: where };
}

/* returns { g: parsed grid | null, warn } */
function readGrid() {
  var box = mstrGridFind(CONFIG.gridName);
  if (!box) {
    if (window.mstrmojo) {
      var labels = []; document.querySelectorAll('.mstrmojo-VIBox[aria-label]').forEach(function(b) { labels.push(b.getAttribute('aria-label')); });
      DBG.grid = ['grid "' + CONFIG.gridName + '" NOT FOUND', 'titles on the page: ' + labels.join(' | ')];
      return { g: null, warn: 'Grid "' + CONFIG.gridName + '" not found on this page \\u2014 check its title' };
    }
    var pg = parse(previewTable(), null); DBG.grid = ['configurator preview (made-up grid)'].concat(pg.info);
    return { g: pg, warn: '' };
  }
  gridBox = box;
  if (CONFIG.gridHide && box.style.visibility !== 'hidden') box.style.visibility = 'hidden';
  var tbl = mstrGridTable(box);
  try { mstrGridLoad(box); } catch (e) {}
  if (!tbl || tbl.rows.length < 2) return { g: null, warn: 'Grid "' + CONFIG.gridName + '" has no rows' };
  var gd = null; try { gd = mstrGridModel(box); } catch (e) {}
  var g = parse(tbl, gd && gd.gsi);
  DBG.grid = ['grid box: ' + desc(box), 'last load by scrolling: ' + (box.mstrLoadStats || 'none yet'), 'tables in box: ' + box.querySelectorAll('table').length + ', data table: ' + desc(tbl) + ', model: ' + (gd ? 'yes, gsi keys ' + (gd.gsi ? Object.keys(gd.gsi).join(',') : '-') : 'no')].concat(Array.prototype.map.call(box.querySelectorAll('.mstrmojo-scrollNode'), function(s) { return 'scroll node: visible ' + s.clientHeight + ', content ' + s.scrollHeight + ', position ' + s.scrollTop; }), g.info);
  return { g: g, warn: !g.A ? 'Could not tell attribute columns from value columns \\u2014 set "Attribute columns" in the configuration' : g.blank ? g.blank + ' empty rows of the source grid left out \\u2014 check that no data is missing' + g.where.slice(0, 12).map(function(x) { return String.fromCharCode(10) + '• ' + x; }).join('') : '' };
}

/* ── Card ─────────────────────────────────────────────────────── */
var gridBox = null;
var card = div('gt-card');
card.style.background = CONFIG.bgColor;
card.style.border = CONFIG.borderShow ? '1px solid ' + CONFIG.borderColor : 'none';
${c.helpId ? `card.setAttribute('data-help-id', ${J(c.helpId)});` : ''}
var head = div('gt-head', card);
if (CONFIG.title) { var ttl = div('gt-title', head); ttl.style.color = CONFIG.titleColor; ttl.textContent = CONFIG.title; }
var chipsEl = div('gt-chips', head); chipsEl.style.fontSize = CONFIG.chipFontSize + 'px';
var loadEl = div('gt-load', head, 'span'); loadEl.style.display = 'none';
div('gt-spin', loadEl, 'span'); var loadTxt = div('', loadEl, 'span');
var warnEl = div('gt-warn', head, 'span'); warnEl.textContent = '\\u26A0'; warnEl.style.display = 'none';
var scroll = div('gt-scroll', card);
scroll.style.fontSize = CONFIG.fontSize + 'px'; scroll.style.color = CONFIG.textColor;
rootEl.appendChild(card);
var warnText = '';
function setWarn(w) { warnText = w || ''; showState(); }
/* spinner while the source grid is being scrolled for its remaining rows; warnings wait until that is over */
var loadLog = { t0: 0, t1: 0, last: 0, samples: [] }, perf = { runs: 0, drawn: 0, read: 0, draw: 0, maxRead: 0, maxDraw: 0 };
function showState() {
  var loading = !!(gridBox && gridBox.mstrLoadState && gridBox.mstrLoadState.busy), M = tblEl && tblEl.model, nowT = Date.now();
  if (loading && (!loadLog.t0 || loadLog.t1)) { loadLog.t0 = nowT; loadLog.t1 = 0; loadLog.last = 0; loadLog.samples = []; }
  if (loading && M && nowT - loadLog.last >= 5000) { loadLog.last = nowT; loadLog.samples.push('  after ' + Math.round((nowT - loadLog.t0) / 1000) + ' s: ' + (M.m.length - M.H) + ' rows in the table'); }
  if (!loading && loadLog.t0 && !loadLog.t1) { loadLog.t1 = nowT; if (M) loadLog.samples.push('  done: ' + (M.m.length - M.H) + ' rows in the table'); showDbg(); }
  loadEl.style.display = loading ? '' : 'none';
  if (loading) loadTxt.textContent = 'Loading data\\u2026' + (M ? ' ' + (M.m.length - M.H) + ' rows' : '');
  warnEl.style.display = warnText && !loading ? '' : 'none'; warnEl.title = warnText;
  if (!loading && wantCenter && tblEl) { centerToday(); showDbg(); }
}
if (window.mstrmojo) var stateTimer = setInterval(function() { if (document.body.contains(card)) showState(); else clearInterval(stateTimer); }, 300);

/* ── Sorting ──────────────────────────────────────────────────────
   The rows form a tree (Total row = head of its group, the groups below it). Sorting reorders the siblings of ONE level
   (attribute column) or of EVERY level (value column, by the value of the group's Total row); the groups stay together. */
var sortSt = null;   // the user's choice: { c, name, dir } (dir 1 = ascending); null = default
function colName(m, H, q) { return H ? norm(m[H - 1][q].t) : ''; }
function defSort(m, H, W) {
  var n = norm(CONFIG.sortColumn || ''); if (!n || !H) return null;
  for (var q = 0; q < W; q++) if (colName(m, H, q) === n) return { c: q, dir: CONFIG.sortDir === 'asc' ? 1 : -1 };
  return null;
}
function activeSort(m, H, W) {
  if (sortSt) {
    var q = sortSt.c < W && colName(m, H, sortSt.c) === sortSt.name ? sortSt.c : -1;
    for (var k = 0; k < W && q < 0; k++) if (colName(m, H, k) === sortSt.name) q = k;
    if (q >= 0) return { c: q, dir: sortSt.dir };
  }
  return defSort(m, H, W);
}
function sortOrder(m, lvl, H, N, A, sp) {   // new order of the body rows (indexes into m)
  var attr = sp.c < A;
  function cmpTxt(a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true }); }
  function cmpNum(a, b) { return isNaN(a) ? (isNaN(b) ? 0 : 1) : isNaN(b) ? -1 : (a - b) * sp.dir; }   // empty values always last
  function segVal(sg, level) {
    var row = sg.rows[0];
    for (var q = 0; q < sg.rows.length; q++) if (lvl[sg.rows[q]] === level + 1) { row = sg.rows[q]; break; }
    return parseNum(m[row][sp.c].t);
  }
  function walk(rows, level) {
    if (level >= A || rows.length < 2 || (attr && level > sp.c)) return rows;
    var heads = [], segs = [], idx = {}, headFirst = lvl[rows[0]] === level;
    rows.forEach(function(i) {
      if (lvl[i] === level) { heads.push(i); return; }
      var v = m[i][level].t, sg = idx['k' + v];
      if (!sg) { sg = idx['k' + v] = { v: v, rows: [], q: segs.length }; segs.push(sg); }
      sg.rows.push(i);
    });
    if (!attr || level === sp.c) {
      segs.forEach(function(sg) { sg.k = attr ? sg.v : segVal(sg, level); });
      segs.sort(function(a, b) { return (attr ? cmpTxt(a.k, b.k) * sp.dir : cmpNum(a.k, b.k)) || a.q - b.q; });
    }
    var body = []; segs.forEach(function(sg) { body = body.concat(walk(sg.rows, level + 1)); });
    return headFirst ? heads.concat(body) : body.concat(heads);
  }
  var all = []; for (var r = H; r < N; r++) all.push(r);
  return walk(all, 0);
}
function sortBy(c) {
  var M = tblEl && tblEl.model; if (!M || !curG) return;
  var cur = M.sort, first = c < M.A ? 1 : -1, def = M.def;
  if (cur && cur.c === c) sortSt = def && def.c === c ? { c: c, name: colName(M.m, M.H, c), dir: -cur.dir } : cur.dir === first ? { c: c, name: colName(M.m, M.H, c), dir: -first } : null;   // second click reverses, a third goes back to the default
  else sortSt = { c: c, name: colName(M.m, M.H, c), dir: first };
  tipHide();
  render(curG);
  touchedSc = false; wantCenter = true;
  if (!isLoading() && !centerToday()) scroll.scrollTop = 0;
}

/* ── Today: the period that contains today (or the nearest one) in the middle of the table ── */
var wantCenter = false, touchedSc = false;
function isLoading() { return !!(gridBox && gridBox.mstrLoadState && gridBox.mstrLoadState.busy); }
function centerToday() {
  wantCenter = false;
  var M = tblEl && tblEl.model; if (!M || !CONFIG.todayCenter) return false;
  var m = M.m, H = M.H, nm = norm(CONFIG.todayColumn || ''), pc = -1, r, c;
  if (!nm || !H) return false;
  for (c = 0; c < M.A && pc < 0; c++) if (colName(m, H, c) === nm) pc = c;
  if (pc < 0) { DBG.pos = ['today: "' + CONFIG.todayColumn + '" is not an attribute column of the grid']; return false; }
  if (M.sort && M.sort.c !== pc) { DBG.pos = ['today: not used, the table is sorted by another column']; return false; }
  var labs = [], at = [];
  for (r = H; r < m.length; r++) { var tx = m[r][pc].t; if (tx && !TOTALS[norm(tx)]) { labs.push(tx); at.push(r); } }
  var k = periodTodayIndex(labs);
  if (k < 0) { DBG.pos = ['today: the values of "' + CONFIG.todayColumn + '" are not periods (' + labs.slice(0, 3).join(', ') + ')']; return false; }
  var lab = labs[k], a = at[k], b = a;
  while (a > H && m[a - 1][pc].t === lab) a--;
  while (b < m.length - 1 && m[b + 1][pc].t === lab) b++;
  var rows = tblEl.tBodies[0].rows, ra = rows[a - H], rb = rows[b - H]; if (!ra || !rb) return false;
  var hh = tblEl.tHead ? tblEl.tHead.offsetHeight : 0, top = ra.offsetTop, blockH = rb.offsetTop + rb.offsetHeight - top, view = scroll.clientHeight - hh;
  scroll.scrollTop = Math.max(0, top - hh - Math.max(0, (view - blockH) / 2));
  DBG.pos = ['today: ' + new Date().toDateString() + ' -> "' + lab + '" (table rows ' + a + '-' + b + ' of ' + m.length + ')'];
  return true;
}
['wheel', 'mousedown', 'touchstart'].forEach(function(ev) { scroll.addEventListener(ev, function() { touchedSc = true; wantCenter = false; }, { passive: true }); });

/* ── Table ────────────────────────────────────────────────────── */
var tblEl = null, curG = null;
function render(g) {
  var m = g.m, W = g.W, A = g.A, H = g.H, N = m.length, r, c;
  var tbl = document.createElement('table'); tbl.className = 'gt-tbl-' + uid;
  var curSort = activeSort(m, H, W), defaultSort = defSort(m, H, W);
  var line = '2px solid ' + CONFIG.lineColor, rl = '1px solid ' + CONFIG.rowLineColor, rh = CONFIG.rowHeight;
  /* frozen label columns: cells of the attribute columns stick to the left edge (left offsets set in layout());
     they need a solid background so the numbers scrolling under them do not show through */
  var frozen = [], fzBg = CONFIG.bgColor === 'transparent' ? CONFIG.headerBg : CONFIG.bgColor;
  function fz(cell, c0, cs) {
    if (!CONFIG.freezeCols || c0 + cs > A) return;
    cell.classList.add('gt-fz-' + uid); if (c0 + cs === A) cell.classList.add('gt-fzl-' + uid);
    cell.gtC0 = c0; cell.gtCs = cs; frozen.push(cell);
  }
  /* header: MSTR cells as they are (with their spans), clipped to the header rows */
  var thead = tbl.createTHead();
  for (r = 0; r < H; r++) {
    var htr = thead.insertRow();
    for (c = 0; c < W; c++) {
      var o = m[r][c];
      if (o.c !== c || o.r !== r) continue;   // covered by a cell to the left / above
      var th = document.createElement('th'); htr.appendChild(th);
      th.textContent = o.t; th.style.background = CONFIG.headerBg; th.style.color = CONFIG.headerColor;
      var rs = Math.min(o.rs, H - r); if (rs > 1) { th.rowSpan = rs; th.style.verticalAlign = 'top'; } if (o.cs > 1) th.colSpan = o.cs;
      if (c >= A) th.className = 'gt-r-' + uid; else fz(th, c, o.cs);
      if (CONFIG.headerLine === 'all' || (CONFIG.headerLine === 'last' && r + rs === H)) th.style.borderBottom = line;
      if (CONFIG.sortShow && o.cs === 1 && r + rs === H) {   // the lowest header cell of a column sorts it
        th.classList.add('gt-sort-' + uid); th.title = 'Click to sort';
        if (curSort && curSort.c === c) { var ar = div('gt-arr', th, 'span'); ar.textContent = curSort.dir > 0 ? '\\u25B2' : '\\u25BC'; }
        th.addEventListener('click', (function(cc) { return function(e) { e.stopPropagation(); sortBy(cc); }; })(c));
      }
    }
  }
  /* body: Total level = first attribute column that says "Total" (A = detail row) */
  var lvl = [], key = {}, parent = [], carried = 0;
  /* rows MSTR adds later (long grid, loaded while scrolling) start with EMPTY group cells → take the value from above */
  for (r = H + 1; r < N; r++) for (c = 0; c < A; c++) {
    if (m[r][c].t !== '' || m[r - 1][c].t === '' || TOTALS[norm(m[r - 1][c].t)]) continue;
    var right = false; for (var q = c + 1; q < A; q++) if (m[r][q].t !== '') { right = true; break; }
    if (!right) continue;   // an empty last attribute is a real empty value
    m[r][c] = { t: m[r - 1][c].t, r: -1, c: c, rs: 1, cs: 1 }; carried++;
  }
  if (DBG.grid.length) DBG.grid = DBG.grid.filter(function(x) { return x.indexOf('empty group cells') !== 0; }).concat(['empty group cells filled from the row above: ' + carried]);
  /* "Total only once": Totals of nested attributes (e.g. Streaming Partner > Product Option) → only the highest level stays */
  var once = {}, onceMin = A, dropped = 0;
  list(CONFIG.totalOnce || '').forEach(function(t) { once[norm(t)] = 1; });
  function totCol(i) { for (var q = 0; q < A; q++) if (TOTALS[norm(m[i][q].t)]) return q; return A; }
  function onceCol(q) { return q < A && H && once[norm(m[H - 1][q].t)]; }
  for (r = H; r < N; r++) { var tq = totCol(r); if (onceCol(tq)) onceMin = Math.min(onceMin, tq); }
  if (onceMin < A) {
    m = m.filter(function(row, i) { var tq = i < H ? A : totCol(i); if (onceCol(tq) && tq > onceMin) { dropped++; return false; } return true; });
    N = m.length;
  }
  if (DBG.grid.length) DBG.grid = DBG.grid.filter(function(x) { return x.indexOf('Total rows dropped') !== 0; }).concat(['Total rows dropped ("Total only once"): ' + dropped]);
  function path(i, t) { var s = []; for (var q = 0; q < t; q++) s.push(m[i][q].t); return s.join('\\u0001') + '#' + t; }
  for (r = H; r < N; r++) {
    var L = A;
    for (c = 0; c < A; c++) if (TOTALS[norm(m[r][c].t)]) { L = c; break; }
    lvl[r] = L;
  }
  if (curSort && curSort.c < W) {   // reorder the rows (the source grid's own matrix stays as it is)
    var order = sortOrder(m, lvl, H, N, A, curSort), m2 = m.slice(0, H), l2 = [];
    order.forEach(function(i, k) { m2.push(m[i]); l2[H + k] = lvl[i]; });
    m = m2; lvl = l2;
  }
  for (r = H; r < N; r++) if (lvl[r] < A && key[path(r, lvl[r])] === undefined) key[path(r, lvl[r])] = r;
  /* nearest Total: the deepest Total row of the same group, above or below */
  for (r = H; r < N; r++) {
    parent[r] = -1;
    if (lvl[r] === 0) continue;   // grand total: no percent
    for (var t = lvl[r] - 1; t >= 0; t--) { var p = key[path(r, t)]; if (p !== undefined && p !== r) { parent[r] = p; break; } }
  }
  /* no Total rows at all (e.g. the lowest attribute hidden, subtotals off) → every row is an aggregate → ratios on every row */
  var noTot = true; for (r = H; r < N; r++) if (lvl[r] < A) { noTot = false; break; }
  var metric = [];
  for (c = A; c < W; c++) { var mn = H ? m[H - 1][c].t : ''; metric[c] = PCT_ALL || !!PCT[norm(mn)]; }
  /* "With Options = Tariffs": the base column has that header and the same headers above it (pivot: same week) */
  var ratio = [], rdef = [], tab = [];   // tab[c]: the percent is shown in the table (not "popup" only)
  for (c = A; c < W; c++) {
    ratio[c] = -1; tab[c] = false;
    var want = H ? RATIO[norm(m[H - 1][c].t)] : undefined;
    if (!want) continue;
    rdef[c] = want;
    for (var bc = A; bc < W && ratio[c] < 0; bc++) {
      if (bc === c || norm(m[H - 1][bc].t) !== want.base) continue;
      var same = true; for (var hr = 0; hr < H - 1; hr++) if (m[hr][bc].t !== m[hr][c].t) { same = false; break; }
      if (same) { ratio[c] = bc; tab[c] = !want.tip; }
    }
  }
  /* group cells: same text as the row above and the group to the left continues → one merged cell */
  var span = [];   // span[r][c] = rows covered by the cell starting here, 0 = covered by a cell above
  for (r = H; r < N; r++) span[r] = [];
  for (c = 0; c < A; c++) {
    var start = -1;
    for (r = H; r < N; r++) {
      var isGrp = c < lvl[r];
      var cont = isGrp && start >= 0 && r > H && c < lvl[r - 1] && m[r][c].t === m[r - 1][c].t && (c === 0 || span[r][c - 1] === 0);
      if (cont) { span[start][c]++; span[r][c] = 0; }
      else { start = isGrp ? r : -1; span[r][c] = isGrp ? 1 : -1; }
    }
  }
  var tbody = tbl.createTBody(), stickies = [], dec = CONFIG.pctDecimals, alpha = Math.round(CONFIG.barOpacity / 100 * 255);
  var barBg = 'linear-gradient(90deg, ' + CONFIG.barColor + (alpha < 16 ? '0' : '') + alpha.toString(16) + ', ' + CONFIG.barColor + '1A)';
  var la = Math.round(CONFIG.lineOpacity / 100 * 255), lineBg = CONFIG.barColor + (la < 16 ? '0' : '') + la.toString(16);
  for (r = H; r < N; r++) {
    var tr = tbody.insertRow(), tot = lvl[r] < A;
    for (c = 0; c < A; c++) {
      if (c < lvl[r]) {
        if (!span[r][c]) continue;
        var gtd = tr.insertCell(); gtd.className = 'gt-grp-' + uid; gtd.style.borderBottom = rl;
        if (span[r][c] > 1) gtd.rowSpan = span[r][c];
        if (CONFIG.freezeCols) { gtd.style.background = fzBg; fz(gtd, c, 1); }
        var sd = div(CONFIG.stickyGroups ? 'gt-stick' : '', gtd); sd.style.lineHeight = rh + 'px'; sd.textContent = m[r][c].t;
        if (CONFIG.stickyGroups) stickies.push(sd);
      } else {   // the Total cell covers the rest of the attribute columns
        var ttd = tr.insertCell(); ttd.textContent = m[r][c].t; ttd.colSpan = A - c; ttd.className = 'gt-tot-' + uid;
        ttd.style.cssText = 'height:' + rh + 'px;border-bottom:' + rl + ';background:' + CONFIG.totalBg + ';color:' + CONFIG.totalColor;
        fz(ttd, c, A - c);
        break;
      }
    }
    for (c = A; c < W; c++) {
      var vtd = tr.insertCell(), txt = m[r][c].t;
      vtd.gtR = r; vtd.gtC = c;   // for the hover summary
      vtd.className = 'gt-v-' + uid + (tot ? ' gt-tot-' + uid : '');
      vtd.style.borderBottom = rl;
      if (tot) { vtd.style.background = CONFIG.totalBg; vtd.style.color = CONFIG.totalColor; }
      var vc = div('gt-vc', vtd); vc.style.height = rh + 'px';
      var useRatio = tab[c] && (tot || rdef[c].all || noTot), asLine = tab[c] && rdef[c].line;
      if ((metric[c] || tab[c]) && CONFIG.barShow) vc.style.minWidth = '8.5em';   // room for a readable bar
      var pctTxt = '', share = -1, v = parseNum(txt), b = NaN;
      if (useRatio) b = parseNum(m[r][ratio[c]].t);
      else if (metric[c] && parent[r] >= 0) b = parseNum(m[parent[r]][c].t);
      if (!isNaN(v) && b > 0) { share = v / b; pctTxt = (share * 100).toFixed(dec) + '%'; }
      if (CONFIG.barShow && share > 0) {
        var bar = div(asLine ? 'gt-line' : 'gt-bar', vc); bar.style.width = Math.min(100, share * 100) + '%'; bar.style.background = asLine ? lineBg : barBg;
      }
      var ns = div('gt-n', vc, 'span'); ns.textContent = txt;
      if (CONFIG.pctShow && (metric[c] || tab[c])) { var ps = div('gt-p', vc, 'span'); ps.style.color = CONFIG.pctColor; ps.textContent = pctTxt; }
    }
  }
  if (tblEl && tblEl.parentNode) tblEl.parentNode.removeChild(tblEl);
  tblEl = tbl; tblEl.stickies = stickies; tblEl.frozen = frozen;
  tblEl.model = { m: m, A: A, H: H, W: W, lvl: lvl, parent: parent, metric: metric, ratio: ratio, sort: curSort, def: defaultSort };
  scroll.appendChild(tbl);
  layout();
}
/* ── Hover summary: the row in words + how the hovered column splits one level down ──
   Total row  → its values, then its child rows (e.g. the partners of a plan).
   Detail row → its values, then the rows next to it with their Total. */
var tipEl = null, tipCell = null;
function esc(s) { return String(s).replace(/[&<>"]/g, function(ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); }
function pctOf(v, b) { v = parseNum(v); b = parseNum(b); return !isNaN(v) && b > 0 ? (v / b * 100).toFixed(CONFIG.pctDecimals) + '%' : ''; }
function tipShow(cell, ev) {
  var M = tblEl && tblEl.model; if (!M) return;
  var m = M.m, A = M.A, H = M.H, r = cell.gtR, hc = cell.gtC, L = M.lvl[r], P = M.parent[r], c, k;
  function colName(q) { return H ? m[H - 1][q].t : ''; }
  function sameGroup(q) { for (var h = 0; h < H - 1; h++) if (m[h][q].t !== m[h][hc].t) return false; return true; }
  function rowName(i) {   // the attribute values that tell this row apart (no "Total")
    var s = []; for (var q = 0; q < Math.min(M.lvl[i], A); q++) if (m[i][q].t) s.push(m[i][q].t);
    return s;
  }
  var path = rowName(r), title = path.length ? path.join(' \\u00B7 ') : (m[r][0].t || 'Total');
  if (L < A && path.length) title += ' \\u00B7 ' + m[r][L].t;
  /* upper column headers (pivot: the week) */
  var upper = []; for (var h = 0; h < H - 1; h++) if (m[h][hc].t && upper.indexOf(m[h][hc].t) < 0 && m[h][hc].r === h) upper.push(m[h][hc].t);
  var html = '<div class="t-head">' + esc(title) + (upper.length ? ' <span style="opacity:.6;font-weight:normal">(' + esc(upper.join(' \\u00B7 ')) + ')</span>' : '') + '</div><table>';
  var parentName = P >= 0 ? (rowName(P).slice(-1)[0] || 'Total') : '';
  for (c = A; c < M.W; c++) {
    if (!sameGroup(c)) continue;
    var t = m[r][c].t; if (t === '' || t === '-') continue;
    var of = '';
    if (M.ratio[c] >= 0) { var p1 = pctOf(t, m[r][M.ratio[c]].t); if (p1) of = p1 + ' of ' + colName(M.ratio[c]); }
    else if (M.metric[c] && P >= 0) { var p2 = pctOf(t, m[P][c].t); if (p2) of = p2 + ' of ' + parentName; }
    html += '<tr' + (c === hc ? ' class="t-me"' : '') + '><td>' + esc(colName(c)) + '</td><td>' + esc(t) + '</td><td class="t-of">' + esc(of) + '</td></tr>';
  }
  html += '</table>';
  /* breakdown of the hovered column */
  var base = L < A ? r : P, rows = [];
  if (base >= 0) for (k = H; k < m.length; k++) if (M.parent[k] === base) rows.push(k);
  if (rows.length > 1 || (rows.length === 1 && base !== r)) {
    var lv = M.lvl[base], attr = H ? m[H - 1][lv].t : '', bt = m[base][hc].t, bv = parseNum(bt);
    html += '<div class="t-sec">' + esc(colName(hc)) + (attr ? ' by ' + esc(attr) : '') + '</div><table>';
    var shown = rows.slice(0, CONFIG.tipMax);
    if (rows.length > shown.length && rows.indexOf(r) >= shown.length) shown[shown.length - 1] = r;   // keep the hovered row in the list
    shown.forEach(function(i) {
      var v = parseNum(m[i][hc].t), w = !isNaN(v) && bv > 0 ? Math.round(Math.min(1, v / bv) * 48) : 0;
      html += '<tr' + (i === r ? ' class="t-me"' : '') + '><td>' + esc(m[i][lv].t) + '</td><td>' + esc(m[i][hc].t || '\\u2013') + '</td><td class="t-of">' + esc(pctOf(m[i][hc].t, bt)) +
        '</td><td style="width:50px;text-align:left"><span class="t-bar" style="width:' + w + 'px;background:' + CONFIG.barColor + '"></span></td></tr>';
    });
    if (rows.length > shown.length) html += '<tr class="t-sum"><td colspan="4">+ ' + (rows.length - shown.length) + ' more</td></tr>';
    if (base !== r) html += '<tr class="t-sum"><td>' + esc(m[base][lv].t) + '</td><td>' + esc(bt) + '</td><td></td><td></td></tr>';
    html += '</table>';
  }
  if (!tipEl) {
    tipEl = document.createElement('div'); tipEl.className = 'gt-tip-' + uid;
    tipEl.style.background = CONFIG.tipBg; tipEl.style.color = CONFIG.tipColor; tipEl.style.border = '1px solid ' + CONFIG.rowLineColor;
    document.body.appendChild(tipEl);
  }
  tipEl.innerHTML = html; tipEl.style.display = 'block'; tipCell = cell;
  tipMove(ev);
}
function tipMove(ev) {
  if (!tipEl || tipEl.style.display === 'none') return;
  var w = tipEl.offsetWidth, h = tipEl.offsetHeight, x = ev.clientX + 16, y = ev.clientY + 16;
  if (x + w > window.innerWidth - 4) x = ev.clientX - w - 12;
  if (y + h > window.innerHeight - 4) y = Math.max(4, window.innerHeight - h - 4);
  tipEl.style.left = Math.max(4, x) + 'px'; tipEl.style.top = y + 'px';
}
function tipHide() { if (tipEl) tipEl.style.display = 'none'; tipCell = null; }
if (CONFIG.tipShow) {
  scroll.addEventListener('mousemove', function(ev) {
    var e = ev.target; while (e && e !== scroll && e.gtR === undefined) e = e.parentNode;
    if (!e || e === scroll) { tipHide(); return; }
    if (e !== tipCell) tipShow(e, ev); else tipMove(ev);
  });
  scroll.addEventListener('mouseleave', tipHide);
  scroll.addEventListener('scroll', tipHide);
}
/* sticky header rows sit under each other; group values stick just under the header */
function layout() {
  if (!tblEl) return;
  var thead = tblEl.tHead, hh = 0;
  if (thead) {
    for (var i = 0; i < thead.rows.length; i++) {
      var top = thead.rows[i].offsetTop;
      for (var k = 0; k < thead.rows[i].cells.length; k++) thead.rows[i].cells[k].style.top = top + 'px';
    }
    hh = thead.offsetHeight;
  }
  tblEl.stickies.forEach(function(s) { s.style.top = hh + 'px'; });
  /* frozen label columns: left offset of column c = widths of the columns before it (from single-column cells;
     widths, not positions, because a stuck cell is already shifted) */
  var fr = tblEl.frozen || [], wd = [], left = [0], c;
  fr.forEach(function(e) { if (e.gtCs === 1) wd[e.gtC0] = Math.max(wd[e.gtC0] || 0, e.getBoundingClientRect().width); });
  for (c = 0; c < tblEl.model.A; c++) left[c + 1] = left[c] + (wd[c] || 0);
  /* labels wider than 60 % of the card would hide the numbers for good → not frozen (e.g. small card, many levels) */
  var off = left[tblEl.model.A] > scroll.clientWidth * 0.6;
  fr.forEach(function(e) {   // header cells stay sticky to the top either way
    e.style.left = off ? 'auto' : left[e.gtC0] + 'px'; e.style.boxShadow = off ? 'none' : '';
    if (e.tagName === 'TD') e.style.position = off ? 'static' : '';
  });
}

/* ── Attribute chips → the page's Attribute/Metric selector ── */
var selRoot = null, waitTimer = 0, pending = null;
function leaves(rootNode) {
  var out = [], all = rootNode.querySelectorAll('*');
  for (var i = 0; i < all.length; i++) {
    var e = all[i];
    if (e.children.length || e.tagName === 'SCRIPT' || e.tagName === 'STYLE') continue;
    var t = e.textContent.replace(/\\s+/g, ' ').trim();
    if (t && t.length <= 60) out.push({ el: e, t: t });
  }
  return out;
}
/* the selector = the element (outside this card and the grid) that holds the most of the grid's header names */
function findSelector(names) {
  if (selRoot && document.body.contains(selRoot)) return selRoot;
  selRoot = null;
  if (!window.mstrmojo) return null;
  if (CONFIG.selectorName) {
    selRoot = mstrGridFind(CONFIG.selectorName);
    DBG.selFind = ['selector by title "' + CONFIG.selectorName + '"'];
    if (!selRoot) { var a = document.querySelectorAll('[aria-label]'); for (var q = 0; q < a.length; q++) if (a[q].getAttribute('aria-label').indexOf(CONFIG.selectorName) === 0 && !card.contains(a[q])) { selRoot = a[q]; break; } }
    return selRoot;
  }
  var want = {}; names.forEach(function(n) { want[norm(n)] = 1; });
  var score = [], bestN = 1, best = null;
  leaves(document.body).forEach(function(x) {
    if (!want[norm(x.t)] || card.contains(x.el) || (gridBox && gridBox.contains(x.el)) || rootEl.contains(x.el)) return;
    for (var p = x.el.parentNode, d = 0; p && p !== document.body && d < 10; p = p.parentNode, d++) {
      if ((gridBox && p.contains(gridBox)) || p.contains(rootEl)) break;
      var s = null; for (var i = 0; i < score.length; i++) if (score[i].el === p) { s = score[i]; break; }
      if (!s) { s = { el: p, n: {}, c: 0, d: d }; score.push(s); }
      if (!s.n[norm(x.t)]) { s.n[norm(x.t)] = 1; s.c++; }
    }
  });
  score.forEach(function(s) { if (s.c > bestN || (s.c === bestN && best && best.contains(s.el))) { bestN = s.c; best = s.el; } });
  selRoot = best;
  DBG.selFind = ['selector search by names: ' + names.join(', ')];
  score.filter(function(s) { return s.c > 1; }).sort(function(a, b) { return b.c - a.c || a.d - b.d; }).slice(0, 5).forEach(function(s) { DBG.selFind.push('  candidate (' + s.c + ' names): ' + chain(s.el, document.body, 3)); });
  return selRoot;
}
function fire(el) {
  var rc = el.getBoundingClientRect(), o = { bubbles: true, cancelable: true, view: window, button: 0, clientX: rc.left + rc.width / 2, clientY: rc.top + rc.height / 2 };
  ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(function(type) {
    var E = type.indexOf('pointer') === 0 && window.PointerEvent ? window.PointerEvent : MouseEvent;
    el.dispatchEvent(new E(type, o));
  });
}
/* selector items: MSTR link-list items (div.item[aria-label], .selected = ON); otherwise the texts in the selector
   without its own title */
function selItems(sel) {
  var out = [], got = {}, els = sel.querySelectorAll('.item[aria-label]');
  for (var i = 0; i < els.length; i++) {
    var nm = els[i].getAttribute('aria-label').trim();
    if (nm && !got[norm(nm)]) { got[norm(nm)] = 1; out.push({ name: nm, el: els[i], on: els[i].classList.contains('selected') }); }
  }
  if (out.length) return out;
  var title = norm((sel.getAttribute('aria-label') || '').split(',')[0]);
  leaves(sel).forEach(function(x) {
    if (got[norm(x.t)] || norm(x.t) === title || !isNaN(parseNum(x.t))) return;
    got[norm(x.t)] = 1; out.push({ name: x.t, el: x.el, on: null });
  });
  return out;
}
function clickItem(name) {
  if (!selRoot) return false;
  var hit = selItems(selRoot).filter(function(x) { return norm(x.name) === norm(name); })[0];
  if (!hit) { DBG.clicks.push(new Date().toLocaleTimeString() + ' "' + name + '": NOT in the selector'); return false; }
  for (var p = hit.el, d = 0; p && d < 4; p = p.parentNode, d++) {
    var inp = p.querySelector && p.querySelector('input[type=checkbox],input[type=radio]');
    if (inp) { inp.click(); DBG.clicks.push(new Date().toLocaleTimeString() + ' "' + name + '": clicked input ' + desc(inp)); return true; }
    if (p === selRoot) break;
  }
  var target = (hit.el.querySelector && hit.el.querySelector('.item-wrapper')) || hit.el;
  fire(target);
  DBG.clicks.push(new Date().toLocaleTimeString() + ' "' + name + '": clicked ' + chain(target, selRoot, 5));
  return true;
}
var chipState = {}, lastG = null;
function renderChips(g) {
  if (!CONFIG.chipsShow) return '';
  lastG = g;
  var names = [], seen = {}, r, c;
  if (g) for (r = 0; r < g.H; r++) for (c = 0; c < g.W; c++) { var t = g.m[r][c].t; if (t && !seen[norm(t)]) { seen[norm(t)] = 1; names.push(t); } }
  var sel = findSelector(names), si = sel ? selItems(sel) : [], byName = {};
  si.forEach(function(x) { byName[norm(x.name)] = x; });
  var items = list(CONFIG.chipItems);
  if (!items.length) items = si.map(function(x) { return x.name; });
  if (!items.length && !window.mstrmojo) items = ['Granularity', 'Period Label', 'Sales Channel', 'Plan', 'Streaming Partner', 'Product Option'];
  if (sel && CONFIG.selectorHide) { var hb = sel.closest ? (sel.closest('.mstrmojo-VIBox, .mstrmojo-FilterBox') || sel) : sel; if (hb.style.visibility !== 'hidden') hb.style.visibility = 'hidden'; }
  chipsEl.textContent = '';
  items.forEach(function(name) {
    var it = byName[norm(name)], on;
    if (!window.mstrmojo && chipState[norm(name)] !== undefined) on = chipState[norm(name)];   // configurator preview
    else if (it && it.on !== null) on = it.on;                                                // selector says (switches at once)
    else on = !!seen[norm(name)];                                                             // in the grid header
    var ch = div('gt-chip', chipsEl); ch.textContent = name; ch.title = (on ? 'Hide ' : 'Show ') + name;
    if (pending === name) ch.classList.add('gt-wait-' + uid);
    ch.style.background = on ? CONFIG.chipOnBg : CONFIG.chipOffBg; ch.style.color = on ? CONFIG.chipOnColor : CONFIG.chipOffColor;
    ch.addEventListener('click', function(e) {
      e.stopPropagation();
      if (!window.mstrmojo) { chipState[norm(name)] = !on; renderChips(g); return; }   // configurator preview: look only
      if (pending) return;
      findSelector(names);
      if (!clickItem(name)) { showDbg(); setWarn('"' + name + '" not found in the Attribute/Metric selector' + (CONFIG.selectorName ? ' "' + CONFIG.selectorName + '"' : ' \\u2014 set its title in the configuration')); return; }
      pending = name; ch.classList.add('gt-wait-' + uid); showDbg();
      /* the selector marks the item at once → show it on the chip before the grid has reloaded */
      setTimeout(function() { renderChips(lastG); }, 150);
      setTimeout(function() { renderChips(lastG); }, 700);
      clearTimeout(waitTimer);
      waitTimer = setTimeout(function() { pending = null; renderChips(lastG); }, 8000);
    });
  });
  chipsEl.style.display = items.length ? '' : 'none';
  if (sel) DBG.sel = DBG.selFind.concat(['selector found: ' + chain(sel, document.body, 3), 'selector items: ' + si.map(function(x) { return x.name + (x.on ? ' [ON]' : x.on === false ? ' [off]' : ''); }).join(' | ').slice(0, 500), 'chips: ' + items.join(' | ')]);
  else if (window.mstrmojo) DBG.sel = DBG.selFind.concat(['selector NOT found']);
  if (window.mstrmojo && !sel) return 'Attribute/Metric selector not found' + (CONFIG.selectorName ? ': "' + CONFIG.selectorName + '"' : ' \\u2014 set its title in the configuration');
  return '';
}

/* ── Download: the grid's data as an Excel file (.xlsx made here, no library) ──
   Rows as in the grid (Total rows included), group values repeated on every row so Excel can filter. */
function crc32(b) {
  var t = crc32.t; if (!t) { t = crc32.t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } }
  var x = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) x = t[(x ^ b[i]) & 255] ^ (x >>> 8);
  return (x ^ 0xFFFFFFFF) >>> 0;
}
function zipStore(files) {   // [{ name, text }] → Uint8Array (zip, no compression)
  var enc = new TextEncoder(), parts = [], central = [], off = 0;
  function u16(n) { return [n & 255, (n >>> 8) & 255]; }
  function u32(n) { return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]; }
  files.forEach(function(f) {
    var nm = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
    var common = [].concat(u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(nm.length));
    var local = new Uint8Array([].concat(u32(0x04034B50), common, u16(0)));
    parts.push(local, nm, data);
    central.push(new Uint8Array([].concat(u32(0x02014B50), u16(20), common, u16(0), u16(0), u16(0), u16(0), u32(0), u32(off))), nm);
    off += local.length + nm.length + data.length;
  });
  var csize = central.reduce(function(a, p) { return a + p.length; }, 0);
  var end = new Uint8Array([].concat(u32(0x06054B50), u16(0), u16(0), u16(files.length), u16(files.length), u32(csize), u32(off), u16(0)));
  var all = parts.concat(central, [end]), len = all.reduce(function(a, p) { return a + p.length; }, 0), out = new Uint8Array(len), pos = 0;
  all.forEach(function(p) { out.set(p, pos); pos += p.length; });
  return out;
}
function xlsxOf(M) {
  var m = M.m, A = M.A, H = M.H, W = M.W, rows = [], widths = [];
  function xe(s) { return String(s).replace(/[&<>"]/g, function(ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); }
  function colRef(c) { var s = ''; c++; while (c) { var d = (c - 1) % 26; s = String.fromCharCode(65 + d) + s; c = (c - d - 1) / 26; } return s; }
  for (var r = 0; r < m.length; r++) {
    var head = r < H, tot = !head && M.lvl[r] < A, cells = '';
    for (var c = 0; c < W; c++) {
      var o = m[r][c], t = o.t;
      if (head ? (o.r !== r || o.c !== c) && o.r >= 0 : c > 0 && m[r][c - 1] === o && c >= M.lvl[r]) t = '';   // spanned header cell / rest of a Total cell
      if (t === '') continue;
      widths[c] = Math.max(widths[c] || 8, Math.min(50, t.length + 2));
      var ref = colRef(c) + (r + 1), st = head || tot ? ' s="1"' : '', n = c >= A && !head ? parseNum(t) : NaN;
      cells += isNaN(n) ? '<c r="' + ref + '" t="inlineStr"' + st + '><is><t>' + xe(t) + '</t></is></c>' : '<c r="' + ref + '"' + st + '><v>' + n + '</v></c>';
    }
    rows.push('<row r="' + (r + 1) + '">' + cells + '</row>');
  }
  var cols = ''; for (c = 0; c < W; c++) cols += '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + (widths[c] || 8) + '" customWidth="1"/>';
  var X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  var NS = 'http://schemas.openxmlformats.org/', REL = NS + 'officeDocument/2006/relationships';
  return zipStore([
    { name: '[Content_Types].xml', text: X + '<Types xmlns="' + NS + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
    { name: '_rels/.rels', text: X + '<Relationships xmlns="' + NS + 'package/2006/relationships"><Relationship Id="rId1" Type="' + REL + '/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', text: X + '<workbook xmlns="' + NS + 'spreadsheetml/2006/main" xmlns:r="' + REL + '"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', text: X + '<Relationships xmlns="' + NS + 'package/2006/relationships"><Relationship Id="rId1" Type="' + REL + '/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' + REL + '/styles" Target="styles.xml"/></Relationships>' },
    { name: 'xl/styles.xml', text: X + '<styleSheet xmlns="' + NS + 'spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' },
    { name: 'xl/worksheets/sheet1.xml', text: X + '<worksheet xmlns="' + NS + 'spreadsheetml/2006/main">' +
      (H ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="' + H + '" topLeftCell="A' + (H + 1) + '" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '') +
      '<cols>' + cols + '</cols><sheetData>' + rows.join('') + '</sheetData>' + (H ? '<autoFilter ref="A' + H + ':' + colRef(W - 1) + m.length + '"/>' : '') + '</worksheet>' }
  ]);
}
function download() {
  var M = tblEl && tblEl.model; if (!M) return;
  var d = new Date(), p = function(n) { return (n < 10 ? '0' : '') + n; };
  var name = (CONFIG.dlName || CONFIG.title || CONFIG.gridName || 'data').replace(/[<>:"/|?*]/g, '_') + ' ' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '.xlsx';
  var blob = new Blob([xlsxOf(M)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  if (window.navigator.msSaveOrOpenBlob) { window.navigator.msSaveOrOpenBlob(blob, name); return; }
  var a = document.createElement('a'), url = URL.createObjectURL(blob);
  a.href = url; a.download = name; a.style.display = 'none'; document.body.appendChild(a); a.click();
  setTimeout(function() { URL.revokeObjectURL(url); a.parentNode.removeChild(a); }, 1000);
}
if (CONFIG.dlShow) {
  var dlBtn = div('gt-exp', head, 'span'); dlBtn.title = 'Download data (Excel)';
  dlBtn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><polyline points="7 10 12 15 17 10"/><path d="M4 17v3h16v-3"/></svg>';
  dlBtn.addEventListener('click', function(e) { e.stopPropagation(); download(); });
}

/* ── Expand: move the card into a centered overlay ── */
var expanded = false, backdrop = null;
if (CONFIG.expandShow) {
  var EXPAND_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';
  var CLOSE_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>';
  var expBtn = div('gt-exp', head, 'span'); expBtn.title = 'Expand'; expBtn.innerHTML = EXPAND_SVG;
  backdrop = div('gt-backdrop');
  var modal = div('gt-modal', backdrop);
  modal.style.width = CONFIG.expandSize + 'vw'; modal.style.height = CONFIG.expandSize + 'vh';
  var setExpanded = function(on) {
    expanded = on;
    if (on) { document.body.appendChild(backdrop); modal.appendChild(card); card.classList.add('gt-big-' + uid); expBtn.innerHTML = CLOSE_SVG; expBtn.title = 'Close'; }
    else { rootEl.appendChild(card); if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop); card.classList.remove('gt-big-' + uid); expBtn.innerHTML = EXPAND_SVG; expBtn.title = 'Expand'; }
    layout();
  };
  expBtn.addEventListener('click', function(e) { e.stopPropagation(); setExpanded(!expanded); });
  backdrop.addEventListener('mousedown', function(e) { if (e.target === backdrop) setExpanded(false); });
  document.addEventListener('keydown', function(e) { if (expanded && (e.key === 'Escape' || e.keyCode === 27)) setExpanded(false); });
}
if (!CONFIG.title && !CONFIG.chipsShow) { var sp = div('gt-sp'); head.insertBefore(sp, loadEl); }

/* ── Diagnostics panel ── */
var dbgTa = null;
if (CONFIG.debugShow) {
  var dbg = div('gt-dbg', card), bar = document.createElement('div'); dbg.appendChild(bar);
  bar.appendChild(document.createTextNode('DIAGNOSTICS \\u2014 click a chip, wait 2 s, then '));
  var cp = document.createElement('button'); cp.type = 'button'; cp.textContent = 'Copy'; bar.appendChild(cp);
  var cpMsg = document.createElement('span'); cpMsg.style.marginLeft = '8px'; bar.appendChild(cpMsg);
  dbgTa = document.createElement('textarea'); dbgTa.readOnly = true; dbg.appendChild(dbgTa);
  cp.addEventListener('click', function(e) {
    e.stopPropagation(); dbgTa.focus(); dbgTa.select();
    var ok = false; try { ok = document.execCommand('copy'); } catch (x) {}
    cpMsg.textContent = ok ? 'copied' : 'select all + Ctrl+C';
    setTimeout(function() { cpMsg.textContent = ''; }, 2000);
  });
  dbg.addEventListener('mousedown', function(e) { e.stopPropagation(); });
  dbg.addEventListener('keydown', function(e) { e.stopPropagation(); });
}
function speedLines() {
  var o = [], b = gridBox && gridBox.mstrLoadStats;
  o.push('scrolling the source grid: ' + (b || 'no statistics (a container with an older version on this page may have done the loading: update them all)'));
  o.push(loadLog.t0 ? 'seen by this table: loading ' + (loadLog.t1 ? 'took ' + ((loadLog.t1 - loadLog.t0) / 1000).toFixed(1) + ' s' : 'running for ' + ((Date.now() - loadLog.t0) / 1000).toFixed(1) + ' s') : 'this table saw no loading (the grid was complete when it started, or the loading is done by something else)');
  o = o.concat(loadLog.samples.slice(-40));
  o.push('this table: ' + perf.runs + ' readings (avg ' + (perf.runs ? Math.round(perf.read / perf.runs) : 0) + ' ms, max ' + perf.maxRead + ' ms), ' + perf.drawn + ' drawings (avg ' + (perf.drawn ? Math.round(perf.draw / perf.drawn) : 0) + ' ms, max ' + perf.maxDraw + ' ms)');
  return o;
}
function showDbg(warn) {
  if (!dbgTa) return;
  dbgTa.value = ['== GRID TABLE ' + new Date().toLocaleTimeString() + ' | mstrmojo: ' + !!window.mstrmojo + (warn ? ' | WARNING: ' + warn : '')]
    .concat(['== GRID'], DBG.grid, ['== SORT / TODAY', 'sort: ' + (tblEl && tblEl.model && tblEl.model.sort ? 'column ' + tblEl.model.sort.c + ' ' + (tblEl.model.sort.dir > 0 ? 'ascending' : 'descending') : 'none')], DBG.pos, ['== SPEED'], speedLines(), ['== SELECTOR'], DBG.sel, ['== CHIP CLICKS'], DBG.clicks.slice(-12)).join('\\n');
}

/* ── Load, re-load when the source grid re-renders (page selector / chip / filter change) ── */
var lastSig = null, emptyEl = null;
function load() {
  var p0 = Date.now(), res = readGrid(), g = res.g;
  var sig = g ? g.H + '|' + g.A + '|' + g.m.map(function(row) { return row.map(function(o) { return o.t + '@' + o.r + ',' + o.c; }).join('\\u0001'); }).join('\\u0002') : 'x' + res.warn;
  var p1 = Date.now(); perf.runs++; perf.read += p1 - p0; perf.maxRead = Math.max(perf.maxRead, p1 - p0);
  var chipWarn = renderChips(g);
  setWarn(res.warn || chipWarn);
  showDbg(res.warn || chipWarn);
  if (sig === lastSig) return;
  lastSig = sig; curG = g;
  if (!touchedSc) wantCenter = true;   // new data: today in the middle once everything is loaded (not when the user has scrolled)
  if (pending) { pending = null; clearTimeout(waitTimer); }
  var st = scroll.scrollTop, sl = scroll.scrollLeft;
  if (emptyEl) { scroll.removeChild(emptyEl); emptyEl = null; }
  if (g && g.m.length > g.H) render(g);
  else {
    if (tblEl && tblEl.parentNode) tblEl.parentNode.removeChild(tblEl);
    tblEl = null; emptyEl = div('gt-empty', scroll); emptyEl.textContent = res.warn || 'No data';
  }
  var p2 = Date.now(); perf.drawn++; perf.draw += p2 - p1; perf.maxDraw = Math.max(perf.maxDraw, p2 - p1);
  scroll.scrollTop = st; scroll.scrollLeft = sl;
  if (wantCenter && !isLoading()) { centerToday(); showDbg(); }
}
if (window.ResizeObserver) new ResizeObserver(function() { requestAnimationFrame(layout); }).observe(scroll);
load();
setTimeout(layout, 300);
if (window.mstrmojo) mstrGridWatch(load, 'gt-card-' + uid, true);
})();
<\/script>
</body>
</html>`;
  }
},

// ══════════════════════════════════════════════════════════════
// 22. SWITCH MATRIX
// ══════════════════════════════════════════════════════════════
{
  id: 'switch-matrix',
  name: 'Switch Matrix',
  hasPreview: true,
  description: 'Matrix of switches between partners (rows = from, columns = to), colored by a threshold scale. On the diagonal (same partner, another option) it also counts upgrades, downgrades and unknown changes. Data from a grid on the page (page selectors work); only the newest period is shown.',
  effectDescription: 'Reads a grid with one row per period + source partner + sink partner (+ source / sink option and their levels) and one metric (switches). Only the newest period in the grid is used (periods are never added up). Each cell shows the number of switches from the row partner to the column partner, "—" when there were none. In the diagonal (same partner, a different option) the cell also shows how many of them were upgrades ↑, downgrades ↓ and unknown ?; that is decided by the option levels (columns computed in SQL: higher sink level = upgrade; level -1 or equal levels = unknown). A switch from or to "No option selected" is an ordinary cell. Hover shows the option pairs behind a cell. Preview uses made-up data.',
  groups: [
    { name: 'Basic', open: true, fields: [
      { key: 'title',          label: 'Title (empty = none)',             type: 'text',    default: 'Switch matrix · from (rows) → to (columns)' },
      { key: 'titleSuffix',    label: 'Text after the title; [[Period]] = the period shown, empty = none', type: 'text', default: '[[Period]]' },
      { key: 'helpId',         label: 'Help Overlay ID (leave empty to skip)', type: 'text', default: '' },
    ]},
    { name: 'Grid data', open: true, fields: [
      { key: 'gridName',       label: 'Grid: title (aria-label)',         type: 'text',    default: 'DS Option Switches' },
      { key: 'periodColumn',   label: 'Period column (header name; the newest period is used; empty = use all rows)', type: 'text', default: 'Period Label' },
      { key: 'sourceColumn',   label: 'Source partner column (header name)', type: 'text', default: 'source_partner' },
      { key: 'sinkColumn',     label: 'Sink partner column (header name)', type: 'text',   default: 'sink_partner' },
      { key: 'metricColumn',   label: 'Metric column (header name; empty = first metric)', type: 'text', default: 'switches' },
      { key: 'totalLabel',     label: 'Total row text (these rows are skipped)', type: 'text', default: 'Total' },
      { key: 'gridHide',       label: 'Grid: hide it (stays on the page as data source)', type: 'boolean', default: false },
    ]},
    { name: 'Option levels (upgrade / downgrade)', open: true, fields: [
      { key: 'sourceLevelColumn',  label: 'Source level column (header name; 1 = lowest, -1 = unknown; empty = no up / down)', type: 'text', default: 'source_level' },
      { key: 'sinkLevelColumn',    label: 'Sink level column (header name)', type: 'text',  default: 'sink_level' },
      { key: 'sourceOptionColumn', label: 'Source option column (header name; hover only, empty = none)', type: 'text', default: 'source_option' },
      { key: 'sinkOptionColumn',   label: 'Sink option column (header name; hover only, empty = none)', type: 'text', default: 'sink_option' },
      { key: 'upColor',        label: 'Upgrade color',                    type: 'color',   default: '#5FD08A' },
      { key: 'downColor',      label: 'Downgrade color',                  type: 'color',   default: '#FF7A6B' },
      { key: 'unkColor',       label: 'Unknown change color',             type: 'color',   default: '#C9C9C9' },
    ]},
    { name: 'Partners (rows and columns, in this order)', open: true, fields: [
      { key: 'p1Name',         label: 'Partner 1 — text in the grid', type: 'text',   default: 'Netflix' },
      { key: 'p1Label',        label: 'Partner 1 — label shown (empty = same)', type: 'text', default: '' },
      { key: 'p1Color',        label: 'Partner 1 — color',           type: 'color',   default: '#FF8C2B' },
      { key: 'p2Name',         label: 'Partner 2 — text in the grid', type: 'text',   default: 'Disney+' },
      { key: 'p2Label',        label: 'Partner 2 — label shown (empty = same)', type: 'text', default: '' },
      { key: 'p2Color',        label: 'Partner 2 — color',           type: 'color',   default: '#8B8BFF' },
      { key: 'p3Name',         label: 'Partner 3 — text in the grid', type: 'text',   default: 'HBO Max' },
      { key: 'p3Label',        label: 'Partner 3 — label shown (empty = same)', type: 'text', default: '' },
      { key: 'p3Color',        label: 'Partner 3 — color',           type: 'color',   default: '#DAD52B' },
      { key: 'p4Name',         label: 'Partner 4 — text in the grid', type: 'text',   default: 'No option selected' },
      { key: 'p4Label',        label: 'Partner 4 — label shown (empty = same)', type: 'text', default: 'No option' },
      { key: 'p4Color',        label: 'Partner 4 — color',           type: 'color',   default: '#8F8F8F' },
      { key: 'p5Name',         label: 'Partner 5 — text in the grid', type: 'text',   default: '' },
      { key: 'p5Label',        label: 'Partner 5 — label shown (empty = same)', type: 'text', default: '' },
      { key: 'p5Color',        label: 'Partner 5 — color',           type: 'color',   default: '#24DBC9' },
      { key: 'otherColors',    label: 'Colors of partners not listed above, ";"-separated', type: 'text', default: '#3FA9D0; #9A8FC4; #4CAF7A; #C9796B' },
      { key: 'noneName',       label: 'Partner meaning "no option" (its own diagonal cell is a dot: nobody switches from nothing to nothing)', type: 'text', default: 'No option selected' },
    ]},
    { name: 'Colour scale', open: true, fields: [
      { key: 'autoThresholds', label: 'Automatic scale: thresholds are percentiles of the numbers shown (a few huge cells do not flatten the rest)', type: 'boolean', default: true },
      { key: 'autoSteps',      label: 'Automatic scale: number of color steps', type: 'number', default: 6, min: 2, max: 12 },
      { key: 'thresholds',     label: 'Fixed thresholds (used when the automatic scale is off), ";"-separated ascending (a cell gets the next color at each one)', type: 'text', default: '1; 5; 10; 25; 50; 100' },
      { key: 'lowColor',       label: 'Color of the lowest step',         type: 'color',   default: '#1F4F4B' },
      { key: 'highColor',      label: 'Color of the highest step',        type: 'color',   default: '#24DBC9' },
      { key: 'zeroBg',         label: 'Cell with no switches',            type: 'color',   default: '#243030' },
      { key: 'noneBg',         label: 'Diagonal cell that cannot happen', type: 'color',   default: '#161616' },
      { key: 'emptyText',      label: 'Text in a cell with no switches',  type: 'text',    default: '—' },
      { key: 'legendShow',     label: 'Show legend under the matrix',     type: 'boolean', default: true },
      { key: 'legendLow',      label: 'Legend: left text',                type: 'text',    default: 'Fewer' },
      { key: 'legendHigh',     label: 'Legend: right text',               type: 'text',    default: 'More switches · threshold colour scale' },
      { key: 'summaryShow',    label: 'Show the sum of upgrades / downgrades / unknown (same partner) in the legend row', type: 'boolean', default: true },
    ]},
    { name: 'Layout', open: false, fields: [
      { key: 'titleFontSize',  label: 'Title font size (px)',             type: 'number',  default: 13, min: 8, max: 24 },
      { key: 'headerFontSize', label: 'Partner label font size (px)',     type: 'number',  default: 13, min: 8, max: 24 },
      { key: 'valueFontSize',  label: 'Number font size (px)',            type: 'number',  default: 22, min: 10, max: 48 },
      { key: 'detailFontSize', label: 'Up / down font size (px)',         type: 'number',  default: 12, min: 8, max: 24 },
      { key: 'cellGap',        label: 'Gap between cells (px)',           type: 'number',  default: 6, min: 0, max: 20 },
      { key: 'cellRadius',     label: 'Cell corner radius (px)',          type: 'number',  default: 5, min: 0, max: 20 },
    ]},
    { name: 'Hover summary', open: false, fields: [
      { key: 'tipShow',        label: 'Show a summary when the mouse is over a cell', type: 'boolean', default: true },
      { key: 'tipMax',         label: 'Option pairs listed at most',      type: 'number',  default: 8, min: 3, max: 30 },
    ]},
    { name: 'Card', open: false, fields: [
      { key: 'titleColor',     label: 'Title color',                      type: 'color',   default: '#CFCFCF' },
      { key: 'suffixColor',    label: 'Text after the title: color',      type: 'color',   default: '#24DBC9' },
      { key: 'legendColor',    label: 'Legend text color',                type: 'color',   default: '#9A9A9A' },
      { key: 'bgColor',        label: 'Background',                       type: 'color',   default: '#1C1C1C' },
      { key: 'bgTransparent',  label: 'Transparent background',           type: 'boolean', default: false },
      { key: 'borderShow',     label: 'Show border',                      type: 'boolean', default: true },
      { key: 'borderColor',    label: 'Border color',                     type: 'color',   default: '#2E2E2E' },
    ]},
  ],
  mstrVars: [],
  generateCode(c, v) {
    var J = JSON.stringify;
    var partners = [1, 2, 3, 4, 5].map(function(i) { return `  { name: ${J(c['p' + i + 'Name'])}, label: ${J(c['p' + i + 'Label'])}, color: ${J(c['p' + i + 'Color'])} }`; }).join(',\n');
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style id="style-INSTANCE">
/* ═══════════════════════════════════════════════════════════════
   SWITCH MATRIX — MicroStrategy HTML Container
   Styles are scoped via INSTANCE placeholder (replaced at runtime).
   ═══════════════════════════════════════════════════════════════ */
.sm-card-INSTANCE { position:absolute; top:5px; left:5px; right:5px; bottom:5px; box-sizing:border-box; border-radius:8px; padding:14px 18px 12px; display:flex; flex-direction:column; overflow:hidden; font-family:Tahoma, Arial, sans-serif; }
.sm-title-INSTANCE { flex-shrink:0; margin-bottom:10px; letter-spacing:1.6px; text-transform:uppercase; font-weight:bold; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.sm-body-INSTANCE { position:relative; flex:1; min-height:0; display:grid; }
.sm-h-INSTANCE { display:flex; align-items:center; letter-spacing:1.4px; text-transform:uppercase; font-weight:bold; white-space:nowrap; min-width:0; }
.sm-hc-INSTANCE { justify-content:center; padding-bottom:4px; }
.sm-hr-INSTANCE { padding-right:14px; }
.sm-cell-INSTANCE { display:flex; flex-direction:column; align-items:center; justify-content:center; min-width:0; min-height:0; overflow:hidden; }
.sm-num-INSTANCE { font-weight:bold; line-height:1.1; }
.sm-det-INSTANCE { display:flex; gap:8px; margin-top:4px; padding:1px 8px; border-radius:9px; background:rgba(0,0,0,0.42); font-weight:bold; line-height:1.4; white-space:nowrap; }
.sm-legend-INSTANCE { display:flex; align-items:center; gap:10px; flex-shrink:0; margin-top:10px; white-space:nowrap; }
.sm-scale-INSTANCE { display:flex; width:240px; max-width:35%; height:12px; flex-shrink:0; }
.sm-sum-INSTANCE { margin-left:auto; display:flex; gap:14px; }
.sm-empty-INSTANCE { position:absolute; top:0; left:0; right:0; bottom:0; display:flex; align-items:center; justify-content:center; font-size:12px; color:#8F8F8F; text-align:center; padding:0 20px; }
.sm-tip-INSTANCE { position:fixed; z-index:99999; background:#151E2B; border:1px solid rgba(74,158,191,0.3); border-radius:5px; padding:7px 10px; font-family:Tahoma, Arial, sans-serif; font-size:11px; line-height:1.5; color:#DEDEDE; white-space:nowrap; pointer-events:none; display:none; }
.sm-tip-INSTANCE td { padding:0 0 0 12px; text-align:right; }
.sm-tip-INSTANCE td:first-child { padding:0; text-align:left; }
</style>
</head>
<body>
<!-- Data come from the grid named in CONFIG.gridName: period, source partner, sink partner, (options and levels), one metric. -->
<div id="sm-root-INSTANCE"></div>
<script>
(function() {
/* ═══════════════════════════════════════════════════════════════
   CONFIGURATION — edit values below
   ═══════════════════════════════════════════════════════════════ */
var CONFIG = {
  gridName:           ${J(c.gridName)},           // grid title (aria-label)
  periodColumn:       ${J(c.periodColumn)},       // header name, '' = all rows; only the newest period is used
  sourceColumn:       ${J(c.sourceColumn)},       // header name
  sinkColumn:         ${J(c.sinkColumn)},         // header name
  metricColumn:       ${J(c.metricColumn)},       // header name, '' = first metric
  totalLabel:         ${J(c.totalLabel)},         // rows with this text are skipped
  gridHide:           ${c.gridHide},
  sourceLevelColumn:  ${J(c.sourceLevelColumn)},  // option level (1 = lowest, -1 = unknown), '' = no up / down
  sinkLevelColumn:    ${J(c.sinkLevelColumn)},
  sourceOptionColumn: ${J(c.sourceOptionColumn)}, // for the hover summary, '' = none
  sinkOptionColumn:   ${J(c.sinkOptionColumn)},
  upColor:            ${J(c.upColor)},
  downColor:          ${J(c.downColor)},
  unkColor:           ${J(c.unkColor)},
  otherColors:        ${J(c.otherColors)},
  noneName:           ${J(c.noneName)},           // partner "No option selected"
  autoThresholds:     ${c.autoThresholds},        // true = percentiles of the numbers shown, false = the fixed thresholds below
  autoSteps:          ${c.autoSteps},             // color steps of the automatic scale
  thresholds:         ${J(c.thresholds)},         // fixed thresholds, ";"-separated, ascending
  lowColor:           ${J(c.lowColor)},
  highColor:          ${J(c.highColor)},
  zeroBg:             ${J(c.zeroBg)},
  noneBg:             ${J(c.noneBg)},
  emptyText:          ${J(c.emptyText)},
  legendShow:         ${c.legendShow},
  legendLow:          ${J(c.legendLow)},
  legendHigh:         ${J(c.legendHigh)},
  summaryShow:        ${c.summaryShow},
  title:              ${J(c.title)},
  titleSuffix:        ${J(c.titleSuffix)},        // [[Period]] = the period shown
  titleFontSize:      ${c.titleFontSize},
  headerFontSize:     ${c.headerFontSize},
  valueFontSize:      ${c.valueFontSize},
  detailFontSize:     ${c.detailFontSize},
  cellGap:            ${c.cellGap},
  cellRadius:         ${c.cellRadius},
  tipShow:            ${c.tipShow},
  tipMax:             ${c.tipMax},
  titleColor:         ${J(c.titleColor)},
  suffixColor:        ${J(c.suffixColor)},
  legendColor:        ${J(c.legendColor)},
  bgColor:            ${c.bgTransparent ? "'transparent'" : J(c.bgColor)},
  borderShow:         ${c.borderShow},
  borderColor:        ${J(c.borderColor)},
  partners: [   // rows and columns in this order; name = text in the grid
${partners}
  ],
};
/* ═══════════════════════════════════════════════════════════════ */
var uid = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
var styleEl = document.getElementById('style-INSTANCE');
if (styleEl) { styleEl.id = 'style-' + uid; styleEl.textContent = styleEl.textContent.split('INSTANCE').join(uid); }
var rootEl = document.getElementById('sm-root-INSTANCE');
if (rootEl) rootEl.id = 'sm-root-' + uid;

${GRID_JS}
${PERIOD_JS}
/* ── Data ─────────────────────────────────────────────────────── */
${NUM_JS}
function parseNum(s) {
  s = String(s).split(' ').join('').split(String.fromCharCode(160)).join('').split('%').join('');
  s = numNorm(s);
  return /^[-+]?([0-9]+([.][0-9]*)?|[.][0-9]+)$/.test(s) ? parseFloat(s) : NaN;
}
function norm(s) { return String(s).trim().toLowerCase(); }
function list(s) { return String(s).split(';').map(function(x) { return x.trim(); }).filter(Boolean); }
var AUTO = !!CONFIG.autoThresholds;
var THR = [];   // set in mount(): fixed list or percentiles of the cells shown
/* configurator preview (no grid there): made-up switches in the newest period */
function previewRows() {
  var out = [];
  function add(s, k, so, ko, sl, kl, v) { out.push({ p: '2026-12-14', s: s, k: k, so: so, ko: ko, sl: sl, kl: kl, v: v }); }
  add('Netflix', 'Netflix', 'NETFLIX STANDARD M.W. BY TELEK. (INKL)S+', 'NETFLIX STANDARD UPGRADE S+ BY TELEKOM', 1, 2, 2);
  add('Netflix', 'Netflix', 'NETFLIX STANDARD M.W. BY TELEK. (INKL)S+', 'NETFLIX PREMIUM UPGRADE S+ BY TELEKOM', 1, 3, 3);
  add('Netflix', 'Netflix', 'NETFLIX PREMIUM UPGRADE S+ BY TELEKOM', 'NETFLIX STANDARD UPGRADE S+ BY TELEKOM', 3, 2, 1);
  add('Netflix', 'Disney+', 'NETFLIX STANDARD M.W. BY TELEK. (INKL)S+', 'DISNEY+ STANDARD M.W. BY TELEK. (INKL)S+', 1, 1, 4);
  add('Disney+', 'Netflix', 'DISNEY+ STANDARD M.W. BY TELEK. (INKL)S+', 'NETFLIX STANDARD M.W. BY TELEK. (INKL)S+', 1, 1, 12);
  add('Disney+', 'Disney+', 'DISNEY+ STANDARD M.W. BY TELEK. (INKL)S+', 'DISNEY+ STANDARD UPGRADES+ BY TELEKOM', 1, 2, 6);
  add('Disney+', 'HBO Max', 'DISNEY+ STANDARD M.W. BY TELEK. (INKL)S+', 'HBO MAX BASIS M.W. BY TELEKOM (INKL.)S+', 1, 1, 27);
  add('HBO Max', 'HBO Max', 'HBO MAX BASIS M.W. BY TELEKOM (INKL.)S+', 'HBO MAX STANDARD UPGRADE S+ BY TELEKOM', 1, 2, 9);
  add('HBO Max', 'HBO Max', 'HBO MAX STANDARD UPGRADE S+ BY TELEKOM', 'HBO MAX BASIS M.W. BY TELEKOM (INKL.)S+', 2, 1, 4);
  add('HBO Max', 'Disney+', 'HBO MAX BASIS M.W. BY TELEKOM (INKL.)S+', 'DISNEY+ STANDARD M.W. BY TELEK. (INKL)S+', 1, 1, 3);
  add('No option selected', 'Netflix', 'N/A', 'NETFLIX STANDARD M.W. BY TELEK. (INKL)S+', 0, 1, 74);
  add('No option selected', 'Netflix', 'N/A', 'NETFLIX STANDARD UPGRADE S+ BY TELEKOM', 0, 2, 12);
  add('No option selected', 'Disney+', 'N/A', 'DISNEY+ STANDARD M.W. BY TELEK. (INKL)S+', 0, 1, 37);
  add('No option selected', 'HBO Max', 'N/A', 'HBO MAX BASIS M.W. BY TELEKOM (INKL.)S+', 0, 1, 18);
  add('Netflix', 'No option selected', 'NETFLIX STANDARD M.W. BY TELEK. (INKL)S+', 'N/A', 1, 0, 8);
  add('Disney+', 'No option selected', 'DISNEY+ STANDARD M.W. BY TELEK. (INKL)S+', 'N/A', 1, 0, 3);
  return out;
}
/* level of an option: a number; anything else = unknown (-1) */
function lvl(s) { var x = parseNum(s == null ? '' : s); return isNaN(x) ? -1 : x; }
/* returns { period, partners: [{ name, label, color, none }], cells[i][j] = { v, up, down, unk, pairs }, sum: { up, down, unk }, warn } */
function readData() {
  var g = mstrGridRead(CONFIG.gridName, true, CONFIG.gridHide), raw = [], warn = '';
  function fail(w) { return { period: '', partners: [], cells: [], sum: { up: 0, down: 0, unk: 0 }, warn: w }; }
  if (!g) {
    if (window.mstrmojo) return fail('Grid "' + CONFIG.gridName + '" not found on this page \\u2014 check its title');
    raw = previewRows();
  } else if (!g.rows.length) return fail(g.warn);
  else {
    var ac = g.attrCols;
    var col = function(name) { return name ? mstrGridCol(ac, name) : -1; };
    var pc = col(CONFIG.periodColumn), sc = col(CONFIG.sourceColumn), kc = col(CONFIG.sinkColumn);
    var slc = col(CONFIG.sourceLevelColumn), klc = col(CONFIG.sinkLevelColumn), soc = col(CONFIG.sourceOptionColumn), koc = col(CONFIG.sinkOptionColumn);
    var mc = CONFIG.metricColumn ? mstrGridCol(g.cols, CONFIG.metricColumn) : 0;
    var miss = [];
    if (CONFIG.periodColumn && pc < 0) miss.push(CONFIG.periodColumn);
    if (sc < 0) miss.push(CONFIG.sourceColumn || 'source partner column');
    if (kc < 0) miss.push(CONFIG.sinkColumn || 'sink partner column');
    if (mc < 0) miss.push(CONFIG.metricColumn);
    if (miss.length) return fail('Not in grid "' + CONFIG.gridName + '": ' + miss.join(', ') + ' (has: ' + ac.concat(g.cols).join(', ') + ')');
    if ((CONFIG.sourceLevelColumn && slc < 0) || (CONFIG.sinkLevelColumn && klc < 0)) warn = 'Level column not in the grid \\u2014 upgrades and downgrades are counted as unknown';
    var tot = norm(CONFIG.totalLabel), bad = 0;
    g.rows.forEach(function(r) {
      var p = pc >= 0 ? r.attrs[pc] || '' : '', s = r.attrs[sc] || '', t = r.attrs[kc] || '';
      if (!s || !t || (tot && (norm(p) === tot || norm(s) === tot || norm(t) === tot))) return;
      var x = parseNum(r.vals[mc]);
      if (isNaN(x) || x < 0) { bad++; x = 0; }
      raw.push({ p: p, s: s, k: t, so: soc >= 0 ? r.attrs[soc] || '' : '', ko: koc >= 0 ? r.attrs[koc] || '' : '', sl: slc >= 0 ? lvl(r.attrs[slc]) : -1, kl: klc >= 0 ? lvl(r.attrs[klc]) : -1, v: x });
    });
    if (bad) warn = (warn ? warn + '; ' : '') + bad + ' value(s) are not positive numbers \\u2014 counted as 0';
  }
  /* only the newest period: by time when every label is a known period, otherwise the last one in the grid */
  var labels = [], seen = {};
  raw.forEach(function(r) { if (!seen['_' + r.p]) { seen['_' + r.p] = 1; labels.push(r.p); } });
  var period = labels.length ? labels[labels.length - 1] : '';
  var ps = labels.map(function(l) { return { l: l, p: periodParse(l) }; });
  if (ps.length && ps.every(function(x) { return x.p && x.p.kind === ps[0].p.kind; })) period = ps.sort(function(a, b) { return a.p.no - b.p.no; })[ps.length - 1].l;
  if (labels.length > 1) raw = raw.filter(function(r) { return r.p === period; });
  /* listed partners first, then the others in grid order */
  var plist = [], at = {};
  CONFIG.partners.forEach(function(s) { if (s.name && at['_' + norm(s.name)] === undefined) { at['_' + norm(s.name)] = plist.length; plist.push({ name: s.name, label: s.label || s.name, color: s.color }); } });
  var extra = list(CONFIG.otherColors), nx = 0;
  if (!extra.length) extra = ['#7F8C9B'];
  function idx(name) {
    var key = '_' + norm(name);
    if (at[key] === undefined) { at[key] = plist.length; plist.push({ name: name, label: name, color: extra[nx++ % extra.length] }); }
    return at[key];
  }
  raw.forEach(function(r) { r.si = idx(r.s); r.ki = idx(r.k); });
  var n = plist.length, cells = [], sum = { up: 0, down: 0, unk: 0 }, i, j;
  for (i = 0; i < n; i++) { cells[i] = []; for (j = 0; j < n; j++) cells[i][j] = { v: 0, up: 0, down: 0, unk: 0, pairs: [] }; }
  raw.forEach(function(r) {
    var cl = cells[r.si][r.ki], kind = '';
    cl.v += r.v;
    if (r.si === r.ki) {
      /* same partner, another option: higher sink level = upgrade; unknown / equal level / same option = unknown change */
      kind = r.sl > 0 && r.kl > 0 && r.kl !== r.sl && norm(r.so) !== norm(r.ko) ? (r.kl > r.sl ? 'up' : 'down') : 'unk';
      cl[kind] += r.v; sum[kind] += r.v;
    }
    cl.pairs.push({ from: r.so, to: r.ko, v: r.v, kind: kind });
  });
  var none = norm(CONFIG.noneName);
  var partners = plist.map(function(p) { p.none = !!none && norm(p.name) === none; return p; });
  return { period: period, partners: partners, cells: cells, sum: sum, warn: warn };
}

function mount(data) {
var P = data.partners, n = P.length;
/* thresholds: fixed list, or percentiles (nearest rank) of the non-empty cells; a threshold equal to the smallest value is dropped so the lowest color is used */
if (AUTO) {
  var vals = [];
  data.cells.forEach(function(row) { row.forEach(function(cl) { if (cl.v > 0) vals.push(cl.v); }); });
  vals.sort(function(a, b) { return a - b; });
  THR = [];
  for (var q = 1; q < CONFIG.autoSteps && vals.length; q++) {
    var t = vals[Math.floor(q / CONFIG.autoSteps * vals.length)];
    if (t > vals[0] && THR.indexOf(t) < 0) THR.push(t);
  }
} else THR = list(CONFIG.thresholds).map(parseFloat).filter(function(x) { return !isNaN(x); }).sort(function(a, b) { return a - b; });
if (!THR.length) THR = [AUTO ? Infinity : 1];   // automatic: all numbers equal → one color
/* ── Colors ───────────────────────────────────────────────────── */
function rgb(h) { h = String(h).replace('#', ''); if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0]; }
function mix(a, b, f) { var x = rgb(a), y = rgb(b); return [0, 1, 2].map(function(q) { return Math.round(x[q] + (y[q] - x[q]) * f); }); }
function css(a) { return 'rgb(' + a.join(',') + ')'; }
function lum(a) { return 0.299 * a[0] + 0.587 * a[1] + 0.114 * a[2]; }
/* step of a value: number of thresholds reached; 0 = below the first one */
function step(v) { var s = 0; THR.forEach(function(t) { if (v >= t) s++; }); return s; }
function stepRgb(s) { return mix(CONFIG.lowColor, CONFIG.highColor, THR.length ? s / THR.length : 1); }
function fmt(x) { return x.toLocaleString('en-US'); }

/* ── DOM ──────────────────────────────────────────────────────── */
function div(cls, parent, tag) { var e = document.createElement(tag || 'div'); e.className = cls + '-' + uid; if (parent) parent.appendChild(e); return e; }
var card = div('sm-card');
card.style.background = CONFIG.bgColor;
card.style.border = CONFIG.borderShow ? '1px solid ' + CONFIG.borderColor : 'none';
${c.helpId ? `card.setAttribute('data-help-id', ${J(c.helpId)});` : ''}
var suffix = CONFIG.titleSuffix.split('[[Period]]').join(data.period).trim();
if (CONFIG.title || suffix) {
  var title = div('sm-title', card); title.style.fontSize = CONFIG.titleFontSize + 'px'; title.style.color = CONFIG.titleColor;
  title.textContent = CONFIG.title;
  if (suffix) { var sf = document.createElement('span'); sf.style.color = CONFIG.suffixColor; sf.textContent = (CONFIG.title ? ' \\u00B7 ' : '') + suffix; title.appendChild(sf); }
}
var body = div('sm-body', card);
var tip = div('sm-tip', document.body);
function hideTip() { tip.style.display = 'none'; }

if (n) {
  body.style.gridTemplateColumns = 'max-content repeat(' + n + ', minmax(0, 1fr))';
  body.style.gridTemplateRows = 'auto repeat(' + n + ', minmax(0, 1fr))';
  body.style.gap = CONFIG.cellGap + 'px';
  div('sm-h', body);   // top-left corner
  P.forEach(function(p) { var h = div('sm-h', body); h.className += ' sm-hc-' + uid; h.style.color = p.color; h.style.fontSize = CONFIG.headerFontSize + 'px'; h.textContent = p.label; });
  P.forEach(function(rp, i) {
    var h = div('sm-h', body); h.className += ' sm-hr-' + uid; h.style.color = rp.color; h.style.fontSize = CONFIG.headerFontSize + 'px'; h.textContent = rp.label;
    P.forEach(function(cp, j) {
      var cl = data.cells[i][j], el = div('sm-cell', body), bg, fg;
      el.style.borderRadius = CONFIG.cellRadius + 'px';
      if (i === j && rp.none && !cl.v) {   // nothing to switch to — a dot
        el.style.background = CONFIG.noneBg;
        var dot = document.createElement('div'); dot.style.cssText = 'width:4px;height:4px;border-radius:50%;background:#5A5A5A;'; el.appendChild(dot);
        return;
      }
      if (!cl.v) {
        el.style.background = CONFIG.zeroBg;
        var em = div('sm-num', el); em.style.fontSize = CONFIG.valueFontSize + 'px'; em.style.color = 'rgba(255,255,255,0.55)'; em.textContent = CONFIG.emptyText;
      } else {
        bg = stepRgb(step(cl.v)); fg = lum(bg) > 150 ? '#10201F' : '#FFFFFF';
        el.style.background = css(bg);
        var nm = div('sm-num', el); nm.style.fontSize = CONFIG.valueFontSize + 'px'; nm.style.color = fg; nm.textContent = fmt(cl.v);
        if (i === j && (cl.up || cl.down || cl.unk)) {
          var d = div('sm-det', el); d.style.fontSize = CONFIG.detailFontSize + 'px';
          [['up', '\\u2191', CONFIG.upColor], ['down', '\\u2193', CONFIG.downColor], ['unk', '?', CONFIG.unkColor]].forEach(function(x) {
            if (!cl[x[0]]) return;
            var s = document.createElement('span'); s.style.color = x[2]; s.textContent = x[1] + ' ' + fmt(cl[x[0]]); d.appendChild(s);
          });
        }
      }
      if (CONFIG.tipShow && cl.v) {
        el.addEventListener('mousemove', function(e) { fillTip(rp, cp, cl); moveTip(e); });
        el.addEventListener('mouseleave', hideTip);
      }
    });
  });
} else { var empty = div('sm-empty', body); empty.textContent = data.warn || 'No data'; }

/* ── Legend ───────────────────────────────────────────────────── */
if (CONFIG.legendShow && n) {
  var lg = div('sm-legend', card); lg.style.fontSize = '12px'; lg.style.color = CONFIG.legendColor;
  if (CONFIG.legendLow) lg.appendChild(document.createTextNode(CONFIG.legendLow));
  var sc = div('sm-scale', lg);
  for (var s = 0; s <= THR.length; s++) {
    var seg = document.createElement('div'); seg.style.cssText = 'flex:1;background:' + css(stepRgb(s)) + ';';
    seg.title = s === 0 ? '< ' + THR[0] : '\\u2265 ' + THR[s - 1];
    sc.appendChild(seg);
  }
  if (CONFIG.legendHigh) lg.appendChild(document.createTextNode(CONFIG.legendHigh));
  if (CONFIG.summaryShow && (data.sum.up || data.sum.down || data.sum.unk)) {
    var sm = div('sm-sum', lg);
    [['\\u2191 upgrades', data.sum.up, CONFIG.upColor, 'Upgrades: same partner, a higher option level'], ['\\u2193 downgrades', data.sum.down, CONFIG.downColor, 'Downgrades: same partner, a lower option level'], ['? unknown', data.sum.unk, CONFIG.unkColor, 'Unknown: same partner, level not known or equal']].forEach(function(x) {
      var t = document.createElement('span'); t.style.color = x[2]; t.textContent = x[0] + ' ' + fmt(x[1]); t.title = x[3]; sm.appendChild(t);
    });
  }
}

if (data.warn) {
  var warnEl = document.createElement('div'); warnEl.textContent = '\\u26A0'; warnEl.title = data.warn;
  warnEl.style.cssText = 'position:absolute;top:4px;right:6px;font-size:12px;line-height:1;color:#E5A04B;cursor:help;opacity:0.85;';
  card.appendChild(warnEl);
  if (window.console) console.warn('[Switch Matrix] ' + data.warn);
}
rootEl.appendChild(card);

/* ── Hover ────────────────────────────────────────────────────── */
function tcell(tr, str, color, bold) { var td = document.createElement('td'); td.textContent = str; if (color) td.style.color = color; if (bold) td.style.fontWeight = 'bold'; tr.appendChild(td); return td; }
function fillTip(rp, cp, cl) {
  tip.textContent = '';
  var h = document.createElement('div'); h.style.cssText = 'font-weight:bold;color:#FFFFFF;margin-bottom:3px;';
  var a = document.createElement('span'); a.style.color = rp.color; a.textContent = rp.label;
  var b = document.createElement('span'); b.style.color = cp.color; b.textContent = cp.label;
  h.appendChild(a); h.appendChild(document.createTextNode(' \\u2192 ')); h.appendChild(b); tip.appendChild(h);
  var tb = document.createElement('table'); tb.style.borderCollapse = 'collapse'; tip.appendChild(tb);
  var tr = tb.insertRow(); tcell(tr, 'Switches', '#8A9BB0'); tcell(tr, fmt(cl.v), '#FFFFFF', true);
  [['up', '\\u2191 Upgrades', CONFIG.upColor], ['down', '\\u2193 Downgrades', CONFIG.downColor], ['unk', '? Unknown', CONFIG.unkColor]].forEach(function(x) {
    if (!cl[x[0]]) return;
    tr = tb.insertRow(); tcell(tr, x[1], x[2]); tcell(tr, fmt(cl[x[0]]), x[2], true);
  });
  var pairs = cl.pairs.filter(function(q) { return q.from || q.to; }).sort(function(p, q) { return q.v - p.v; });
  if (pairs.length) {
    var sec = document.createElement('div'); sec.style.cssText = 'margin:6px 0 2px;color:#8A9BB0;font-size:10px;letter-spacing:0.8px;text-transform:uppercase;'; sec.textContent = 'Options'; tip.appendChild(sec);
    var t2 = document.createElement('table'); t2.style.borderCollapse = 'collapse'; tip.appendChild(t2);
    pairs.slice(0, CONFIG.tipMax).forEach(function(q) {
      var r = t2.insertRow(), col = q.kind === 'up' ? CONFIG.upColor : q.kind === 'down' ? CONFIG.downColor : '#DEDEDE';
      tcell(r, (q.kind === 'up' ? '\\u2191 ' : q.kind === 'down' ? '\\u2193 ' : q.kind ? '? ' : '') + q.from + ' \\u2192 ' + q.to, col); tcell(r, fmt(q.v), '#FFFFFF');
    });
    if (pairs.length > CONFIG.tipMax) { var r2 = t2.insertRow(); tcell(r2, '\\u2026 ' + (pairs.length - CONFIG.tipMax) + ' more', '#8A9BB0'); tcell(r2, ''); }
  }
  tip.style.display = 'block';
}
function moveTip(e) {
  var tw = tip.offsetWidth, th = tip.offsetHeight, x = e.clientX + 14, ty = e.clientY - th / 2;
  if (x + tw > window.innerWidth - 4) x = e.clientX - tw - 14;
  tip.style.left = Math.max(4, x) + 'px';
  tip.style.top = Math.max(4, Math.min(window.innerHeight - th - 4, ty)) + 'px';
}
return function() {
  if (tip.parentNode) tip.parentNode.removeChild(tip);
  if (card.parentNode) card.parentNode.removeChild(card);
};
}  // end mount()

/* ── Load data, re-load when the source grid re-renders (page selector / filter change) ── */
var destroy = null, lastSig = null;
function load() {
  var data = readData(), sig = JSON.stringify(data);
  if (sig === lastSig) return;
  lastSig = sig;
  if (destroy) destroy();
  destroy = mount(data);
}
load();
if (window.mstrmojo) mstrGridWatch(load, 'sm-card-' + uid);
})();
<\/script>
</body>
</html>`;
  }
},

]; // end ELEMENTS
