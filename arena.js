// 「對戰」分頁：每一種做法各一個模擬帳戶，每個交易日收盤用真實價格自動下單，排行榜和每一筆委託。
// 帳戶資料在加密的 /api/arena 與 /api/arena/代號；這個檔案只有畫面。
import { app, once, esc, num, pct, tone, fullDay, month, $ } from './core.js'
import { lineChart, spark } from './charts.js'

const GO = '<svg class="go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>'
const SORTS = [
  ['ret', '賺最多'],
  ['worst', '跌最少'],
  ['vs', '贏 0050 最多']
]
const skeleton = (n = 3) =>
  `<div aria-label="載入中" role="status">${'<div class="sk"></div>'.repeat(n)}</div>`
const put = (id, html) => {
  const n = $(id)
  if (n) n.innerHTML = html
  return n
}
const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + num(Math.abs(n))
const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`
const ymd = (d) => `${d.slice(0, 4)}/${md(d)}`
const flags = (a) =>
  (a.tag == 'mine' ? '<i class="flag f-me">你的方案</i>' : '') +
  (a.tag == 'base' ? '<i class="flag f-base">比較基準</i>' : '') +
  (a.risk == 'high' ? '<i class="flag f-risk">高風險</i>' : '')

async function fill(id, paths, work) {
  try {
    const all = await Promise.all(paths.map((p) => once(p)))
    if ($(id)) work(...all)
  } catch (e) {
    put(id, `<p class="note">${e.offline ? '連不上阿穩，這一塊先不顯示。' : esc(e.message)}</p>`)
  }
}

function sorted(list) {
  const by = app.asort || 'ret',
    key = { ret: (a) => -a.ret, worst: (a) => -a.worst, vs: (a) => -a.vs0050 }[by]
  return [...list].sort((x, y) => key(x) - key(y))
}

function stage(B) {
  const live = B.day && B.day >= B.live_from,
    days = live ? B.live_days : 0
  return live
    ? `<p class="phase on"><i class="pulse"></i>${md(B.live_from)} 起每個交易日即時下單，已經 ${days} 天。更早的是用真實收盤價回放。</p>`
    : `<p class="phase"><i class="pulse wait"></i>現在看到的是從 ${fullDay(B.start)}起，用真實收盤價逐日回放。${md(B.live_from)}（一）收盤起，每個交易日即時下單。</p>`
}

// ------------------------------------------------------------------ 分頁

export const arena = {
  html: () => `<div class="hero"><p class="label">策略對戰・全部是模擬金</p><h1 class="learn-title">每種做法都真的下單，誰最會賺？</h1><p class="sub">每個帳戶都和你一樣每月放進 1,500 元，交易日收盤後用真實價格自動買賣，扣手續費和稅。</p></div>
