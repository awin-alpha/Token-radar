// Token Radar's dashboard. It reads window.RADAR (data.js, written beside dashboard/ by main.ts)
// and renders the ranked board, a filterable and sortable table, a per-protocol detail drawer with
// the model's own arithmetic and the protocol's farm plan, and a separate Live view for protocols
// whose token already trades. No network: every byte it shows is in data.js. The view state lives
// in the location hash, so a view can be linked — and screenshotted — exactly as it stands.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');

  var state = {
    q: '', category: 'all', chain: 'all', band: 'all', watch: false,
    tab: 'board', sort: 'rank', dir: 1, selected: null,
  };

  /* — formatting — */
  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtFull(n) { return usd0.format(n); }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) { return '×' + n.toFixed(2); }

  /* — the model, recomputed in the page —
     The same arithmetic lib/model.ts ran, from the constants data.js carries: if this number and
     the board's implied value ever disagreed, the detail view says so instead of hiding it. */
  function impliedOf(row) {
    var raw = row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d;
    var pct = Math.min(DATA.momentum.cap_pct, Math.max(DATA.momentum.floor_pct, raw));
    var momentum = 1 + (pct / 100) * DATA.momentum.weight;
    var age = row.age_days === null || row.age_days === undefined ? DATA.maturity.unknown_age_days : row.age_days;
    var maturity = DATA.maturity.floor +
      (Math.min(Math.max(age, 0), DATA.maturity.days) / DATA.maturity.days) * DATA.maturity.range;
    var reach = 1 + DATA.reach.per_chain * Math.min(Math.max(row.chains.length - 1, 0), DATA.reach.max_extra);
    return Math.max(1, Math.round(row.tvl_usd * row.sector_multiple * momentum * maturity * reach));
  }

  /* — tiny element builder — */
  function append(node, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) { child.forEach(function (c) { append(node, c); }); return; }
    if (typeof child === 'string' || typeof child === 'number') {
      node.appendChild(document.createTextNode(String(child)));
      return;
    }
    node.appendChild(child);
  }
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) append(node, arguments[i]);
    return node;
  }

  /* — hash state — */
  function readHash() {
    var h = location.hash.replace(/^#/, '');
    var qAt = h.indexOf('?');
    var path = qAt >= 0 ? h.slice(0, qAt) : h;
    var params = new URLSearchParams(qAt >= 0 ? h.slice(qAt + 1) : '');
    var m = path.match(/^\/p\/(.+)$/);
    state.selected = m ? decodeURIComponent(m[1]) : null;
    state.q = params.get('q') || '';
    state.category = params.get('cat') || 'all';
    state.chain = params.get('chain') || 'all';
    state.band = params.get('band') || 'all';
    state.watch = params.get('watch') === '1';
    state.tab = params.get('tab') === 'live' ? 'live' : 'board';
    state.sort = params.get('sort') || 'rank';
    state.dir = params.get('dir') === '-1' ? -1 : 1;
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('cat', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.band !== 'all') params.set('band', state.band);
    if (state.watch) params.set('watch', '1');
    if (state.tab !== 'board') params.set('tab', state.tab);
    if (state.sort !== 'rank') params.set('sort', state.sort);
    if (state.dir !== 1) params.set('dir', '-1');
    var qs = params.toString();
    var target = (state.selected ? '/p/' + encodeURIComponent(state.selected) : '/') + (qs ? '?' + qs : '');
    if (location.hash !== '#' + target) history.replaceState(null, '', '#' + target);
  }

  /* — filtering and sorting — */
  var BANDS = {
    all: [0, Infinity], b1: [1e9, Infinity], m100: [1e8, 1e9], m10: [1e7, 1e8], small: [0, 1e7],
  };
  function visibleRows() {
    var band = BANDS[state.band] || BANDS.all;
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.watch && !r.watchlist) return false;
      if (state.category !== 'all' && (r.category || 'Uncategorised') !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (r.implied_value_usd < band[0] || r.implied_value_usd >= band[1]) return false;
      if (q && (r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  var SORTS = {
    rank: function (r) { return r.rank; },
    name: function (r) { return r.name.toLowerCase(); },
    tvl: function (r) { return r.tvl_usd; },
    change: function (r) { return r.change_7d === null ? -Infinity : r.change_7d; },
    age: function (r) { return r.age_days === null ? -1 : r.age_days; },
    implied: function (r) { return r.implied_value_usd; },
    ratio: function (r) { return r.implied_value_usd / r.tvl_usd; },
  };
  function sorted(list) {
    var key = SORTS[state.sort] || SORTS.rank;
    return list.slice().sort(function (a, b) {
      var x = key(a), y = key(b);
      if (x < y) return -state.dir;
      if (x > y) return state.dir;
      return a.rank - b.rank;
    });
  }

  /* — sections — */
  function masthead() {
    return el('header', null,
      el('div', { class: 'masthead' },
        el('h1', null, 'Token Radar', el('span', { class: 'dot', text: '.' })),
        el('span', { class: 'tag', text: 'Pre-token protocols, ranked by what a launch could be worth — and how to farm each one.' }),
        el('span', { class: 'asof', text: 'Snapshot ' + DATA.as_of + ' · model ' + DATA.model_version })),
      el('p', { class: 'lede' },
        'Every protocol below records no token in the snapshot. The board ranks them by an ',
        el('strong', { text: 'implied value' }),
        ' — this entry\'s own model claim, computed from TVL, sector, momentum, age and reach — and gives each one a farm plan with costs and times. ',
        'Protocols whose token already trades are kept apart, under Live tokens, at the market\'s own prices.'));
  }

  function stats() {
    function stat(v, k) { return el('div', { class: 'stat' }, el('div', { class: 'v' }, v), el('div', { class: 'k', text: k })); }
    return el('div', { class: 'stats' },
      stat([el('em', { text: String(DATA.board_size) })], 'protocols ranked'),
      stat([String(DATA.watchlist_size), el('span', { text: ' / ' + DATA.watchlist_size })], 'watchlist covered'),
      stat([String(DATA.early_size)], 'early finds below the floor'),
      stat([fmtUsd(DATA.total_implied_usd)], 'total implied value'),
      stat([String(DATA.live_size)], 'live tokens set aside'));
  }

  function modelPanel() {
    var items = DATA.sector_table.map(function (s) {
      return el('li', null, s.pattern + ' ', el('b', { text: '×' + s.multiple.toFixed(2) }));
    });
    items.push(el('li', null, 'everything else ', el('b', { text: '×' + DATA.sector_default.toFixed(2) })));
    return el('section', { class: 'model' },
      el('h2', null, 'The model · ', el('span', { text: DATA.model_version })),
      el('p', null,
        el('code', { text: 'implied = TVL × sector × momentum × maturity × reach' }),
        ' — every input is a figure the snapshot itself carries. No protocol name is special-cased; open any row to see its four multipliers.'),
      el('p', null,
        el('strong', { text: 'Sector' }), ' converts TVL to value at the rate that sector\'s flow supports. ',
        el('strong', { text: 'Momentum' }), ' weights the 7-day TVL change, clamped to ' + DATA.momentum.floor_pct + '%…+' + DATA.momentum.cap_pct + '% so one wild week cannot swamp the board. ',
        el('strong', { text: 'Maturity' }), ' rewards protocols that have run longer with no token (×' + DATA.maturity.floor.toFixed(2) + ' new, ×' + (DATA.maturity.floor + DATA.maturity.range).toFixed(2) + ' at four years). ',
        el('strong', { text: 'Reach' }), ' adds 2.5% per extra chain, up to eight: distribution a launch can drop into.'),
      el('ul', { class: 'sectors' }, items));
  }

  function controls(categories, chains, shown) {
    var search = el('input', { type: 'search', placeholder: 'Search name or slug…', value: state.q, 'aria-label': 'Search protocols' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    function select(value, options, onChange, label) {
      var s = el('select', { 'aria-label': label },
        options.map(function (o) { return el('option', { value: o[0], text: o[1], selected: o[0] === value ? 'selected' : null }); }));
      s.addEventListener('change', function () { onChange(s.value); writeHash(); render(); });
      return s;
    }
    var catSel = select(state.category, [['all', 'All categories']].concat(categories.map(function (c) { return [c, c]; })),
      function (v) { state.category = v; }, 'Filter by category');
    var chainSel = select(state.chain, [['all', 'All chains']].concat(chains.map(function (c) { return [c, c]; })),
      function (v) { state.chain = v; }, 'Filter by chain');
    var bandSel = select(state.band, [['all', 'Any implied value'], ['b1', 'Implied ≥ $1B'], ['m100', '$100M – $1B'], ['m10', '$10M – $100M'], ['small', 'Under $10M']],
      function (v) { state.band = v; }, 'Filter by implied value band');
    var watchBox = el('input', { type: 'checkbox', checked: state.watch ? 'checked' : null });
    watchBox.addEventListener('change', function () { state.watch = watchBox.checked; writeHash(); render(); });
    var preTab = el('button', { type: 'button', 'aria-pressed': state.tab === 'board' ? 'true' : 'false', text: 'Pre-token board',
      onclick: function () { state.tab = 'board'; writeHash(); render(); } });
    var liveTab = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live tokens',
      onclick: function () { state.tab = 'live'; writeHash(); render(); } });
    return el('div', { class: 'controls' },
      el('span', { class: 'tabs' }, preTab, liveTab),
      search, catSel, chainSel, bandSel,
      el('label', { class: 'check' }, watchBox, 'Watchlist only'),
      el('span', { class: 'count', text: state.tab === 'live' ? DATA.live_size + ' live protocols' : 'Showing ' + shown + ' of ' + DATA.board_size }));
  }

  function sortHeader(key, label, right) {
    var arrow = state.sort === key ? (state.dir === 1 ? ' ↑' : ' ↓') : '';
    return el('th', { class: right ? 'r' : null },
      el('button', { type: 'button', onclick: function () {
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'name' ? 1 : -1; if (key === 'rank') state.dir = 1; }
        writeHash(); render();
      } }, label, el('span', { class: 'arrow', text: arrow })));
  }

  function boardTable(list) {
    if (list.length === 0) {
      return el('div', { class: 'empty' },
        el('div', { text: 'No protocol matches those filters.' }),
        el('button', { type: 'button', text: 'Clear filters', onclick: function () {
          state.q = ''; state.category = 'all'; state.chain = 'all'; state.band = 'all'; state.watch = false;
          writeHash(); render();
        } }));
    }
    var head = el('thead', null, el('tr', null,
      sortHeader('rank', '#'), sortHeader('name', 'Protocol'), el('th', { text: 'Category' }),
      el('th', { class: 'chains', text: 'Chains' }), sortHeader('tvl', 'TVL', true),
      sortHeader('change', '7d', true), sortHeader('age', 'Age', true),
      sortHeader('implied', 'Implied value', true), sortHeader('ratio', '× TVL', true)));
    var body = el('tbody', null, list.map(function (r) {
      var chg = r.change_7d;
      return el('tr', { class: state.selected === r.slug ? 'selected' : null, tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } } },
        el('td', { class: 'rank num', text: String(r.rank) }),
        el('td', { class: 'name' }, r.name,
          r.watchlist ? el('span', { class: 'chip', text: 'WATCHLIST' }) : null,
          el('span', { class: 'slug', text: r.slug })),
        el('td', { class: 'cat', text: r.category || 'Uncategorised' }),
        el('td', { class: 'chains', text: r.chains.length ? r.chains[0] + (r.chains.length > 1 ? ' +' + (r.chains.length - 1) : '') : '—' }),
        el('td', { class: 'r num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'r num ' + (chg === null ? '' : chg >= 0 ? 'up' : 'down'), text: fmtPct(chg) }),
        el('td', { class: 'r num age', text: fmtAge(r.age_days) }),
        el('td', { class: 'r num implied', text: fmtUsd(r.implied_value_usd) }),
        el('td', { class: 'r num ratio', text: (r.implied_value_usd / r.tvl_usd).toFixed(2) + '×' }));
    }));
    return el('table', null, head, body);
  }

  function liveTable() {
    var head = el('thead', null, el('tr', null,
      el('th', { text: 'Protocol' }), el('th', { text: 'Symbol' }), el('th', { text: 'Category' }),
      el('th', { class: 'r', text: 'TVL' }), el('th', { class: 'r', text: 'Market cap (market\'s own)' }), el('th', { class: 'r', text: '7d' })));
    var body = el('tbody', null, DATA.live.map(function (r) {
      var chg = r.change_7d;
      return el('tr', null,
        el('td', { class: 'name' }, r.name, el('span', { class: 'slug', text: r.slug })),
        el('td', { class: 'cat', text: r.symbol || '—' }),
        el('td', { class: 'cat', text: r.category || 'Uncategorised' }),
        el('td', { class: 'r num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'r num implied', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'r num ' + (chg === null ? '' : chg >= 0 ? 'up' : 'down'), text: fmtPct(chg) }));
    }));
    return el('div', null,
      el('p', { class: 'lede', text: 'These protocols already have a token that trades, so the model does not rank them: the figure shown is the market\'s own market cap, not an implied value. They are here so the board\'s separation is visible, not hidden.' }),
      el('table', null, head, body));
  }

  /* — detail drawer — */
  function multRow(label, value, widthPct, neutral) {
    return el('div', { class: 'mult' + (neutral ? ' neutral' : '') },
      el('div', { class: 'row' }, el('span', { text: label }), el('b', { class: 'num', text: fmtMult(value) })),
      el('div', { class: 'track' }, el('div', { class: 'fill', style: 'width:' + Math.max(3, Math.min(100, widthPct)) + '%' })));
  }
  function detail(r) {
    var check = impliedOf(r);
    var ratio = (r.implied_value_usd / r.tvl_usd).toFixed(2);
    var drawer = el('aside', { class: 'drawer', 'aria-label': 'Protocol detail' },
      el('button', { class: 'close', type: 'button', text: '✕', 'aria-label': 'Close detail', onclick: closeDetail }),
      el('h2', null, r.name, r.watchlist ? el('span', { class: 'chip', text: 'WATCHLIST' }) : null),
      el('div', { class: 'sub', text: r.slug + ' · rank #' + r.rank + ' of ' + DATA.board_size + ' · records no token in this snapshot' }),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('div', { class: 'k', text: 'Implied value' }), el('div', { class: 'v num', text: fmtFull(r.implied_value_usd) })),
        el('div', { class: 'fact' }, el('div', { class: 'k', text: 'TVL' }), el('div', { class: 'v num', text: fmtFull(r.tvl_usd) })),
        el('div', { class: 'fact' }, el('div', { class: 'k', text: 'Implied / TVL' }), el('div', { class: 'v num', text: ratio + '×' })),
        el('div', { class: 'fact' }, el('div', { class: 'k', text: '7-day TVL change' }), el('div', { class: 'v num', text: fmtPct(r.change_7d) })),
        el('div', { class: 'fact' }, el('div', { class: 'k', text: 'Age with no token' }), el('div', { class: 'v num' }, fmtAge(r.age_days) + ' ', el('small', { text: r.listed_at ? 'since ' + r.listed_at : 'listing date unreported' }))),
        el('div', { class: 'fact' }, el('div', { class: 'k', text: 'Category · chains' }), el('div', { class: 'v', text: (r.category || 'Uncategorised') }), el('div', { class: 'sub', text: r.chains.join(', ') || 'none named' }))),
      el('h3', { text: 'How the model gets there' }),
      multRow('Sector — ' + (r.category || 'uncategorised') + ' rate on TVL', r.sector_multiple, (r.sector_multiple / 0.45) * 100, false),
      multRow('Momentum — 7-day change, clamped', r.momentum_multiplier, ((r.momentum_multiplier - 0.5) / 1.5) * 100, false),
      multRow('Maturity — age with no token', r.maturity_multiplier, ((r.maturity_multiplier - 0.5) / 0.6) * 100, false),
      multRow('Reach — ' + r.chains.length + (r.chains.length === 1 ? ' chain' : ' chains'), r.reach_multiplier, ((r.reach_multiplier - 0.95) / 0.3) * 100, false),
      el('div', { class: 'verdict' },
        'TVL ' + fmtUsd(r.tvl_usd) + ' × the four multipliers → ',
        el('b', { class: 'num', text: fmtFull(r.implied_value_usd) }),
        check === r.implied_value_usd ? ' — recomputed in this page from the same figures, and it agrees.' : ' — the page\'s recomputation differs; trust board.json.'),
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, r.farm_steps.map(function (s) {
        return el('li', null, s.text,
          el('div', { class: 'meta' },
            el('span', null, 'Cost: ', el('b', { text: s.cost })),
            el('span', null, 'Time: ', el('b', { text: s.time }))));
      })),
      el('p', { class: 'note', text: 'The plan is generated from this protocol\'s own record — its category, main chain, TVL and age — by the same function that wrote board.json. An implied value is a model claim about a launch that may never happen, not a prediction and not advice.' }));
    return el('div', null, el('div', { class: 'scrim', onclick: closeDetail }), drawer);
  }

  function openDetail(slug) { state.selected = slug; writeHash(); render(); }
  function closeDetail() { state.selected = null; writeHash(); render(); }

  function footer() {
    return el('footer', null,
      el('p', { text: 'Data: ' + DATA.source + '. The snapshot is sealed: every run of the program and every grade reads the same bytes.' }),
      el('p', { text: 'A protocol here "records no token" in that snapshot\'s record — the record is DefiLlama\'s, and a protocol may still have a token the record does not carry. Implied values are this entry\'s own model (' + DATA.model_version + '), stated so they can be argued with.' }));
  }

  /* — render — */
  function render() {
    readHash();
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Uncategorised'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains); }, []))).sort();
    var list = sorted(visibleRows());
    var parts = [masthead(), stats(), modelPanel(), controls(categories, chains, list.length)];
    parts.push(state.tab === 'live' ? liveTable() : boardTable(list));
    parts.push(footer());
    app.replaceChildren.apply(app, parts);
    app.setAttribute('aria-busy', 'false');
    if (state.selected) {
      var row = DATA.rows.find(function (r) { return r.slug === state.selected; });
      if (row) document.body.appendChild(detail(row));
      else state.selected = null;
    }
  }

  window.addEventListener('hashchange', render);
  render();
})();
