// 畫面：五個分頁與子頁。每個畫面 = html() 產生骨架 + mount() 等資料到了再填。
import {
  ETF,
  PLAN,
  DEEPEST,
  app,
  api,
  once,
  esc,
  num,
  wan,
  pct,
  tone,
  day,
  fullDay,
  month,
  clock,
  weekday,
  $
} from './core.js'
import { lineChart, candleChart, scatter, ring, treemap, columns } from './charts.js'

const SYMBOLS = Object.keys(ETF)
const ICON = {
  done: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  wait: '<svg viewBox="0 0 24 24"><path d="M12 7v5l3 2"/></svg>',
  bad: '<svg viewBox="0 0 24 24"><path d="M12 6v7M12 17v.5"/></svg>',
  skip: '<svg viewBox="0 0 24 24"><path d="M7 12h10"/></svg>',
  go: '<svg class="go" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  search:
    '<svg viewBox="0 0 24 24"><path d="M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM20 20l-4.8-4.8"/></svg>'
}

// ------------------------------------------------------------------ 小工具

const term = (key, text) => `<button class="term" data-term="${key}">${text}</button>`
const seg = (name, list, on, label) =>
  `<div class="seg" role="group" aria-label="${label}">${list
    .map(([v, t]) => `<button data-${name}="${v}" aria-pressed="${v == on}">${t}</button>`)
    .join('')}</div>`
const chips = (name, list, on, label) =>
  `<div class="chips" role="group" aria-label="${label}">${list
    .map(([v, t]) => `<button data-${name}="${v}" aria-pressed="${v == on}">${t}</button>`)
    .join('')}</div>`
const row = (a, b, cls) => `<div class="row"><span>${a}</span><b class="${cls || ''}">${b}</b></div>`
const plain = (text) => text.replace(/\d{4}-\d\d-\d\d/g, day)
/** 金額縮寫：1.23 億、4,567 萬。 */
export const big = (n) => {
  const a = Math.abs(n),
    s = n < 0 ? '−' : ''
  if (a >= 1e8) return s + (a / 1e8).toFixed(a >= 1e10 ? 0 : 2) + ' 億'
  if (a >= 1e4) return s + num(a / 1e4) + ' 萬'
  return s + num(a)
}
const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + num(Math.abs(n))
const pill = (p) =>
  `<b class="pill ${tone(p)}">${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p).toFixed(2)}%</b>`
export const skeleton = (n = 3) =>
  `<div aria-label="載入中" role="status">${'<div class="sk"></div>'.repeat(n)}</div>`
export const put = (id, html) => {
  const n = $(id)
  if (!n) return null
  n.innerHTML = html
  n.querySelectorAll('[data-w]').forEach((i) => (i.style.width = i.dataset.w + '%'))
  return n
}
const current = () => app.state.pending || app.state

/** 資料晚到時畫面可能已經換頁；確認還在同一個畫面才填進去。 */
async function fill(id, path, work) {
  const spot = $(id)
  try {
    const data = await once(path)
    if (spot && spot.isConnected) work(data)
  } catch (e) {
    if (spot && spot.isConnected)
      put(id, `<p class="note">${e.offline ? '連不上阿穩，這一塊先不顯示。' : esc(e.message)}</p>`)
  }
}
async function many(id, paths, work) {
  const spot = $(id)
  try {
    const all = await Promise.all(paths.map((p) => once(p)))
    if (spot && spot.isConnected) work(...all)
  } catch (e) {
    if (spot && spot.isConnected)
      put(id, `<p class="note">${e.offline ? '連不上阿穩，這一塊先不顯示。' : esc(e.message)}</p>`)
  }
}

// ------------------------------------------------------------------ 共用：狀態與即時報價

export const stopped = () => app.state.status.startsWith('stopped')

function notice() {
  const S = app.state
  if (app.off)
    return `<div class="alert"><b>連不上阿穩</b><p>下面是最後一次看到的數字。自動交易在雲端照常執行，不受手機影響。</p><button class="btn small" data-do="retry">再試一次</button></div>`
  if (S.status == 'stopped_mismatch')
    return `<div class="alert"><b>定期定額已自動停止</b><p>${esc(S.message)}</p><button class="btn small" data-do="diff">看看是哪裡不一樣</button></div>`
  if (S.late)
    return '<div class="alert"><b>阿穩超過一天沒有執行</b><p>雲端下一次執行會自動接著做，不會重複買。</p></div>'
  return ''
}

/** 盤中用即時報價，收盤後用官方收盤價。 */
export function live(symbol) {
  const q = app.quotes[symbol]
  return q && q.day >= (app.board?.day || '') ? q : null
}

export function retape() {
  const box = $('tape') || $('mTape')
  if (box && app.board) box.innerHTML = tape(app.board)
}

const px = (v) => v.toLocaleString('en-US', { maximumFractionDigits: 2 })

function tape(board) {
  const twse = live('TWSE'),
    tpex = live('TPEX'),
    base = board.indices[0],
    cards = []
  if (twse) cards.push(['加權指數', twse.price, (twse.price / twse.before - 1) * 100, twse.time])
  else if (base) cards.push(['加權指數', base.close, base.change, day(board.day) + '收盤'])
  if (tpex) cards.push(['櫃買指數', tpex.price, (tpex.price / tpex.before - 1) * 100, tpex.time])
  for (const b of board.breadth)
    cards.push([
      b.market + '漲跌家數',
      `${b.up}<i>/</i>${b.down}`,
      null,
      `漲停 ${b.limit_up}・跌停 ${b.limit_down}`
    ])
  return `<div class="tape" tabindex="0" role="region" aria-label="大盤指數">${cards
    .map(
      ([n, v, p, t]) =>
        `<div class="${p == null ? '' : 'tint-' + tone(p)}"><small>${n}</small><b>${typeof v == 'number' ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : v}</b>${p == null ? '' : `<span class="${tone(p)}">${pct(p / 100, 2)}</span>`}<small>${t}</small></div>`
    )
    .join('')}</div>`
}

// ------------------------------------------------------------------ 總覽

export const home = {
  html: () => `${notice()}<div id="tape">${skeleton(1)}</div>
<div class="hero"><p class="label">我的投資・每月 <span id="hAmount"></span> 元</p><p class="huge" id="hValue">—</p><p class="sub" id="hSub"></p></div>
<div id="hChart"></div>
<section class="card" id="pnl"><header><h2>每天賺多少、賠多少</h2></header><div id="pnlBody"></div></section>
<button class="card status" data-tab="more" id="pulse"><span class="beat"></span><span><b>自動投資運作中</b><small id="pulseText">讀取中</small></span>${ICON.go}</button>
<section class="card"><header><h2>持股</h2><button class="link" data-tab="trade">買賣紀錄</button></header><div id="mineHold"></div></section>
<section class="card"><header><h2>今天市場</h2><button class="link" data-tab="market">看盤</button></header><div id="mood">${skeleton(1)}</div></section>
<button class="card goal-card" data-page="goal"><span><small>存到目標</small><b id="goalText">設定一個目標，看要多久</b></span>${ICON.go}</button>
<button class="card goal-card" data-page="plan"><span><small>照這個計畫 10 年後</small><b id="tenText"></b></span>${ICON.go}</button>
<button class="card goal-card" data-page="keep"><span><small>《持續買進》台灣實測</small><b>現在 0050 跌了多少、該不該加碼、財富自由要多久</b></span>${ICON.go}</button>`,
  mount() {
    const S = app.state,
      c = current()
    $('hAmount').textContent = num(c.amount)
    $('hValue').innerHTML = `${num(S.value || 0)}<i>元</i>`
    const gain = (S.value || 0) - (S.put || 0)
    $('hSub').innerHTML = S.put
      ? `${esc(c.plan)}・已放進 ${num(S.put)} 元，<b class="${tone(gain)}">${signed(gain)} 元（${pct(gain / S.put)}）</b>`
      : `${esc(c.plan)}・${day(S.next_buy)}（${weekday(S.next_buy)}）第一次買進`
    mineChart('hChart')
    $('pulseText').textContent = stopped()
      ? '定期定額已停止'
      : `每月 5 日起自動買進，下一次 ${day(S.next_buy)}（${weekday(S.next_buy)}）`
    if (stopped()) $('pulse').classList.add('halt')
    put('mineHold', holdList())
    put('pnlBody', pnlCard())
    const more = $('pnlMore')
    if (more)
      more.onclick = () => {
        const o = $('pnlDays')
        o.classList.toggle('all')
        more.textContent = o.classList.contains('all') ? '收起' : '看最近 30 天'
      }
    const o = outcome(10)
    $('tenText').textContent = `放進 ${wan(o.put)}元，中間情況約 ${wan(o.mid.at(-1))}元（不保證）`
    fill('mood', 'board', (board) => {
      app.board = board
      put('tape', tape(board))
      put('mood', mood(board))
    })
    goalLine()
  }
}