<div id="aTop">${skeleton(1)}</div>
${segment()}
<section class="card"><header><h2>排行榜</h2><span class="aside" id="aDay"></span></header><div id="aBoard">${skeleton(4)}</div></section>
<section class="card"><header><h2 id="aTodayTitle">今天的委託</h2></header><div id="aToday">${skeleton(2)}</div></section>
<button class="card goal-card" data-page="keep"><span><small>《持續買進》</small><b>有錢就買、不等回檔：台灣實測</b></span>${GO}</button>
<button class="card goal-card" data-page="learn"><span><small>兩本 ETF 書</small><b>書上教的：ETF 健檢、試算、每一課</b></span>${GO}</button>
<p class="note">全部是模擬，不是真錢，也不會替你下真的單；過去賺錢不代表以後會賺。要改你自己的方案，一定先問過你。</p>`,
  mount() {
    fill('aBoard', ['arena'], (B) => {
      if (!B.accounts.length) {
        put('aTop', '')
        put('aBoard', '<p class="note">第一次執行後就會出現排行榜。</p>')
        put('aToday', '')
        return
      }
      const list = sorted(B.accounts),
        byRet = [...B.accounts].sort((x, y) => y.ret - x.ret),
        mine = B.accounts.find((a) => a.tag == 'mine'),
        base = B.accounts.find((a) => a.tag == 'base'),
        lead = byRet[0]
      const card = (a, label, cls) =>
        `<button class="${cls}" data-duel="${a.key}"><small>${label}</small><b>${esc(a.short)}</b><span class="${tone(a.ret)}">${pct(a.ret)}</span><small>第 ${byRet.indexOf(a) + 1} 名</small></button>`
      put(
        'aTop',
        `${stage(B)}<section class="podium">${card(lead, '目前第 1', 'lead')}${mine && mine != lead ? card(mine, '你的方案', 'me') : ''}${base && base != lead ? card(base, '比較基準', 'base') : ''}</section>`
      )
      put('aDay', B.day ? `${md(B.day)} 收盤` : '')
      put(
        'aBoard',
        `<ol class="board">${list
          .map(
            (a, i) =>
              `<li><button data-duel="${a.key}"><em>${i + 1}</em><span><b>${esc(a.name)}</b><small>${flags(a)}最深跌 ${pct(a.worst, 0)}${a.tag == 'base' ? '' : `・比 0050 ${signed(a.vs0050)} 元`}</small></span>${a.spark.length > 2 ? spark(a.spark, a.ret >= 0 ? 'up' : 'down') : ''}<span class="num"><b class="${tone(a.ret)}">${pct(a.ret)}</b><small>${num(a.value)} 元</small></span></button></li>`
          )
          .join(
            ''
          )}</ol><p class="note">報酬＝（現在價值 − 放進去的錢）÷ 放進去的錢。每個帳戶到 ${md(B.day)} 都放進 ${num(B.accounts[0].put)} 元。</p>`
      )
      const today = B.today || [],
        recent = B.recent || []
      put('aTodayTitle', today.length ? `今天的委託 ${today.length} 筆` : '今天的委託')
      const shown = today.length ? today : recent
      put(
        'aToday',
        (today.length
          ? ''
          : `<p class="note">${md(B.day)} 沒有任何帳戶下單（多數做法每月只買一次）。${recent.length ? `最近一次是 ${md(recent[0].day)}，${recent.length} 筆：` : ''}</p>`) +
          (shown.length ? orders(shown.slice(0, app.aall ? 999 : 6), true) : '') +
          (shown.length > 6 && !app.aall
            ? `<button class="btn ghost" data-aall="1">看全部 ${shown.length} 筆</button>`
            : '')
      )
    })
  }
}

function segment() {
  const on = app.asort || 'ret'
  return `<div class="seg" role="group" aria-label="排序">${SORTS.map(([v, t]) => `<button data-asort="${v}" aria-pressed="${v == on}">${t}</button>`).join('')}</div>`
}

function orders(list, withPlan) {
  return `<ul class="orders fills">${list
    .map(
      (o) =>
        `<li><button data-duel="${o.account}"><i class="side ${o.side}">${o.side == 'buy' ? '買' : '賣'}</i><span><b>${withPlan ? esc(o.plan) : `<i class="when">${md(o.day)}</i>${esc(o.name)}`}</b><small>${withPlan ? `${esc(o.name)}・` : ''}${num(o.qty)} 股 × ${o.price.toFixed(2)}・手續費 ${num(o.fee)}${o.tax ? `・稅 ${num(o.tax)}` : ''}</small><small class="why">${esc(o.reason)}${o.live ? '' : '<i class="flag f-replay">回放</i>'}</small></span><span class="num"><b>${num(o.amount)}</b><small>${o.side == 'sell' && o.gain != null ? `<em class="${tone(o.gain)}">${signed(o.gain)}</em>` : '元'}</small></span></button></li>`
    )
    .join('')}</ul>`
}

// ------------------------------------------------------------------ 子頁：一個帳戶

export const duel = {
  title: () => '策略對戰',
  html: () => `<div id="du">${skeleton(4)}</div>`,
  mount(key) {
    app.dmore = app.dkey == key ? app.dmore || 30 : 30
    app.dkey = key
    fill('du', ['arena/' + key, 'books/lab'], (A, L) => {
      const gain = A.value - A.put,
        hasCase = L && L.cases && L.cases.some((c) => c.key == key),
        hist = A.history,
        months = []
      for (const o of hist.slice(0, app.dmore)) {
        if (months.at(-1)?.m != o.day.slice(0, 7)) months.push({ m: o.day.slice(0, 7), list: [] })
        months.at(-1).list.push(o)
      }
      const extra = [
        A.pool ? ['加碼金', A.pool] : null,
        A.box ? ['定存', A.box] : null,
        A.taken ? ['領出的配息', A.taken] : null
      ].filter(Boolean)
      put(
        'du',
        `${A.risk == 'high' ? '<div class="alert"><b>高風險做法</b><p>槓桿和反向 ETF 每天重新計算倍數，長期抱著會有耗損，大跌時可能跌掉一半以上。這裡只做對照，不建議照做。</p></div>' : ''}
