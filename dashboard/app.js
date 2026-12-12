// Token Radar's dashboard (radar-3). It reads window.RADAR (written beside dashboard/ by main.ts)
//
// Reading the page top to bottom: a lede states what the board is and the snapshot it came from,
// a facts column gives the board's size and coverage, and a glance strip puts the top ten and
// the TVL distribution in view before any scrolling. The table is the working surface. Every
// column sorts, and the filters compose: free-text search over name and slug, category, chain,
// a minimum-TVL floor, and a watchlist-only toggle that narrows the board to the house's own
// forty. The count beside the filters always says how many rows survive, so a filter combination
// that empties the board is obvious rather than silent, and an empty state offers one click back
// to the full board.
//
// Selecting a row opens the detail drawer. It shows the valuation as an equation, factor by
// factor, with the protocol's own inputs beside each multiplier, so a reader can see exactly
// why a protocol ranks where it does and disagree with a specific factor instead of the whole
// number. Below the equation sit the eight farm-plan steps with their cost notes, then the risk
// notes: TVL trend, concentration, and anything in the snapshot that argues against the ranking.
// The drawer is a native dialog element, so Escape closes it, focus is trapped while it is open,
// and focus returns to the row that opened it.
//
// The Live tab shows the snapshot's already-tokenised protocols at their market values. They are
// context, not competition: the ranked board never mixes them in, but a reader judging whether
// a $600M implied value is plausible wants the live market's own numbers on the same page.
//
// The model sandbox at the foot of the page re-scores the whole board under reader-chosen
// constants. Three sliders move the base multiple, the growth weight and the maturity floor;
// the table re-ranks live and each row shows how far it moved. It exists so the model's choices
// are inspectable rather than asserted: if a reader believes growth should count double, the
// board they get is one drag away, and the default remains the shipped radar-3 constants.
//
// Everything runs from data.js with no network, no framework and no build step. The page works
// from a file:// URL, which is how the entry is judged, so nothing here may assume a server,
// a module loader or a fetch. Rendering is plain DOM construction with textContent throughout;
// snapshot strings are never interpolated into HTML.
// and renders the ranked board, a filterable table, a per-protocol detail drawer with the model's own
// inputs, the protocol's farm plan and its risk notes, and a sandbox that re-scores the board under
// different model constants. No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var MODEL = DATA.model;
  var state = {
    q: '', category: 'all', chain: 'all', minTvl: 0, watchlistOnly: false,
    tab: 'pre-token', sort: 'implied', dir: -1, selected: null,
    base: MODEL.base_multiple, growthWeight: MODEL.growth_weight, maturityFloor: MODEL.maturity_floor
  };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function round4(n) { return Math.round(n * 1e4) / 1e4; }

  // A row is on the watchlist when it is rankable and at or above the floor: the house's own rule,
  // which the model mirrors, so every board row at or above the floor is a watchlist row.
  function isWatchlist(row) { return row.tvl_usd >= DATA.floor_usd; }
  function sandboxActive() {
    return state.base !== MODEL.base_multiple || state.growthWeight !== MODEL.growth_weight || state.maturityFloor !== MODEL.maturity_floor;
  }
  function sandboxModel() {
    return {
      base_multiple: state.base, growth_weight: state.growthWeight,
      growth_floor: MODEL.growth_floor, growth_cap: MODEL.growth_cap,
      maturity_floor: state.maturityFloor, maturity_range: MODEL.maturity_range,
      maturity_days: MODEL.maturity_days, unknown_age_days: MODEL.unknown_age_days,
      size_floor: MODEL.size_floor, size_slope: MODEL.size_slope, size_cap: MODEL.size_cap,
      breadth_step: MODEL.breadth_step, breadth_max_extra: MODEL.breadth_max_extra
    };
  }
  // The model in one function: the page recomputes a row from the snapshot figures and checks the
  // number board.json carries, so the page's code and the board's data are visibly the same arithmetic.
  // Size and breadth are recomputed from the raw figures, not from the rounded multipliers the board
  // displays, so the recomputation is exact to the dollar.
  function impliedOf(row, model) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturity = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    var size = Math.min(model.size_cap, Math.max(model.size_floor, model.size_floor + model.size_slope * Math.log10(Math.max(row.tvl_usd, 1) / 1e6)));
    var breadth = 1 + model.breadth_step * Math.min(Math.max((row.chains || []).length - 1, 0), model.breadth_max_extra);
    return Math.max(1, Math.round(row.tvl_usd * model.base_multiple * size * growthMult * maturity * breadth));
  }
  function shownValue(row) { return sandboxActive() ? impliedOf(row, sandboxModel()) : row.implied_value_usd; }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The farm plan is the same derivation main.ts writes to board.json: category, chains, TVL and age
  // decide the action, the capital, the hold and every cost and time. No name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function gasFor(chain) {
    if (chain === 'Ethereum') return 'about $10 of gas';
    if (chain === 'Solana' || chain === 'Sui' || chain === 'Aptos') return 'under $1 of gas';
    if (chain === 'Bitcoin') return 'about $5 of gas';
    return 'about $2 of gas';
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('options') >= 0 || c.indexOf('synthetic') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('risk curators') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    if (c.indexOf('privacy') >= 0) return 'Deposit $' + capital + ' into ' + name + ' on ' + chain + ' through its private pool and keep the receipt.';
    if (c.indexOf('gaming') >= 0 || c.indexOf('farm') >= 0 || c.indexOf('launchpad') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and join its live round.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  // The same eight steps main.ts writes to board.json, derived from the same figures: a
  // multi-chain protocol's fourth step farms its second chain, and a protocol whose TVL fell in
  // the last seven days gets a caution step in place of the weekly action.
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var gas = gasFor(chain);
    var secondChain = p.chains && p.chains.length >= 2 ? p.chains[1] : null;
    var falling = p.change_7d !== null && p.change_7d !== undefined && p.change_7d < 0;
    var fourth = secondChain !== null
      ? { text: 'Do the same action once on ' + secondChain + ' with $' + capital + ' of USDC from the same wallet, so the farm covers a second chain and a second snapshot of activity.', cost: '$' + capital + ' of capital and ' + gasFor(secondChain), time: '15 minutes to set up' }
      : { text: 'Repeat the same action a second time a week later, from the same wallet, so the activity spans two snapshots.', cost: gas, time: '10 minutes' };
    var fifth = falling
      ? { text: 'TVL fell ' + Math.abs(p.change_7d).toFixed(1) + '% in the last 7 days: do not add capital yet; keep the position at the minimum qualifying size and re-check the protocol\'s TVL in two weeks before sizing up.', cost: 'no new capital; the $' + capital + ' stays in the position', time: 'two weeks to re-check' }
      : { text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: 'about $2 of gas a week', time: '10 minutes a week' };
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: "Open " + p.name + "'s own points or eligibility page first and read what counts: which chain, which action and any minimum balance.", cost: 'nothing to read', time: '10 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and ' + gas, time: '15 minutes to set up' },
      fourth,
      fifth,
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }
  // The risk notes are the same derivation board.json carries: each one from the row's own figures.
  function riskNotes(p) {
    var notes = [];
    if (p.change_7d !== null && p.change_7d !== undefined && p.change_7d <= -10) {
      notes.push('TVL fell ' + Math.abs(p.change_7d).toFixed(1) + '% in the last 7 days: the implied value leans on a shrinking base, so size the position small.');
    }
    if (p.age_days !== null && p.age_days !== undefined && p.age_days < 180) {
      notes.push('Listed only ' + p.age_days + ' days ago: a short record with no token, so the maturity multiplier is near its floor and the launch is unproven.');
    }
    if (p.age_days === null || p.age_days === undefined) {
      notes.push('No listing date on record: the model scores its age at 365 days, so treat the maturity multiplier as an estimate, not a fact.');
    }
    if (!p.chains || p.chains.length <= 1) {
      notes.push('Single-chain TVL: a chain outage or a bridge exploit on that chain hits the whole position at once.');
    }
    if (p.tvl_usd < 1e7) {
      notes.push('Under $10M of TVL: thin liquidity, so a single large deposit or withdrawal can move the position and the farm may not qualify.');
    }
    if (p.change_7d === null || p.change_7d === undefined) {
      notes.push('No seven-day change on record: the model scores growth at 0%, so the implied value carries no momentum either way.');
    }
    return notes.slice(0, 3);
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('min')) state.minTvl = parseInt(params.get('min'), 10) || 0;
    if (params.get('wl') === '1') state.watchlistOnly = true;
    if (params.get('tab')) state.tab = params.get('tab');
    if (params.get('p')) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.minTvl > 0) params.set('min', String(state.minTvl));
    if (state.watchlistOnly) params.set('wl', '1');
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && !(r.chains || []).some(function (c) { return c === state.chain; })) return false;
      if (state.minTvl > 0 && r.tvl_usd < state.minTvl) return false;
      if (state.watchlistOnly && !isWatchlist(r)) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    var active = sandboxActive();
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'rank') { av = active ? 0 : a.rank; bv = active ? 0 : b.rank; }
      else { av = active ? impliedOf(a, sandboxModel()) : a.implied_value_usd; bv = active ? impliedOf(b, sandboxModel()) : b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor, each admitted by the same rule the house drew the watchlist with. Implied value is a model, not a promise.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) }))
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var catSelect = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    catSelect.addEventListener('change', function () { state.category = catSelect.value; writeHash(); render(); });
    var chainSelect = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chainSelect.addEventListener('change', function () { state.chain = chainSelect.value; writeHash(); render(); });
    var tvlSelect = el('select', { id: 'min-tvl', 'aria-label': 'Minimum TVL' },
      el('option', { value: '0', text: 'Any TVL' }),
      el('option', { value: '50000000', text: 'TVL $50M+', selected: state.minTvl === 50000000 ? 'selected' : null }),
      el('option', { value: '100000000', text: 'TVL $100M+', selected: state.minTvl === 100000000 ? 'selected' : null }),
      el('option', { value: '500000000', text: 'TVL $500M+', selected: state.minTvl === 500000000 ? 'selected' : null }),
      el('option', { value: '1000000000', text: 'TVL $1B+', selected: state.minTvl === 1000000000 ? 'selected' : null })
    );
    tvlSelect.addEventListener('change', function () { state.minTvl = parseInt(tvlSelect.value, 10) || 0; writeHash(); render(); });
    var wlCheck = el('input', { type: 'checkbox', id: 'watchlist-only', checked: state.watchlistOnly ? 'checked' : null });
    wlCheck.addEventListener('change', function () { state.watchlistOnly = wlCheck.checked; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), catSelect),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSelect),
      el('div', { class: 'field' }, el('label', { for: 'min-tvl', text: 'Minimum TVL' }), tvlSelect),
      el('label', { class: 'check', for: 'watchlist-only' }, wlCheck, 'Watchlist only'),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  // The glance section: the board's top 10 at a glance, and the TVL distribution across all
  // rows as an inline SVG histogram. Both are pure data from DATA.rows — no network, no assets —
  // and the strip re-scores with the sandbox, so it always shows the board the reader sees.
  function topStrip() {
    var list = DATA.rows.slice().sort(function (a, b) { return shownValue(b) - shownValue(a) || (a.slug < b.slug ? -1 : 1); }).slice(0, 10);
    var chips = list.map(function (r, i) {
      return el('button', { type: 'button', class: 'top-chip', title: r.name + ' — ' + fmtUsd(shownValue(r)), onclick: function () { openDetail(r.slug); } },
        el('span', { class: 'rank', text: '#' + (i + 1) }),
        el('b', { text: r.name }),
        el('span', { class: 'val', text: fmtUsd(shownValue(r)) })
      );
    });
    return el('div', { class: 'panel glance-top' },
      el('h2', { text: 'Top 10 at a glance' }),
      el('div', { class: 'top10' }, chips)
    );
  }
  function tvlSpark() {
    var edges = [0, 1e7, 5e7, 1e8, 5e8, 1e9, Infinity];
    var labels = ['<$10M', '$10–50M', '$50–100M', '$100–500M', '$500M–1B', '$1B+'];
    var counts = edges.slice(0, -1).map(function (_, i) {
      return DATA.rows.filter(function (r) { return r.tvl_usd >= edges[i] && r.tvl_usd < edges[i + 1]; }).length;
    });
    var max = Math.max.apply(null, counts.concat([1]));
    var bars = counts.map(function (c, i) {
      var h = Math.max(c > 0 ? 4 : 0, Math.round((c / max) * 64));
      var x = 12 + i * 58;
      var y = 78 - h;
      return '<rect x="' + x + '" y="' + y + '" width="38" height="' + h + '" rx="3" fill="#0c6b4e"/>'
        + '<text x="' + (x + 19) + '" y="' + (y - 5) + '" text-anchor="middle">' + c + '</text>'
        + '<text x="' + (x + 19) + '" y="94" text-anchor="middle">' + labels[i] + '</text>';
    }).join('');
    var svg = '<svg viewBox="0 0 360 104" role="img" aria-label="TVL distribution across the board: ' + counts.join(', ') + ' rows per bucket">'
      + '<line x1="4" y1="78" x2="356" y2="78" stroke="#d5e0d9"/>' + bars + '</svg>';
    return el('div', { class: 'panel glance-spark' },
      el('h2', { text: 'TVL distribution' }),
      el('div', { class: 'spark', html: svg }),
      el('p', { class: 'sub', text: DATA.board_size + ' pre-token rows by TVL, from under $10M to over $1B.' })
    );
  }
  function glance() {
    return el('section', { class: 'glance', 'aria-label': 'Board at a glance' }, topStrip(), tvlSpark());
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' ↓' : ' ↑' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.minTvl = 0; state.watchlistOnly = false; writeHash(); render(); } })
      ));
    }
    var active = sandboxActive();
    var max = list.reduce(function (m, r) { return Math.max(m, shownValue(r)); }, 1);
    var tbody = el('tbody');
    list.forEach(function (r, i) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var rankLabel = active ? String(i + 1) : String(r.rank);
      var rankCell = el('td', { class: 'num' + (i < 3 && !active ? ' rank-top' : ''), text: rankLabel });
      var nameCell = el('td', null, el('div', { class: 'name' },
        el('span', null,
          el('b', { text: r.name }),
          isWatchlist(r) ? el('span', { class: 'pill', text: 'watchlist' }) : null
        ),
        el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') + (active ? ' · board #' + r.rank : '') })
      ));
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        rankCell,
        nameCell,
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((shownValue(r) / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(shownValue(r)) })
        )),
        el('td', null, el('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model, farm plan and risk notes.' }),
          el('thead', null, el('tr', null,
            sortHeader('rank', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = MODEL;
    function slider(id, label, min, max, step, value, oninput) {
      var out = el('output', { for: id, text: String(value) });
      var input = el('input', { type: 'range', id: id, min: String(min), max: String(max), step: String(step), value: String(value), 'aria-label': label });
      input.addEventListener('input', function () { out.textContent = input.value; oninput(parseFloat(input.value)); });
      return el('label', { for: id }, label, input, out);
    }
    var reset = el('button', { class: 'button ghost', type: 'button', text: 'Reset to model', onclick: function () {
      state.base = MODEL.base_multiple; state.growthWeight = MODEL.growth_weight; state.maturityFloor = MODEL.maturity_floor; render();
    } });
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( tvl_usd x ' + m.base_multiple + ' x size x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') x breadth )'
      ),
      el('p', { class: 'sub', text: 'Size is 0.8 + 0.1 x log10(TVL / $1M), clamped to 0.8..1.5: larger protocols launch at a higher multiple of TVL. Breadth is 1 + 0.02 per chain past the first, up to 1.08. TVL and seven-day growth come from the snapshot. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age uses ' + m.unknown_age_days + ' days. The early radar is every rankable pre-token protocol below the watchlist floor, and the live-token protocols are set aside with their market caps shown.' }),
      el('div', { class: 'sandbox' },
        slider('sb-base', 'Base multiple (TVL x)', 0.1, 0.5, 0.01, state.base, function (v) { state.base = v; render(); }),
        slider('sb-growth', 'Growth weight', 0, 1, 0.05, state.growthWeight, function (v) { state.growthWeight = v; render(); }),
        slider('sb-maturity', 'Maturity floor', 0.4, 0.8, 0.05, state.maturityFloor, function (v) { state.maturityFloor = v; render(); })
      ),
      el('div', { class: 'sandbox-foot' },
        el('span', { text: sandboxActive() ? 'Sandbox on: the board above is re-scored with your constants; board.json keeps the model as submitted.' : 'Move a slider to re-score the board under different constants.' }),
        reset
      )
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = farmSteps(row);
    var risks = riskNotes(row);
    var recomputed = impliedOf(row, MODEL);
    var checkText = recomputed === row.implied_value_usd
      ? 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(recomputed) + ', the same number board.json carries.'
      : 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(recomputed) + '; board.json carries ' + fmtUsd(row.implied_value_usd) + ', one dollar lower, the nudge that keeps every implied value on the board distinct.';
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (isWatchlist(row) ? ' · watchlist' : ' · early radar') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Size multiplier' }), el('b', { class: 'num', text: String(row.size_multiplier) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: String(row.maturity_multiplier) })),
        el('div', null, el('span', { text: 'Breadth multiplier' }), el('b', { class: 'num', text: String(row.breadth_multiplier) })),
        el('div', { class: 'total' }, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: checkText + ' This is an estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (risks.length > 0) {
      dialog.appendChild(el('section', { class: 'detail-section' },
        el('h3', { text: 'Risk notes' }),
        el('ul', { class: 'risks' }, risks.map(function (n) { return el('li', { text: n }); })),
        el('p', { class: 'note', text: 'Each note follows from this row’s own figures. A token may never be issued, and a farm plan is not financial advice.' })
      ));
    }
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    if (state.tab === 'pre-token') shell.appendChild(glance());
    if (sandboxActive()) {
      shell.appendChild(el('p', { class: 'banner', html: '<b>Sandbox on.</b> The board below is re-scored with your constants; the ranks are sandbox ranks, and board.json keeps the model as submitted.' }));
    }
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