// 損益：每天的「值多少 − 放進去多少」變化就是當天賺賠（不含新放進去的錢）
const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`
function pnlDays(series) {
  const s = (series || []).filter((p) => p.put > 0)
  return s.map((p, i) => {
    const b = i ? s[i - 1] : { value: 0, put: 0 }
    const d = p.value - p.put - (b.value - b.put)
    return { day: p.day, value: p.value, put: p.put, gain: p.value - p.put, d, r: b.value ? d / b.value : 0 }
  })
}
function costOf(symbol) {
  let c = 0
  for (const t of app.state.trades || [])
    if (t.symbol == symbol) c += t.side == 'buy' ? t.amount + t.fee : -(t.amount - t.fee)
  return c
}
function pnlCard() {
  const S = app.state,
    L = pnlDays(S.series)
  if (!L.length || !(S.trades || []).length)
    return `<p class="note">${S.put ? `已放進 ${num(S.put)} 元，但買單還沒成交（保護規則：價格不追高超過前一天收盤 1%），下一個交易日收盤後會自動用新價格再買。` : '還沒有成交，所以還沒有損益。'}第一次買到之後，每天收盤（約 15:40）這裡會寫出：今天賺賠多少、總共賺賠多少、每一檔各賺多少。</p>`
  const t = L.at(-1),
    mon = L.filter((x) => x.day.slice(0, 7) == t.day.slice(0, 7)).reduce((a, x) => a + x.d, 0)
  const gain = (S.value || 0) - (S.put || 0)
  const own = S.holdings.filter((h) => h.shares > 0)
  const max = Math.max(1, ...L.slice(-30).map((x) => Math.abs(x.d)))
  return `<div class="tiles pnl3">
<div><small>${md(t.day)} 當天</small><b class="${tone(t.d)}">${signed(Math.round(t.d))}</b><small class="${tone(t.d)}">${pct(t.r, 2)}</small></div>
<div><small>這個月</small><b class="${tone(mon)}">${signed(Math.round(mon))}</b><small>元</small></div>
<div><small>總共</small><b class="${tone(gain)}">${signed(Math.round(gain))}</b><small class="${tone(gain)}">${S.put ? pct(gain / S.put) : ''}</small></div></div>
<div class="pair">${row('現在總值', num(S.value) + ' 元')}${row('總共放進去', num(S.put) + ' 元')}${row('其中現金（還沒買）', num(S.cash) + ' 元')}${row('付掉的手續費', num(S.fees) + ' 元')}${S.dividends ? row('領到的股利', num(S.dividends) + ' 元', 'up') : ''}</div>
${
  own.length
    ? `<h3 class="mini">每一檔</h3><div class="pair">${own
        .map((h) => {
          const c = costOf(h.symbol),
            g = h.value - c
          return row(
            `${esc(h.name)}<small> ${num(h.shares)} 股・成本 ${num(Math.round(c))}</small>`,
            `${num(h.value)} 元 <b class="${tone(g)}">${signed(Math.round(g))}（${c ? pct(g / c) : '—'}）</b>`
          )
        })
        .join('')}</div>`
    : ''
}
<h3 class="mini pnl-head"><span>每天的賺賠</span><span>當天</span><span>收盤總值</span></h3>
<ol class="pnl-days" id="pnlDays">${L.slice(-30)
    .reverse()
    .map(
      (x, i) =>
        `<li${i >= 10 ? ' class="more"' : ''}><span>${md(x.day)}<small>週${weekday(x.day)}</small></span><span class="pbar"><span class="pb ${tone(x.d)}-bg" data-w="${Math.max(2, (Math.abs(x.d) / max) * 100).toFixed(1)}"></span></span><b class="${tone(x.d)}">${signed(Math.round(x.d))}</b><small>${num(Math.round(x.value))}</small></li>`
    )
    .join('')}</ol>
${L.length > 10 ? `<button class="link" id="pnlMore">看最近 ${Math.min(30, L.length)} 天</button>` : ''}
<p class="note">「當天」＝收盤後總值的變化扣掉當天新放進去的錢；紅色是賺、綠色是賠（台股習慣）。只算你的定期定額，不含選股實驗。</p>`
}

function holdList() {
  const own = app.state.holdings.filter((h) => h.shares > 0)
  return own.length
    ? `<section class="list">${own.map((h) => `<button class="row" data-stock="${h.symbol}"><span>${esc(h.name)}<small>${h.symbol}・${num(h.shares)} 股・${px(h.price)} 元</small></span><b>${num(h.value)} 元</b></button>`).join('')}</section>`
    : `<p class="note">還沒有持股。${day(app.state.next_buy)}買進後，這裡會列出你有幾股、值多少。</p>`
}

function mineChart(id) {
  const s = (app.state.series || []).filter((p) => p.put > 0),
    n = s.length
  if (n < 2) {
    put(id, '<p class="note">買進兩天後，這裡會畫出「放進去的錢」和「現在值多少」。</p>')
    return
  }
  put(
    id,
    `<div class="plot bleed" id="${id}Plot"></div><p class="key"><i class="k-mine"></i>現在值多少<i class="k-put"></i>放進去的錢</p><p class="note" id="${id}Say"></p>`
  )
  const say = (p) =>
    ($(id + 'Say').textContent = `${fullDay(p.day)}：放進 ${num(p.put)} 元，值 ${num(p.value)} 元`)
  say(s[n - 1])
  lineChart($(id + 'Plot'), {
    label: '我的投資走勢',
    bleed: true,
    zero: true,
    lines: [
      { values: s.map((p) => p.put), tone: 'put', dash: true },
      { values: s.map((p) => p.value), tone: 'mine', area: true }
    ],
    onMove: (i) => say(s[i == null ? n - 1 : i])
  })
}

function curve(id, account, mine, liveStart) {
  const s = account.series,
    n = s.length
  if (n < 2) {
    put(id, '<p class="note">全市場資料第一次要抓兩年多，約 40 分鐘；抓完這裡就會出現走勢。</p>')
    return
  }
  const first = s[0].value,
    gain = (s[n - 1].value / first - 1) * 100,
    bench = (s[n - 1].bench / s[0].bench - 1) * 100
  put(
    id,
    `<div class="plot bleed" id="${id}Plot"></div><p class="key"><i class="k-mine"></i>${mine ? '全自動帳戶' : '同一套規則重跑過去一年'}<i class="k-all0050"></i>同樣的錢全買 0050</p><p class="note" id="${id}Say">${mine ? '' : liveStart ? `模擬帳戶 ${day(liveStart)} 才開始，線還太短；先看同一套規則用真實行情重跑的結果：` : '同一套規則用真實行情重跑的結果：'}${fullDay(s[0].day)}起 ${pct(gain / 100)}，0050 ${pct(bench / 100)}。</p>`
  )
  lineChart($(id + 'Plot'), {
    label: '帳戶價值走勢',
    bleed: true,
    lines: [
      { values: s.map((p) => p.bench), tone: 'all0050', thin: true },
      { values: s.map((p) => p.value), tone: 'mine', area: true }
    ],
    onMove(i) {
      const p = s[i == null ? n - 1 : i]
      $(id + 'Say').textContent =
        `${fullDay(p.day)}：帳戶 ${num(p.value)} 元，全買 0050 是 ${num(p.bench)} 元`
    }
  })
}

function mood(board) {
  const b = board.breadth.find((x) => x.market == '上市')
  if (!b)
    return `<p class="note">${board.day ? '今天收盤後就會出現。' : '全市場資料第一次要抓兩年多，約 40 分鐘；抓完這裡就會出現。'}</p>`
  const all = b.up + b.down + b.flat,
    top = [...board.sectors].sort((x, y) => y.change - x.change),
    say = b.up > b.down * 2 ? '多數上漲' : b.down > b.up * 2 ? '多數下跌' : '漲跌互見'
  return `<p class="lead tight"><b>${say}</b>・上市 ${b.up} 漲 ${b.down} 跌，成交 ${big(b.value)} 元</p>