<div class="hero"><p class="label">${flags(A)}${esc(A.name)}</p><p class="huge">${num(A.value)}<i>元</i></p><p class="sub">放進 ${num(A.put)} 元，<b class="${tone(gain)}">${signed(gain)} 元（${pct(A.ret)}）</b>・${md(A.day)} 收盤</p></div>
<div id="duChart"></div>
<section class="tiles three"><div><small>比只買 0050</small><b class="${A.tag == 'base' ? '' : tone(A.vs0050)}">${A.tag == 'base' ? '基準' : signed(A.vs0050)}</b><span>${A.tag == 'base' ? '其他帳戶都和它比' : '元'}</span></div><div><small>最深跌幅</small><b>${pct(A.worst)}</b><span>回本要 ${pct(1 / (1 + A.worst) - 1, 0)}</span></div><div><small>${md(A.day)}</small><b class="${tone(A.today)}">${signed(A.today)}</b><span>元</span></div></section>
<section class="tiles three"><div><small>委託</small><b>${num(A.orders)} 筆</b></div><div><small>手續費＋稅</small><b>${num(A.fees + A.taxes)}</b><span>元</span></div><div><small>現金</small><b>${num(A.cash)}</b><span>元</span></div></section>
${extra.length ? `<section class="tiles">${extra.map(([t, v]) => `<div><small>${t}</small><b>${num(v)}</b><span>元</span></div>`).join('')}</section>` : ''}
<section class="card"><header><h2>怎麼做</h2>${hasCase ? `<button class="link" data-bcase="${key}">書上怎麼說・長期回測</button>` : ''}</header><p class="say">${esc(A.how)}</p></section>
<section class="card"><header><h2>持股</h2></header>${
          A.positions.length
            ? `<ul class="orders">${A.positions
                .map((p) => {
                  const g = (p.value || 0) - p.cost
                  return `<li><button data-stock="${p.symbol}"><span><b>${esc(p.name)} <small>${p.symbol}</small></b><small>${num(p.qty)} 股・收盤 ${p.price ? p.price.toFixed(2) : '—'}・成本 ${num(p.cost)}</small></span><span class="num"><b>${num(p.value || 0)}</b><small class="${tone(g)}">${signed(g)}</small></span></button></li>`
                })
                .join('')}</ul>`
            : '<p class="note">現在沒有持股，錢都是現金。</p>'
        }</section>
<section class="card"><header><h2>委託紀錄</h2><span class="aside">${num(hist.length)} 筆</span></header>${
          months.length
            ? months.map((x) => `<h3 class="month">${month(x.m + '-01')}</h3>${orders(x.list)}`).join('')
            : '<p class="note">還沒有下過單。</p>'
        }${hist.length > app.dmore ? `<button class="btn ghost" data-dmore="1">再看 30 筆</button>` : ''}</section>
${
  A.notes.length
    ? `<section class="card"><header><h2>配息與分割</h2></header><ul class="runs">${A.notes
        .slice(0, 16)
        .map(([d, t]) => `<li><time>${ymd(d)}</time><span>${esc(t)}</span></li>`)
        .join('')}</ul></section>`
    : ''
}
<p class="note">模擬成交：交易日收盤價，零股整股買賣；手續費 0.1425%（無條件捨去、最低 1 元），賣出證交稅 0.1%。配息在除息日入帳（實際約晚一個月）。標「回放」的是 ${md(A.start)} 到上線前用真實收盤價重跑的。</p>`
      )
      chart(A)
    })
  }
}

function chart(A) {
  const s = A.series,
    n = s.length
  if (n < 2) return
  put(
    'duChart',
    `<div class="plot bleed" id="duPlot"></div><p class="key"><i class="k-mine"></i>這個做法<i class="k-all0050"></i>只買 0050<i class="k-put"></i>放進去的錢</p><p class="note" id="duSay"></p>`
  )
  const say = (i) => {
    const p = s[i == null ? n - 1 : i]
    $('duSay').textContent =
      `${fullDay(p.day)}：這個做法 ${num(p.value)} 元，只買 0050 ${num(p.base)} 元，放進去 ${num(p.put)} 元`
  }
  lineChart($('duPlot'), {
    label: '帳戶價值走勢',
    bleed: true,
    axis: (v) => (v >= 1e4 ? (v / 1e4).toFixed(v >= 1e5 ? 0 : 1) + '萬' : num(v)),
    days: [ymd(s[0].day), ymd(s[n - 1].day)],
    lines: [
      { values: s.map((p) => p.put), tone: 'put', dash: true },
      { values: s.map((p) => p.base), tone: 'all0050', thin: true },
      { values: s.map((p) => p.value), tone: 'mine', area: true }
    ],
    onMove: say
  })
  say()
}