<div class="split-bar" role="img" aria-label="上漲 ${b.up} 家，持平 ${b.flat} 家，下跌 ${b.down} 家"><i class="up-bg" data-w="${((b.up / all) * 100).toFixed(1)}"></i><i class="flat-bg" data-w="${((b.flat / all) * 100).toFixed(1)}"></i><i class="down-bg" data-w="${((b.down / all) * 100).toFixed(1)}"></i></div>
<div class="pair">${row('最強類股', `${esc(top[0].name)} ${pct(top[0].change / 100, 2)}`, tone(top[0].change))}${row('最弱類股', `${esc(top.at(-1).name)} ${pct(top.at(-1).change / 100, 2)}`, tone(top.at(-1).change))}</div>`
}

function stockRow(p) {
  const q = live(p.symbol),
    price = q ? q.price : p.price,
    change = q ? (q.price / q.before - 1) * 100 : p.change
  return `<li><button data-stock="${p.symbol}"><span><b>${esc(p.name)}</b><small>${p.symbol}・${num(p.qty)} 股</small></span><span class="num"><b>${price.toFixed(2)}</b><small class="${tone(p.gain)}">${signed(p.gain)}</small></span>${pill(change)}</button></li>`
}

function orderList(list) {
  return `<ul class="orders">${list
    .map(
      (o) =>
        `<li><button data-stock="${o.symbol}"><i class="side ${o.side}">${o.side == 'buy' ? '買' : '賣'}</i><span><b>${esc(o.name)} <small>${o.symbol}</small></b><small>${esc(o.reason)}</small></span><span class="num"><b>${num(o.qty)} 股</b><small>${o.state == 'done' ? o.price.toFixed(2) : o.state == 'missed' ? '沒成交' : '開盤價'}</small></span></button></li>`
    )
    .join('')}</ul>`
}

// ------------------------------------------------------------------ 市場

const RANKS = [
  ['v', '成交值'],
  ['up', '漲幅'],
  ['down', '跌幅'],
  ['f', '外資買超'],
  ['t', '投信買超'],
  ['mine', '我的持股']
]

export const market = {
  html: () =>
    `${notice()}<div id="mTape">${skeleton(1)}</div>
<label class="search">${ICON.search}<input id="find" type="search" placeholder="搜尋代號或名稱，例如 2330、台積電" aria-label="搜尋股票" autocomplete="off" value="${esc(app.find)}"></label>
<div id="found"></div>
<section class="card"><header><h2>類股熱力圖</h2><span class="aside" id="mDay"></span></header><div class="plot heat-box" id="heat"></div><p class="note">格子越大成交越多；紅漲綠跌，顏色越深漲跌越多。點一格看那個類股。</p></section>
<section class="card"><header><h2>排行榜</h2></header>${chips('sort', RANKS, app.sort, '排行方式')}<div id="ranks">${skeleton(2)}</div></section>
<section class="card"><header><h2>美股</h2><span class="aside" id="usDay"></span></header><div id="usBoard">${skeleton(2)}</div></section>`,
  mount() {
    fill('usBoard', 'us', usBoard)
    many('ranks', ['board', 'auto/live'], (board, mine) => {
      app.board = board
      put('mTape', tape(board))
      if (!board.day) return put('ranks', '<p class="note">市場資料第一次下載中，大約需要半小時。</p>')
      put('mDay', day(board.day) + '收盤')
      treemap($('heat'), {
        label: '類股熱力圖',
        tone: heat,
        items: board.sectors.map((s) => ({
          ...s,
          size: s.value,
          text: pct(s.change / 100, 2),
          say: `${s.name} ${pct(s.change / 100, 2)}，成交 ${big(s.value)} 元`
        }))
      })
      ranks(board, mine)
      search(board)
    })
  }
}

const usd = (v) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function usBoard(rows) {
  if (!rows.length)
    return put('usBoard', '<p class="note">美股資料還沒抓到，收盤後的下一次自動執行就會出現。</p>')
  $('usDay').textContent = `美東 ${day(rows[0].day)}收盤`
  const index = rows.filter((r) => r.kind == 'index'),
    stocks = rows.filter((r) => r.kind == 'stock').sort((a, b) => b.change - a.change)
  put(
    'usBoard',
    `<div class="tape us-tape" tabindex="0" role="region" aria-label="美股指數">${index
      .map(
        (r) =>
          `<button class="tint-${tone(r.change)}" data-us="${esc(r.s)}"><small>${esc(r.n)}</small><b>${usd(r.close)}</b><span class="${tone(r.change)}">${pct(r.change / 100, 2)}</span></button>`
      )
      .join('')}</div>
<ul class="rank-list">${stocks
      .map(
        (r) =>
          `<li><button data-us="${esc(r.s)}"><span><b>${esc(r.n)}</b><small>${esc(r.s)}${r.year == null ? '' : `・一年 ${pct(r.year / 100)}`}</small></span><span class="num"><b>${usd(r.close)}</b><small>美元</small></span>${pill(r.change)}</button></li>`
      )
      .join('')}</ul>
<p class="note">資料來源 Yahoo 財經，美東收盤後更新，只給你看行情，不會拿來投資。你買的美股是台灣上市的 00646（元大 S&amp;P 500）。</p>`
  )
}

// ------------------------------------------------------------------ 子頁：美股

export const usstock = {
  title: (s) => s,
  html: () => `<div id="us">${skeleton(4)}</div>`,
  mount: (s) => fill('us', 'us/' + encodeURIComponent(s), usDetail)
}

function usDetail(d) {
  const all = d.bars,
    n = all.length
  if (n < 2) return put('us', '<p class="note">這一檔還沒有資料。</p>')
  const from = Math.max(0, n - app.span),
    b = all.slice(from),
    last = all[n - 1],
    change = last.adj / all[n - 2].adj - 1,
    year = all.slice(-250),
    high = Math.max(...year.map((x) => (x.high * x.close) / x.adj)),
    low = Math.min(...year.map((x) => (x.low * x.close) / x.adj)),
    unit = d.kind == 'index' ? '點' : '美元',
    ma = (k) =>
      all
        .map((_, i) => (i >= k - 1 ? all.slice(i - k + 1, i + 1).reduce((t, x) => t + x.adj, 0) / k : null))
        .slice(from)
  $('pageTitle').textContent = d.name
  put(
    'us',
    `<div class="hero"><p class="label">${esc(d.symbol)}・美股${d.kind == 'index' ? '指數' : ''}</p><p class="huge">${usd(last.close)}<i>${unit}</i></p><p class="sub"><b class="${tone(change)}">${pct(change, 2)}</b>・美東 ${fullDay(last.day)}收盤</p></div>
<div class="plot tall" id="uPlot"></div><p class="key"><i class="k-fast"></i>20 日線<i class="k-slow"></i>60 日線</p>${seg('span', SPANS, app.span, '期間')}
<section class="tiles"><div><small>一年最高</small><b>${usd(high)}</b><span>距離 ${pct(last.close / high - 1)}</span></div><div><small>一年最低</small><b>${usd(low)}</b><span>高出 ${pct(last.close / low - 1)}</span></div></section>
<p class="note">資料來源 Yahoo 財經，只給你看行情，阿穩不會買賣美股個股。</p>`
  )
  candleChart($('uPlot'), {
    label: `${d.name} K 線`,
    bars: b,
    days: [month(b[0].day), month(b.at(-1).day)],
    avg: [
      { values: ma(20), tone: 'fast' },
      { values: ma(60), tone: 'slow' }
    ],
    marks: []
  })
}

const heat = (p) =>
  p >= 3
    ? 'h-up3'
    : p >= 1
      ? 'h-up2'
      : p > 0
        ? 'h-up1'
        : p <= -3
          ? 'h-dn3'
          : p <= -1
            ? 'h-dn2'
            : p < 0
              ? 'h-dn1'
              : 'h-0'

function ranks(board, mine) {
  const held = new Set(mine.positions.map((p) => p.symbol)),
    by = {
      v: (a, b) => b.v - a.v,
      up: (a, b) => b.p - a.p,
      down: (a, b) => a.p - b.p,
      f: (a, b) => b.f - a.f,
      t: (a, b) => b.t - a.t,
      mine: (a, b) => b.v - a.v
    }[app.sort],
    list = board.stocks.filter((s) => (app.sort == 'mine' ? held.has(s.s) : s.v > 1e7)).sort(by),
    col = { f: '外資', t: '投信' }[app.sort]
  put(
    'ranks',
    list.length
      ? `<ul class="rank-list">${list
          .slice(0, app.more)
          .map(
            (s, i) =>
              `<li><button data-stock="${s.s}"><em>${i + 1}</em><span><b>${esc(s.n)}${held.has(s.s) ? '<i class="own">持有</i>' : ''}</b><small>${s.s}・${esc(s.i)}</small></span><span class="num"><b>${s.c.toLocaleString('en-US', { maximumFractionDigits: 2 })}</b><small>${col ? `${col} ${big(s[app.sort])}` : `成交 ${big(s.v)}`}</small></span>${pill(s.p)}</button></li>`
          )
          .join(
            ''
          )}</ul>${list.length > app.more ? '<button class="btn ghost" data-do="more">再看 30 檔</button>' : ''}${col && board.flow_day != board.day ? `<p class="note">法人資料是 ${day(board.flow_day)} 的。</p>` : ''}`
      : `<p class="note">${app.sort == 'mine' ? '目前沒有持股。' : '沒有資料。'}</p>`
  )
}

export function search(board) {
  const box = $('found'),
    q = app.find.trim()
  if (!box) return
  if (!q) return (box.innerHTML = '')
  const hits = board.stocks.filter((s) => s.s.startsWith(q) || s.n.includes(q)).slice(0, 8)
  box.innerHTML = `<section class="card tight"><ul class="rank-list">${
    hits
      .map(
        (s) =>
          `<li><button data-stock="${s.s}"><span><b>${esc(s.n)}</b><small>${s.s}・${esc(s.i)}</small></span><span class="num"><b>${px(s.c)}</b></span>${pill(s.p)}</button></li>`
      )
      .join('') || '<li class="note">找不到符合的股票</li>'
  }</ul></section>`
}

// ------------------------------------------------------------------ 選股

export const picks = {
  html: () =>
    `${notice()}<p class="note">選股實驗：用 100 萬模擬金示範自動選股，只給你參考，不算進你的錢。你自己的定期定額（${esc(current().plan)}・每月 ${num(current().amount)} 元）不受這裡影響。</p><div id="pk">${skeleton(3)}</div>`,
  mount: () =>
    fill('pk', 'auto/live', (a) => {
      const f = a.funnel,
        steps = [
          ['今天有成交的股票', f[0]],
          ['成交夠熱絡、股價超過 10 元', f[1]],
          ['過去一年是漲的', f[2]],
          ['股價站上半年線', f[3]],
          ['裡面挑最穩的 20 檔', Math.min(20, f[3] || 0)]
        ]
      put(
        'pk',
        `<div class="hero"><p class="label">自動選股</p><h1>${a.picks.length ? `今天符合條件的最穩 ${Math.min(20, a.picks.length)} 檔` : '今天收盤後第一次選股'}</h1><p class="sub">${a.picks_day ? `${day(a.picks_day)}收盤後算的。` : ''}${a.start ? `再 ${a.review_in} 個交易日正式換股。` : ''}</p></div>
${f.length ? `<section class="card"><header><h2>一層一層篩下來</h2></header><ol class="funnel">${steps.map(([t, n]) => `<li><span>${t}</span><b>${num(n)} 檔</b><div class="track"><i class="f-mine" data-w="${((n / f[0]) * 100).toFixed(1)}"></i></div></li>`).join('')}</ol></section>` : ''}
<section class="card"><header><h2>名單</h2><span class="aside">波動由小到大</span></header>${
          a.picks.length
            ? `<ol class="rank-list">${a.picks
                .slice(0, 30)
                .map(
                  (p) =>
                    `${p.rank == 21 ? '<li class="divider">候補：前 20 檔有空位時依序補進</li>' : ''}<li><button data-stock="${p.symbol}"><em>${p.rank}</em><span><b>${esc(p.name)}${a.positions.some((x) => x.symbol == p.symbol) ? '<i class="own">持有</i>' : ''}</b><small>${p.symbol}・一年 ${pct(p.gain, 0)}・高於半年線 ${pct(p.above)}</small></span><span class="num"><b>${px(p.close)}</b><small>波動 ${(p.sway * 100).toFixed(0)}%</small></span></button></li>`
                )
                .join(
                  ''
                )}</ol><p class="note">前 20 名會買進；已經持有的，掉出前 60 名才換掉，避免一直換股。</p>`
            : '<p class="note">今天收盤後就會出現。</p>'
        }</section>
<section class="card"><header><h2>賣出規則</h2></header><ul class="checks"><li class="m-bad"><i>${ICON.bad}</i>收盤跌破半年線，隔天開盤賣出</li><li class="m-wait"><i>${ICON.wait}</i>每 20 個交易日重新排名，掉出前 60 名就換掉</li><li class="m-done"><i>${ICON.done}</i>一半資金固定放台灣 50，偏離超過 5% 才調整</li></ul></section>
<section class="card"><header><h2>這套方法怎麼來的</h2></header><p class="lead">先用 2008 到 2017 年的資料試了 132 種做法，選出一種，再拿 2018 到 2026 年從沒看過的資料只驗一次。</p><table><thead><tr><th>期間</th><th>每年平均</th><th>最深跌幅</th></tr></thead><tbody>
<tr><th>2008–2017 選股</th><td class="up">+12.7%</td><td>−21.1%</td></tr><tr><th>2008–2017 0050</th><td class="up">+6.3%</td><td>−50.1%</td></tr>
<tr><th>2018–2026 選股</th><td class="up">+16.9%</td><td>−20.8%</td></tr><tr><th>2018–2026 0050</th><td class="up">+24.4%</td><td>−34.0%</td></tr>
<tr><th>2018–2026 一半一半</th><td class="up">+21.1%</td><td>−22.7%</td></tr></tbody></table><p class="note">已扣手續費、證交稅和每邊 0.2% 滑價，含已下市的股票。最近八年 0050 賺得比選股多，但跌得更深；一半一半是兩者折衷，這也是全自動帳戶的配置。過去的結果不保證未來。</p></section>`
      )
    })
}

// ------------------------------------------------------------------ 交易

export const trade = {
  html: () =>
    `${notice()}${seg(
      'acct',
      [
        ['mine', '我的帳戶'],
        ['live', '選股實驗'],
        ['past', '選股重跑']
      ],
      app.acct,
      '帳戶'
    )}<div id="tr">${app.acct == 'mine' ? mine() : skeleton(3)}</div>`,
  mount: () => {
    if (app.acct == 'mine') return mineChart('trChart')
    fill('tr', 'auto/' + app.acct, (a) => {
      const n = a.series.length,
        gain = a.value - a.put,
        bench = a.bench - a.put,
        wait = a.orders.filter((o) => o.state == 'wait').sort((x, y) => x.id - y.id),
        done = a.orders.filter((o) => o.state != 'wait'),
        days = []
      for (const o of done) {
        if (days.at(-1)?.d != (o.filled || o.decided)) days.push({ d: o.filled || o.decided, list: [] })
        days.at(-1).list.push(o)
      }
      put(
        'tr',
        `<div class="hero"><p class="label">${app.acct == 'live' ? `全自動帳戶・${a.start ? day(a.start) + '開始' : '還沒開始'}` : `從 ${day(a.start)} 開始用真實行情重跑`}</p><p class="huge">${num(a.value)}<i>元</i></p><p class="sub">本金 ${num(a.put)} 元，<b class="${tone(gain)}">${signed(gain)} 元（${pct(gain / a.put)}）</b></p></div>
${n > 1 ? '<div id="trChart"></div>' : ''}
<section class="tiles three"><div><small>同期全買 0050</small><b class="${tone(bench)}">${pct(bench / a.put)}</b></div><div><small>最深跌幅</small><b>${pct(a.worst)}</b><span>0050 ${pct(a.bench_worst)}</span></div><div><small>已賣出</small><b>${a.wins + a.losses} 筆</b><span>賺 ${a.wins}・賠 ${a.losses}</span></div></section>
<section class="tiles"><div><small>現金</small><b>${big(a.cash)}</b></div><div><small>已實現損益</small><b class="${tone(a.realized)}">${signed(a.realized)}</b></div></section>
<section class="card"><header><h2>持股 ${a.positions.length} 檔</h2><span class="aside">市值 ${big(a.value - a.cash)}</span></header>${a.positions.length ? `<ul class="rank-list">${a.positions.map(stockRow).join('')}</ul>` : '<p class="note">還沒有持股。</p>'}</section>
${wait.length ? `<section class="card"><header><h2>等待開盤成交 ${wait.length} 筆</h2></header>${orderList(wait)}</section>` : ''}
<section class="card"><header><h2>成交紀錄</h2></header>${
          days.length
            ? days
                .slice(0, 20)
                .map((x) => `<h3 class="month">${fullDay(x.d)}</h3>${orderList(x.list)}`)
                .join('')
            : '<p class="note">還沒有成交。</p>'
        }</section>
${
  a.notes.length
    ? `<section class="card"><header><h2>除權息與股數調整</h2></header><ul class="runs">${a.notes
        .slice(0, 12)
        .map(([d, t]) => `<li><time>${day(d)}</time><span>${esc(t)}</span></li>`)
        .join('')}</ul></section>`
    : ''
}
<p class="note">模擬成交：用隔天開盤價，再往不利方向多算 0.2%；手續費 0.1425%（最低 20 元），賣出證交稅 0.3%（ETF 0.1%）。開盤就漲停買不到、跌停賣不掉，都照真實規則處理。</p>`
      )
      if (n > 1) curve('trChart', a, app.acct == 'live')
    })
  }
}

function mine() {
  const S = app.state,
    c = current(),
    gain = (S.value || 0) - (S.put || 0),
    trades = [...S.trades].reverse()
  return `<div class="hero"><p class="label">${esc(c.plan)}・每月 ${num(c.amount)} 元</p><p class="huge">${num(S.value || 0)}<i>元</i></p><p class="sub">${S.put ? `放進 ${num(S.put)} 元，<b class="${tone(gain)}">${signed(gain)} 元（${pct(gain / S.put)}）</b>` : `${day(S.next_buy)}（${weekday(S.next_buy)}）第一次買進`}</p></div>
<div id="trChart"></div>
<section class="tiles three"><div><small>現金</small><b>${num(S.cash || 0)}</b></div><div><small>手續費</small><b>${num(S.fees || 0)}</b></div><div><small>配息</small><b>${num(S.dividends || 0)}</b></div></section>
<section class="card"><header><h2>持股</h2></header>${holdList()}</section>
<section class="card"><header><h2>買賣紀錄</h2><button class="link" data-page="log">按月份看</button></header>${
    trades.length
      ? `<section class="list">${trades
          .slice(0, 12)
          .map(
            (t) =>
              `<button class="row" data-trade="${S.trades.indexOf(t)}"><span>${t.side == 'buy' ? '買進' : '賣出'}${esc(t.name)}<small>${fullDay(t.day)}・${num(t.shares)} 股・每股 ${t.price.toFixed(2)} 元</small></span><b>${num(t.amount)} 元</b></button>`
          )
          .join('')}</section>`
      : '<p class="note">還沒有成交。</p>'
  }</section>
<p class="note">選股實驗是 100 萬模擬金的另一個帳戶，只給你看自動選股怎麼運作，不算進你的錢。</p>
<p class="note">模擬成交：當天收盤價再往不利方向多算 0.1%；手續費 0.1425%、最低 1 元（零股，各券商規定不同，開戶時請確認）。</p>`
}

// ------------------------------------------------------------------ 全部

export const more = {
  html() {
    const S = app.state,
      look = localStorage.look || 'dark'
    return `${notice()}<section class="pilot ${stopped() || app.off ? 'halt' : ''}" id="pilot"><span class="orb"><i></i></span><h1>${app.off ? '現在連不上' : '自動駕駛運作中'}</h1><p id="pilotText">交易日 15:40、18:10、21:10 自動執行</p></section>
<div id="engine">${skeleton(2)}</div>
<section class="list"><button class="row" data-page="goal"><span>存到目標<small>多久可以存到 100 萬、1,000 萬</small></span>${ICON.go}</button><button class="row" data-page="lab"><span>八種長期做法實測<small>2018 年起每月 5,000 元</small></span>${ICON.go}</button></section>
<section class="card plan-card"><p class="label">我的投資（定期定額）</p><h2>${esc(current().plan)}，每月 ${num(current().amount)} 元</h2><p class="sub">${S.put > 0 ? `放進 ${num(S.put)} 元，現在 ${num(S.value)} 元` : `${day(S.next_buy)}（${weekday(S.next_buy)}）第一次買進`}</p></section>
<section class="list"><button class="row" data-page="plan"><span>調整定期定額</span>${ICON.go}</button><button class="row" data-page="log"><span>定期定額的買賣紀錄</span>${ICON.go}</button><button class="row" data-do="crash"><span>如果遇到大跌會怎樣？</span>${ICON.go}</button><button class="row" data-do="redo"><span>重新回答三個問題</span>${ICON.go}</button></section>
<section class="list"><button class="row" data-do="lockNow"><span>立刻鎖上<small>下次要輸入密碼</small></span>${ICON.go}</button><button class="row" data-do="changePin"><span>更改密碼</span>${ICON.go}</button></section>
<section class="card"><header><h2>外觀</h2></header>${seg(
      'look',
      [
        ['dark', '深色'],
        ['light', '淺色'],
        ['auto', '跟著系統']
      ],
      look,
      '外觀'
    )}</section>
<div id="halt"></div>
<section class="list">${row('每日存檔', S.backup_day ? day(S.backup_day) : '還沒有')}${row('雲端備份（GitHub 私人）', S.cloud_day ? day(S.cloud_day) : '沒有設定')}${row('資金', '全部是模擬金')}${row('資料來源', '證交所、櫃買中心')}${row('版本', '<span id="version"></span>')}</section>`
  },
  mount() {
    fill('version', 'live', (x) => ($('version').textContent = x.version))
    many('engine', ['autopilot', 'feeds', 'auto/live'], (p, f, a) => {
      const halt = a.stopped && stopped()
      put(
        'halt',
        app.off
          ? ''
          : a.stopped || stopped()
            ? '<button class="btn" data-do="resume">重新開始自動交易</button>'
            : '<button class="btn stop" data-do="stop">停止全部自動交易</button>'
      )
      if (halt) $('pilot').classList.add('halt')
      $('pilot').querySelector('h1').textContent = app.off
        ? '現在連不上'
        : halt
          ? '自動交易已停止'
          : '自動駕駛運作中'
      const last = p.runs.find((r) => r.ended)
      $('pilotText').textContent = last
        ? `最近一次 ${day(last.ended)} ${clock(last.ended)} 完成・下一次 ${p.next_runs[0]}`
        : '交易日 15:40、18:10、21:10 自動執行'
      put(
        'engine',
        `<section class="card"><header><h2>每天自動做的事</h2><span class="aside">${p.day ? day(p.day) : ''}</span></header><ol class="flow">${[
          ...p.steps.map((s) => [s.state, s.name, plain(s.detail), clock(s.at)]),
          ...f.jobs.map((j) => [j.state, j.name, j.detail, j.at ? clock(j.at) : '']),
          [
            a.last ? 'done' : 'wait',
            '全自動選股與下單',
            a.last
              ? `處理到 ${day(a.last)}，等待成交 ${a.orders.filter((o) => o.state == 'wait').length} 筆`
              : '等市場資料到齊',
            ''
          ]
        ]
          .map(
            ([st, n, d, t]) =>
              `<li class="m-${st}"><i>${ICON[st]}</i><div><b>${esc(n)}</b><small>${esc(d)}</small></div><time>${t}</time></li>`
          )
          .join('')}</ol></section>
<section class="tiles three"><div><small>準時完成</small><b>${p.reliability.on_time == null ? '還沒有' : (p.reliability.on_time * 100).toFixed(0) + '%'}</b><span>目標 95%</span></div><div><small>帳目不符</small><b>${p.reliability.mismatches} 次</b><span>目標 0 次</span></div><div><small>市場資料</small><b>${num(f.days)} 天</b><span>${num(f.stocks)} 檔</span></div></section>`
      )
    })
  }
}

// ------------------------------------------------------------------ 子頁：個股

const SPANS = [
  [64, '3 月'],
  [130, '半年'],
  [250, '1 年'],
  [9999, '全部']
]

export const stock = {
  title: (s) => s,
  html: () => `<div id="st">${skeleton(4)}</div>`,
  mount: (s) => fill('st', 'stock/' + s, detail)
}

function detail(d) {
  const all = d.bars,
    n = all.length,
    from = Math.max(0, n - app.span),
    b = all.slice(from),
    q = live(d.symbol),
    last = all[n - 1],
    before = all[n - 2] || last,
    price = q ? q.price : last.close,
    change = q ? q.price / q.before - 1 : last.adj / before.adj - 1,
    year = all.slice(-250),
    high = Math.max(...year.map((x) => (x.high * x.close) / x.adj)),
    low = Math.min(...year.map((x) => (x.low * x.close) / x.adj)),
    money = (v) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    f = d.facts,
    held = d.qty ? price * d.qty - d.cost : 0,
    ma = (k) =>
      all
        .map((_, i) => (i >= k - 1 ? all.slice(i - k + 1, i + 1).reduce((t, x) => t + x.adj, 0) / k : null))
        .slice(from),
    at = Object.fromEntries(b.map((x, i) => [x.day, i]))
  $('pageTitle').textContent = d.name
  put(
    'st',
    `<div class="hero"><p class="label">${d.symbol}・${esc(d.market)}・${esc(d.industry)}${d.qty ? '<i class="own">持有</i>' : ''}</p><p class="huge">${price.toLocaleString('en-US', { maximumFractionDigits: 2 })}<i>元</i></p><p class="sub"><b class="${tone(change)}">${pct(change, 2)}</b> ${q ? `盤中 ${q.time}` : day(last.day) + '收盤'}</p></div>
<div class="plot tall" id="sPlot"></div><p class="key"><i class="k-fast"></i>20 日線<i class="k-slow"></i>60 日線<i class="k-buy"></i>模擬買進<i class="k-sell"></i>模擬賣出</p>${seg('span', SPANS, app.span, '期間')}
<section class="tiles"><div><small>開盤</small><b>${money((last.open * last.close) / last.adj)}</b></div><div><small>成交量</small><b>${big(last.volume / 1000)} 張</b></div><div><small>一年最高</small><b>${money(high)}</b><span>距離 ${pct(price / high - 1)}</span></div><div><small>一年最低</small><b>${money(low)}</b></div></section>
${d.qty ? `<section class="card"><header><h2>我的持股</h2></header><div class="pair">${row('股數', num(d.qty) + ' 股')}${row('成本', num(d.cost) + ' 元')}${row('市值', num(price * d.qty) + ' 元')}${row('損益', `${signed(held)} 元（${pct(held / d.cost)}）`, tone(held))}</div></section>` : ''}
${d.checks.length ? `<section class="card"><header><h2>自動選股怎麼看它</h2><span class="aside">${d.rank ? `排第 ${d.rank} 名` : ''}</span></header><ul class="checks">${d.checks.map(([t, ok, v]) => `<li class="m-${ok ? 'done' : 'bad'}"><i>${ICON[ok ? 'done' : 'bad']}</i>${esc(t)}<b>${esc(v)}</b></li>`).join('')}</ul><p class="note">${d.checks.every((c) => c[1]) ? (d.rank && d.rank <= 20 ? '全部符合，而且夠穩，在買進名單內。' : '全部符合，但還有更穩的股票排在前面。') : '有條件沒過，自動交易不會買。'}</p></section>` : ''}
${d.marks.length ? `<section class="card"><header><h2>模擬買賣</h2></header><ul class="runs">${d.marks.map((m) => `<li><time>${day(m.day)}</time><span>${m.side == 'buy' ? '買' : '賣'} ${num(m.qty)} 股 @ ${m.price}<small>${esc(m.reason)}</small></span></li>`).join('')}</ul></section>` : ''}
${d.flows.length ? `<section class="card"><header><h2>外資買賣超</h2><span class="aside">近 ${Math.min(20, d.flows.length)} 天，單位張</span></header><div class="plot short" id="sF"></div><header class="sub-head"><h2>投信買賣超</h2></header><div class="plot short" id="sT"></div></section>` : ''}
${f.pe !== undefined ? `<section class="card"><header><h2>基本面</h2></header><div class="pair">${row('本益比', f.pe ? f.pe.toFixed(1) + ' 倍' : '沒有（虧損或 ETF）')}${row('股價淨值比', f.pb ? f.pb.toFixed(2) + ' 倍' : '—')}${row('殖利率', f.pay != null ? f.pay + '%' : '—')}${f.eps != null ? row(`每股盈餘（${esc(f.term)}）`, f.eps + ' 元') : ''}${f.revenue ? row(`${month(f.month)}營收`, big(f.revenue) + ' 元') : ''}${f.yoy != null ? row('營收比去年同月', pct(f.yoy / 100), tone(f.yoy)) : ''}</div></section>` : ''}`
  )
  candleChart($('sPlot'), {
    label: `${d.name} K 線`,
    bars: b,
    days: [month(b[0].day), month(b.at(-1).day)],
    avg: [
      { values: ma(20), tone: 'fast' },
      { values: ma(60), tone: 'slow' }
    ],
    marks: d.marks.filter((m) => m.day in at).map((m) => ({ i: at[m.day], side: m.side }))
  })
  const fl = d.flows.slice(-20)
  if (fl.length) {
    const ends = [day(fl[0].day), day(fl.at(-1).day)]
    columns($('sF'), { label: '外資買賣超', values: fl.map((x) => x.foreigner / 1000), days: ends })
    columns($('sT'), { label: '投信買賣超', values: fl.map((x) => x.trust / 1000), days: ends })
  }
}

// ------------------------------------------------------------------ 子頁：類股

export const sector = {
  title: (s) => s,
  html: () => `<div id="sec">${skeleton(3)}</div>`,
  mount: (name) =>
    fill('sec', 'board', (board) => {
      const list = board.stocks.filter((s) => s.i == name).sort((a, b) => b.v - a.v),
        s = board.sectors.find((x) => x.name == name)
      put(
        'sec',
        `<div class="hero"><p class="label">${list.length} 檔・成交 ${big(s.value)} 元</p><p class="huge ${tone(s.change)}">${pct(s.change / 100, 2)}</p><p class="sub">依成交金額加權的平均漲跌</p></div><section class="card tight"><ul class="rank-list">${list
          .slice(0, 80)
          .map(
            (x) =>
              `<li><button data-stock="${x.s}"><span><b>${esc(x.n)}</b><small>${x.s}・成交 ${big(x.v)}</small></span><span class="num"><b>${px(x.c)}</b></span>${pill(x.p)}</button></li>`
          )
          .join('')}</ul></section>`
      )
    })
}

// ------------------------------------------------------------------ 子頁：存到目標

const RATES = [
  [0.04, '保守', 'rest'],
  [0.07, '中等', 'mine'],
  [0.1, '樂觀', 'all0050']
]
export const goal = {
  title: () => '存到目標',
  html: () =>
    `${seg(
      'target',
      [
        [1e6, '100 萬'],
        [3e6, '300 萬'],
        [1e7, '1,000 萬'],
        [3e7, '3,000 萬']
      ],
      app.target,
      '目標'
    )}
<section class="card"><p class="label">每個月存</p><p class="huge" id="gMonthly">${num(app.monthly)}<i>元</i></p><input type="range" id="monthly" aria-label="每月投入" min="500" max="100000" step="500" value="${app.monthly}"><div class="ends"><span>500</span><span>100,000</span></div>
${seg(
  'raise',
  [
    [0, '每年不加碼'],
    [0.05, '每年多 5%'],
    [0.1, '每年多 10%']
  ],
  app.raise,
  '每年加碼'
)}</section>
<div id="gOut"></div>`,
  mount: () => goal.update(),
  update() {
    const start = app.startMoney,
      out = RATES.map(([r]) => {
        let v = start,
          m = app.monthly,
          months = 0
        const path = [v]
        while (v < app.target && months < 600) {
          v = v * (1 + r / 12) + m
          months++
          if (months % 12 == 0) {
            path.push(v)
            m *= 1 + app.raise
          }
        }
        return { months, path, reached: v >= app.target }
      }),
      most = Math.max(...out.map((o) => o.path.length))
    put(
      'gOut',
      `<section class="card"><header><h2>大概要多久</h2></header><div class="years-out">${out
        .map(
          (o, i) =>
            `<div><small><i class="k-${RATES[i][2]}"></i>${RATES[i][1]}・每年 ${RATES[i][0] * 100}%</small><b>${o.reached ? `${Math.floor(o.months / 12)} 年 ${o.months % 12} 個月` : '50 年以上'}</b></div>`
        )
        .join(
          ''
        )}</div><div class="plot" id="gPlot"></div><p class="note">從現在的模擬資產 ${num(start)} 元開始算。報酬率是假設，不是保證：過去台股長期平均大約每年 7% 到 10%，但有些年份會大跌。真正能控制的是每個月存多少、存多久。</p></section>
<section class="card"><header><h2>里程碑</h2></header><ul class="runs">${[1e5, 1e6, 3e6, 1e7, 3e7]
        .filter((t) => t <= app.target)
        .map((t) => {
          const p = out[1].path.findIndex((v) => v >= t)
          return `<li><time>${big(t)} 元</time><span>${p < 0 ? (t <= start ? '已達成' : '超過 50 年') : p == 0 ? '已達成' : `中等情況約第 ${p} 年`}</span></li>`
        })
        .join('')}</ul></section>`
    )
    lineChart($('gPlot'), {
      label: '三種報酬率下的資產成長',
      zero: true,
      axis: big,
      days: ['現在', most - 1 + ' 年後'],
      lines: [
        { values: Array(most).fill(app.target), tone: 'put', dash: true },
        ...out.map((o, i) => ({
          values: o.path.concat(Array(most - o.path.length).fill(o.path.at(-1))),
          tone: RATES[i][2]
        }))
      ]
    })
  }
}

// ------------------------------------------------------------------ 子頁：八種做法

export const lab = {
  title: () => '八種長期做法實測',
  html: () => `<div id="lab">${skeleton(3)}</div>`,
  mount: () => fill('lab', 'lab', eight)
}

function yearly(L, s) {
  const ends = {}
  L.days.forEach((d, i) => (ends[d.slice(0, 4)] = i))
  let before = 1
  return Object.entries(ends).map(([y, i]) => {
    const r = s.nav[i] / before - 1
    before = s.nav[i]
    return [y, r]
  })
}

function eight(L) {
  const list = [...L.strategies].sort((a, b) => b.final - a.final),
    p = L.strategies.find((s) => s.key == app.picked) || list[0],
    rest = L.strategies.filter((s) => s.key != p.key),
    years = yearly(L, p),
    most = Math.max(...years.map((y) => Math.abs(y[1])))
  put(
    'lab',
    `<h1>九年下來，${esc(list[0].name)} 賺最多${list.every((s) => s.mdd >= list[0].mdd) ? '，也跌最深' : ''}</h1><p class="lead" id="eDay"></p>
<div class="plot tall" id="ePlot"></div><p class="key"><i class="k-mine"></i>${esc(p.name)}<i class="k-rest"></i>其他七種<i class="k-put"></i>放進去的錢</p>
<section class="card"><header><h2>每月 ${num(L.monthly)} 元，最後變成</h2></header><ol class="rank">${list
      .map(
        (s) =>
          `<li><button data-pick="${s.key}" aria-pressed="${s.key == p.key}"><span>${esc(s.name)}</span><b>${wan(s.final)}</b><div class="track"><i class="${s.key == p.key ? 'f-mine' : 'f-rest'}" data-w="${((s.final / list[0].final) * 100).toFixed(1)}"></i></div></button></li>`
      )
      .join('')}</ol><p class="note">總共放進 ${num(L.put)} 元。點一種，上面的圖會跟著換。</p></section>
<section class="card"><header><h2>報酬越高，通常跌得越深</h2></header><div class="plot" id="eRisk"></div></section>
<section class="card"><header><h2>${esc(p.name)}每年的成績</h2></header><ul class="years">${years
      .map(
        ([y, r]) =>
          `<li><span>${y}</span><div class="two"><i class="${r < 0 ? 'neg' : 'pos'}" data-w="${((Math.abs(r) / most) * 50).toFixed(1)}"></i></div><b class="${tone(r)}">${pct(r)}</b></li>`
      )
      .join(
        ''
      )}</ul><p class="note">2018 年從 2 月算起，2026 年算到 12 月 10 日。最深跌幅 ${pct(p.mdd)}，九年交易成本約 ${num(p.cost)} 元。</p></section>`
  )
  const n = L.days.length,
    show = (i) => {
      const k = i == null ? n - 1 : i
      $('eDay').innerHTML =
        `${i == null ? '到 ' : ''}${fullDay(L.days[k])}，${esc(p.name)}是 <b>${num(p.value[k])} 元</b>`
    }
  show(null)
  lineChart($('ePlot'), {
    label: `八種做法的價值走勢，標出${p.name}`,
    zero: true,
    days: [month(L.days[0]), month(L.days[n - 1])],
    axis: (v) => (v ? v / 1e4 + ' 萬' : '0'),
    lines: [
      ...rest.map((s) => ({ values: s.value, tone: 'rest', quiet: true })),
      { values: L.paid, tone: 'put', dash: true },
      { values: p.value, tone: 'mine' }
    ],
    onMove: show
  })
  scatter($('eRisk'), {
    label: '八種做法的報酬與最深跌幅',
    picked: p.key,
    points: L.strategies.map((s) => ({
      ...s,
      say: `${s.name}，平均每年 ${pct(s.cagr)}，最深跌幅 ${pct(s.mdd)}`
    }))
  })
}

// ------------------------------------------------------------------ 子頁：定期定額

export function outcome(years) {
  const c = years ? current() : app,
    p = D.proj[c.plan],
    k = c.amount / 5000,
    y = years || app.years,
    grow = (list) => [0, ...list.slice(0, y)].map((v) => v * k)
  return {
    lo: grow(p.p10),
    mid: grow(p.p50),
    hi: grow(p.p90),
    put: c.amount * 12 * y,
    lose: p.lossprob[y - 1],
    assumed: p.assumed
  }
}

export const plan = {
  title: () => '調整定期定額',
  html() {
    const deep = DEEPEST[app.plan]
    return `${seg(
      'plan',
      Object.keys(PLAN).map((k) => [k, k]),
      app.plan,
      '計畫'
    )}
<section class="card"><div class="split">${ring(PLAN[app.plan], '目標比例')}<ul>${SYMBOLS.map((k, i) => `<li><i class="r${i}"></i><span>${ETF[k].name}<small>${ETF[k].about}</small></span><b>${PLAN[app.plan][i]}%</b></li>`).join('')}</ul></div><p class="note">過去${term('drop', '最深跌過')} ${deep}%，也就是 10 萬曾經變成約 ${((100 - deep) / 10).toFixed(1)} 萬。</p></section>
<section class="card"><p class="label">每個月投入</p><p class="huge" id="amountText">${num(app.amount)}<i>元</i></p><input type="range" id="amount" aria-label="每月投入金額" min="1000" max="20000" step="500" value="${app.amount}"><div class="ends"><span>1,000</span><span>20,000</span></div></section>
<section class="card"><header><h2>以後可能變成多少</h2></header>${seg(
      'years',
      [
        [3, '3 年'],
        [5, '5 年'],
        [10, '10 年']
      ],
      app.years,
      '幾年'
    )}<div class="plot" id="fan"></div><p class="key"><i class="k-mine"></i>中間情況<i class="k-band"></i>${term('range', '常見範圍')}<i class="k-put"></i>投入的錢</p><div id="fanText"></div></section>
${app.state.plan && app.onboard < 0 ? `<div class="dock"><button class="btn" id="save" data-do="save"></button><p class="note center" id="saveText"></p></div>` : ''}`
  },
  mount() {
    plan.update()
  },
  update() {
    const o = outcome()
    lineChart($('fan'), {
      label: `${app.years} 年後可能的結果`,
      zero: true,
      axis: (v) => (v ? +(v / 1e4).toFixed(1) + ' 萬' : '0'),
      band: { lo: o.lo, hi: o.hi },
      lines: [
        { values: o.mid.map((_, i) => app.amount * 12 * i), tone: 'put', dash: true },
        { values: o.mid, tone: 'mine' }
      ]
    })
    put(
      'fanText',
      `<div class="pair">${row('總共放進去', wan(o.put) + '元')}${row('中間情況', wan(o.mid.at(-1)) + '元')}${row('常見範圍', `${wan(o.lo.at(-1))}到 ${wan(o.hi.at(-1))}元`)}${row('到時候仍虧錢的機會', `約 ${Math.round(o.lose * 100)}%`)}</div><p class="note">估計值，不是保證。平均每年報酬假設為 ${(o.assumed * 100).toFixed(1)}%，低於過去實際數字。</p>`
    )
    const save = $('save')
    if (!save) return
    const c = current(),
      same = c.plan == app.plan && c.amount == app.amount
    save.disabled = same || app.off
    save.textContent = same ? (app.state.pending ? '已儲存' : '目前就是這個計畫') : '改成這個計畫'
    $('saveText').textContent = '修改會從下一個還沒開始的投資月生效。'
  }
}

export const log = {
  title: () => '定期定額紀錄',
  html() {
    const S = app.state,
      months = []
    if (!S.trades.length)
      return `<div class="empty"><h2>還沒有買賣</h2><p>${S.status == 'new' ? `第一次會在 ${day(S.next_buy)}。` : ''}每一筆都會寫在這裡，也會告訴你為什麼買。</p></div>`
    S.trades.forEach((t, i) => {
      const m = t.day.slice(0, 7)
      if (months.at(-1)?.m != m) months.push({ m, rows: [] })
      months.at(-1).rows.push([t, i])
    })
    return `<p class="lead">模擬成交，共 ${S.trades.length} 筆。點一筆看原因。</p>${months
      .map(
        (x) =>
          `<h2 class="month">${month(x.m)}</h2><section class="list">${x.rows
            .map(
              ([t, i]) =>
                `<button class="row" data-trade="${i}"><span>${t.side == 'buy' ? '買進' : '賣出'}${esc(t.name)}<small>${+t.day.slice(8)} 日，${t.shares} 股</small></span><b>${num(t.amount)} 元</b></button>`
            )
            .join(
              ''
            )}<button class="row" data-report="${x.m}"><span>看 ${+x.m.slice(5)} 月報告</span>${ICON.go}</button></section>`
      )
      .join('')}`
  },
  mount() {}
}

export const why = (t) =>
  `<p>${
    t.side == 'buy'
      ? `你的計畫目標是把 ${t.target}% 放在${esc(t.name)}。這個月它比目標少，所以用新投入的錢補上。`
      : `${esc(t.name)}漲得比較多，比例超出目標太多，所以賣掉一部分，調回原本比例。`
  }</p><div class="pair">${row('成交', `${t.shares} 股，每股 ${t.price.toFixed(2)} 元`)}${row('手續費' + (t.side == 'sell' ? '和稅' : ''), t.fee.toFixed(2) + ' 元')}${row('委託編號', esc(t.id))}</div><p class="note">模擬成交價是當天收盤價再差 0.1%，比較接近真實情況。</p>`

export async function report(m) {
  const r = await api('report/' + m)
  return `<div class="pair">${row('這個月放進', num(r.put) + ' 元')}${row('買進', r.bought.length + ' 次')}${row('手續費', r.fees.toFixed(1) + ' 元')}${row('配息', r.dividends.toFixed(1) + ' 元')}${row('投資本身的變化', `${r.change < 0 ? '少' : '多'}了 ${num(Math.abs(r.change))} 元`, tone(r.change))}${row('總值', num(r.value) + ' 元')}${row('全部買 0050 會是', num(r.bench) + ' 元')}</div><p class="note">一個月的漲跌不代表計畫好壞，不需要因此改變。</p>`
}

/** 目標頁的提示文字：首頁也用。 */
export function goalLine() {
  app.startMoney = app.state.value || 0
  $('goalText').textContent = `目前 ${big(app.startMoney)} 元，目標 ${big(app.target)} 元`
}
