// 「學習」分頁：兩本 ETF 書讀完後，變成阿穩裡的做法實測、ETF 健檢、試算工具與每一課。
// 書的內容（重點、頁碼、回測）都在加密的資料裡（/api/books/…），這個檔案只有畫面與公式，公開網站看不到書。
import { app, once, esc, num, wan, pct, tone, month, $ } from './core.js'
import { lineChart } from './charts.js'
import * as C from './calc.js'

const GO = '<svg class="go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>'
const STATUS = {
  adopted: ['採用', 'st-ok'],
  tested: ['實測過', 'st-info'],
  rejected: ['不採用', 'st-bad'],
  info: ['觀念', 'st-plain']
}
const VERDICT = {
  base: '基準',
  better: '贏 0050',
  riskier: '賺多但跌更深',
  same: '差不多',
  calmer: '少賺但較穩',
  worse: '輸 0050'
}
const LEVEL = { ok: '正常', warn: '注意', bad: '警告', info: '提醒' }
const skeleton = (n = 3) =>
  `<div aria-label="載入中" role="status">${'<div class="sk"></div>'.repeat(n)}</div>`
const put = (id, html) => {
  const n = $(id)
  if (n) n.innerHTML = html
  return n
}
const points = (x) => (x > 0 ? '多 ' : x < 0 ? '少 ' : '') + Math.abs(x * 100).toFixed(1) + ' 個百分點'

async function fill(id, paths, work) {
  try {
    const all = await Promise.all(paths.map((p) => once(p)))
    if ($(id)) work(...all)
  } catch (e) {
    put(id, `<p class="note">${e.offline ? '連不上阿穩，這一塊先不顯示。' : esc(e.message)}</p>`)
  }
}

// ------------------------------------------------------------------ 分頁

export const learn = {
  title: () => '書上教的',
  html: () => `<div class="hero"><p class="label">兩本 ETF 書，阿穩讀完了</p><h1 class="learn-title">書上教的，哪些真的有用？</h1><p class="sub">每一種做法都用過去的真實行情，照你每月 1,500 元重跑，和「只買 0050」比。輸了就照實寫輸了。</p></div>
<div id="lSum">${skeleton(1)}</div>
<section class="card"><header><h2>做法實測</h2><span class="aside">每月 1,500 元</span></header><div id="lCases">${skeleton(3)}</div></section>
<section class="card"><header><h2>ETF 健檢</h2><button class="link" data-page="etfs">全部 17 檔</button></header><div id="lCheck">${skeleton(2)}</div></section>
<section class="list" aria-label="試算工具"><p class="list-head">試算工具</p>${Object.entries(TOOLS)
    .map(
      ([k, t]) =>
        `<button class="row" data-tool="${k}"><span>${t.name}<small>${t.hint}</small></span>${GO}</button>`
    )
    .join('')}</section>
<section class="card"><header><h2>每一課</h2></header><div id="lLessons">${skeleton(3)}</div></section>
<button class="card goal-card" data-page="redo"><span><small>書上的美股回測</small><b>延長到 2026 年還成立嗎？</b></span>${GO}</button>
<p class="note">全部是模擬與過去的資料，不保證未來會一樣，也不會自動改你的方案。書的照片與原文只留在電腦裡，這裡是阿穩用白話重寫的重點。</p>`,
  mount() {
    fill('lSum', ['books/lessons', 'books/lab'], (L, B) => {
      const n = (s) => L.lessons.filter((x) => x.status == s).length
      put(
        'lSum',
        `<section class="tiles three"><div><small>採用</small><b>${n('adopted')} 課</b><span>變成規則</span></div><div><small>實測</small><b>${B.cases.length - 1} 種</b><span>和 0050 比過</span></div><div><small>不採用</small><b>${n('rejected')} 課</b><span>回測輸了</span></div></section>`
      )
    })
    fill('lCases', ['books/lab'], (B) => put('lCases', caseList(B.cases)))
    fill('lCheck', ['books/check'], (K) => put('lCheck', etfRows(K.etfs.filter((e) => e.mine))))
    fill('lLessons', ['books/lessons'], (L) =>
      put(
        'lLessons',
        L.books
          .map(
            (b) =>
              `<p class="list-head">《${esc(b.short)}》${esc(b.author)}</p><ul class="lessons">${L.lessons
                .filter((x) => x.book == b.id)
                .map(
                  (x) =>
                    `<li><button data-lesson="${x.id}"><span>${esc(x.title)}<small>${esc(x.pages)}</small></span><i class="st ${STATUS[x.status][1]}">${STATUS[x.status][0]}</i></button></li>`
                )
                .join('')}</ul>`
          )
          .join('')
      )
    )
  }
}

function caseList(cases) {
  const base = cases.find((c) => c.key == 'dca0050'),
    order = ['half', 'better', 'same', 'calmer', 'riskier', 'worse'],
    rank = (c) => order.indexOf(c.key == 'half' ? 'half' : c.tone),
    rest = cases
      .filter((c) => c != base)
      .sort((a, b) => rank(a) - rank(b) || b.irr - b.base_irr - (a.irr - a.base_irr))
  return `<p class="note first">同一段期間、同樣每月 1,500 元只買 0050 當基準。「年化」是你實際拿到的平均每年報酬（考慮每個月投入的時間）。</p><ol class="cases">${rest
    .map(
      (c) =>
        `<li><button data-bcase="${c.key}"><span><b>${esc(c.name)}</b><small>${c.start.slice(0, 4)} 年起・最深跌 ${pct(c.mdd, 0)}（0050 ${pct(c.base_mdd, 0)}）</small></span><span class="v"><b class="${tone(c.irr - c.base_irr)}">${(c.irr - c.base_irr >= 0 ? '+' : '−') + Math.abs((c.irr - c.base_irr) * 100).toFixed(1)}</b><i class="vd v-${c.tone}">${VERDICT[c.tone]}</i></span></button></li>`
    )
    .join(
      ''
    )}</ol><p class="note">排序：你現在的方案在最前面，接著是贏 0050 或差不多的，最後是賺多但跌更深、和輸給 0050 的。右邊的數字＝每年比 0050 多賺（紅）或少賺（綠）幾個百分點。基準 ${esc(base.name)}：${base.start.slice(0, 4)} 年起放進 ${wan(base.put)}元，到 ${month(base.end)}變成 ${wan(base.final)}元。</p>`
}

function worst(e) {
  const order = ['bad', 'warn', 'info', 'ok']
  return order.find((l) => e.lights.some((x) => x.level == l)) || 'ok'
}

function etfRows(list) {
  return `<ul class="etfs">${list
    .map(
      (e) =>
        `<li><button data-etf="${e.symbol}"><i class="lv lv-${worst(e)}" aria-label="${LEVEL[worst(e)]}"></i><span><b>${esc(e.name)}<em>${e.symbol}</em></b><small>${esc(e.kind)}・${e.premium == null ? '折溢價 —' : `折溢價 ${e.premium > 0 ? '+' : ''}${e.premium.toFixed(2)}%`}・殖利率 ${e.yield == null ? '—' : (e.yield * 100).toFixed(1) + '%'}</small></span><b class="${tone(e.ret1y)}">${e.ret1y == null ? '—' : pct(e.ret1y)}</b>${GO}</button></li>`
    )
    .join(
      ''
    )}</ul><p class="note">右邊是近一年含息報酬。燈號照書上的規則：折溢價、規模、槓桿反向、集中度。</p>`
}

// ------------------------------------------------------------------ 子頁：一種做法

export const bookcase = {
  title: () => '做法實測',
  html: () => `<div id="bc">${skeleton(3)}</div>`,
  mount: (key) =>
    fill('bc', ['books/lab', 'books/lessons'], (B, L) => {
      const c = B.cases.find((x) => x.key == key)
      if (!c) return put('bc', '<p class="note">找不到這個做法。</p>')
      const why = L.lessons.filter((x) => x.case == key || (x.more || []).includes(key)),
        book = L.books.find((b) => b.id == c.book),
        d = c.irr - c.base_irr
      put(
        'bc',
        `<h1>${esc(c.name)}</h1><p class="lead">${esc(c.say)}。</p>
<div class="plot tall" id="bcPlot"></div><p class="key"><i class="k-mine"></i>這個做法<i class="k-all0050"></i>只買 0050<i class="k-put"></i>放進去的錢</p>
<section class="tiles"><div><small>平均每年（年化）</small><b class="${tone(c.irr)}">${pct(c.irr)}</b><span>0050 ${pct(c.base_irr)}，${points(d)}</span></div><div><small>最深跌幅</small><b>${pct(c.mdd)}</b><span>0050 ${pct(c.base_mdd)}，要漲 ${Math.round(C.recover(-c.mdd) * 100)}% 才回本</span></div><div><small>放進 ${wan(c.put)}元，最後</small><b>${wan(c.final)}元</b><span>0050 是 ${wan(c.base_final)}元</span></div><div><small>贏 0050 的機率</small><b>${c.win12 == null ? '—' : Math.round(c.win12 * 100) + '%'}</b><span>任選一年比；整年贏 ${c.years_won}／${c.years} 年</span></div></section>
<section class="card"><header><h2>怎麼算的</h2></header><div class="pair">${row('期間', `${month(c.start)} 到 ${month(c.end)}`)}${row('每月放進', num(B.monthly) + ' 元')}${row('買賣次數', num(c.trades) + ' 次')}${row('手續費與證交稅', num(c.costs) + ' 元')}${row('依據', `《${esc(book.short)}》${esc(c.rule)}`)}</div><p class="note">每月 5 日（遇假日順延）買進，零股整股、手續費 0.1425%（最低 1 元），賣出加 0.1% 證交稅，配息照做法再投入或領走。價格到 ${month(B.end)}。過去的結果不代表未來。</p></section>
${why
  .map(
    (x) =>
      `<section class="card"><header><h2>書上怎麼說</h2><span class="aside">${esc(x.pages)}</span></header><p class="body">${esc(x.plain)}</p><p class="note">${esc(x.app)}</p></section>`
  )
  .join('')}`
      )
      lineChart($('bcPlot'), {
        label: `${c.name}和只買 0050 的資產走勢`,
        zero: true,
        days: [month(c.months[0]), month(c.months.at(-1))],
        axis: (v) => (v ? wan(v) : '0'),
        lines: [
          { values: c.base_value, tone: 'all0050' },
          { values: c.paid, tone: 'put', dash: true },
          { values: c.value, tone: 'mine' }
        ]
      })
    })
}
const yi = (n) =>
  n >= 1e12 ? (n / 1e12).toFixed(2) + ' 兆元' : n >= 1e8 ? num(n / 1e8) + ' 億元' : wan(n) + '元'
const row = (a, b) => `<div class="row"><span>${a}</span><b>${b}</b></div>`

// ------------------------------------------------------------------ 子頁：ETF 健檢

export const etfs = {
  title: () => 'ETF 健檢',
  html: () => `<div id="ek">${skeleton(4)}</div>`,
  mount: () =>
    fill('ek', ['books/check'], (K) => {
      const groups = [
        ['你持有的', K.etfs.filter((e) => e.mine)],
        ['書上提到、可以用台幣買的', K.etfs.filter((e) => !e.mine)]
      ]
      put(
        'ek',
        `${groups.map(([t, l]) => `<section class="card"><header><h2>${t}</h2></header>${etfRows(l)}</section>`).join('')}
<section class="card"><header><h2>追蹤差距：實際落後指數多少</h2></header>${K.tracks.map((t) => `<div class="track-row"><b>${esc(t.name)}</b><p>${esc(t.say)}</p><small>${esc(t.rule)}</small></div>`).join('') || '<p class="note">這次沒有算出來。</p>'}</section>
<section class="card"><header><h2>資料來源</h2></header><div class="pair">${K.sources.map((s) => row(esc(s.name), s.ok ? '這次有更新' : s.day ? `沿用 ${s.day.slice(5).replace('-', '/')} 的資料` : '抓不到')).join('')}</div><p class="note">價格與配息：證交所、櫃買中心；淨值與折溢價：證交所基本市況報導（收盤後的預估值）；S&amp;P 500 含息指數與匯率：Yahoo 財經。更新時間 ${esc(K.made.replace('T', ' '))}。費用是書上（2021 年）寫的，最新請看公開說明書。</p></section>`
      )
    })
}

export const etf = {
  title: (s) => s,
  html: () => `<div id="e1">${skeleton(3)}</div>`,
  mount: (symbol) =>
    fill('e1', ['books/check'], (K) => {
      const e = K.etfs.find((x) => x.symbol == symbol)
      if (!e) return put('e1', '<p class="note">找不到這一檔。</p>')
      const f = (x, d = 2) => (x == null ? '—' : x.toFixed(d))
      put(
        'e1',
        `<h1>${esc(e.name)}</h1><p class="lead">${esc(e.kind)}型${e.index ? `・追蹤${esc(e.index)}` : ''}${e.listed ? `・${e.listed.slice(0, 4)} 年上市` : ''}</p>
<ul class="lights">${e.lights.map((l) => `<li><i class="lv lv-${l.level}" aria-label="${LEVEL[l.level]}"></i><span>${esc(l.text)}<small>依據：${esc(l.rule)}</small></span></li>`).join('') || '<li><span>沒有要特別注意的地方</span></li>'}</ul>
<section class="card"><div class="pair">${row('收盤價', e.close == null ? '—' : f(e.close) + ' 元')}${row('預估淨值', e.nav == null ? '—' : f(e.nav, 3) + ' 元')}${row('折溢價', e.premium == null ? '—' : (e.premium > 0 ? '+' : '') + f(e.premium) + '%')}${row('規模', e.size == null ? '—' : yi(e.size))}${row('近一年含息報酬', e.ret1y == null ? '—' : pct(e.ret1y))}${row('近一年最深跌幅', e.drop1y == null ? '—' : pct(e.drop1y))}${row('殖利率（配息 ÷ 一年平均股價）', e.yield == null ? '—' : (e.yield * 100).toFixed(2) + '%')}${row('近一年配息次數', e.pays == null ? '—' : e.pays + ' 次')}${e.tsmc == null ? '' : row('和台積電的連動', f(e.tsmc))}${row('書上寫的費用', e.fee ? `<small class="fee">${esc(e.fee)}</small>` : '書上沒寫')}</div><p class="note">資料日期 ${e.day ? e.day.replace(/-/g, '/') : '—'}。殖利率照書上的算法：近一年配的錢 ÷ 近一年平均股價。</p></section>`
      )
    })
}

// ------------------------------------------------------------------ 子頁：一課

export const lesson = {
  title: () => '書上教的',
  html: () => `<div id="ls">${skeleton(3)}</div>`,
  mount: (id) =>
    fill('ls', ['books/lessons'], (L) => {
      const x = L.lessons.find((l) => l.id == id)
      if (!x) return put('ls', '<p class="note">找不到這一課。</p>')
      const b = L.books.find((k) => k.id == x.book)
      put(
        'ls',
        `<p class="label">《${esc(b.short)}》${esc(x.part)}・${esc(x.pages)}</p><h1>${esc(x.title)}</h1><p class="lead"><i class="st ${STATUS[x.status][1]}">${STATUS[x.status][0]}</i></p>
<section class="card"><header><h2>白話重點</h2></header><p class="body">${esc(x.plain)}</p></section>
<section class="card"><header><h2>在阿穩裡</h2></header><p class="body">${esc(x.app)}</p></section>
${x.case ? `<button class="btn" data-bcase="${x.case}">看回測結果</button>` : ''}${x.tool == 'check' ? '<button class="btn ghost" data-page="etfs">打開 ETF 健檢</button>' : ''}${x.tool && TOOLS[x.tool] ? `<button class="btn ghost" data-tool="${x.tool}">打開「${TOOLS[x.tool].name}」</button>` : ''}
<p class="note">頁碼是照片的順序。書：${esc(b.title)}，${esc(b.author)}，${esc(b.published)}。</p>`
      )
    })
}

// ------------------------------------------------------------------ 子頁：書上的美股回測

export const redo = {
  title: () => '書上的美股回測',
  html: () => `<div id="rd">${skeleton(3)}</div>`,
  mount: () =>
    fill('rd', ['books/lab'], (B) =>
      put(
        'rd',
        `<h1>書上的數字，阿穩重算一次</h1><p class="lead">書上用美國的 VTI（股票）、TLT 與總體債券基金回測股債比例。阿穩用同一批 ETF 的公開資料重算，再延長到 2026 年。一次投入 10 萬美元、每年 1 月再平衡。</p>
${B.checks
  .map(
    (c) =>
      `<section class="card"><header><h2>${esc(c.name)}</h2><span class="aside">${esc(c.page)}</span></header><table><thead><tr><th></th><th>平均每年</th><th>最深跌幅</th></tr></thead><tbody><tr><th>書上</th><td>${pct(c.book_cagr, 2)}</td><td>${c.book_mdd == null ? '—' : pct(c.book_mdd)}</td></tr><tr><th>重算到 2021</th><td>${pct(c.redo.cagr, 2)}</td><td>${pct(c.redo.mdd)}</td></tr><tr><th>延長到 ${c.longer.to.slice(0, 4)}</th><td class="${tone(c.longer.cagr - c.redo.cagr)}">${pct(c.longer.cagr, 2)}</td><td>${pct(c.longer.mdd)}</td></tr></tbody></table></section>`
  )
  .join('')}
<p class="note">重算和書上差一點，是因為月資料與起訖日不完全相同。延長後最大的差別：2022 年利率大漲，股票和公債一起跌，債券放越多的組合，最深跌幅反而變大。所以「債券多＝一定穩」不是永遠成立。</p>`
      )
    )
}

// ------------------------------------------------------------------ 子頁：《持續買進》
const KEEP = {
  // booklab/keepbuy/tw/test.py：0050 含息還原價（Yahoo，2009-01 至 2026-12），規則寫死
  lump: { n: 204, worse: 78.4, avg: -6.04 },
  god: [
    [5, 157, 26.8],
    [10, 97, 21.6],
    [15, 37, 0]
  ],
  dd30: { days: 22, below5: 0, median: 34.2, event: '2022 年 10 月（跌 30.1%），1.4 年回到前高' }
}
export const keep = {
  title: () => '持續買進',
  html: () => `<div class="hero"><p class="label">《持續買進》阿穩讀完了</p><h1 class="learn-title">普通人累積財富：有錢就買，一直買</h1><p class="sub">書上用美國 100 年的資料。阿穩用台灣 0050 從 2009 年到今天的真實價格（含配息）重算一次。</p></div>
<section class="card"><header><h2>現在 0050 跌了多少</h2></header><div id="kDrop">${skeleton(1)}</div></section>
<section class="card"><header><h2>一次買 vs 分 12 個月買</h2><span class="aside">台灣實測</span></header><p class="lead tight">同一筆錢，<b>一次買進比較好的時候占 ${KEEP.lump.worse}%</b>。</p><div class="pair">${row('分批買比一次買差', `${KEEP.lump.worse}% 的時候`)}${row('平均差', `${Math.abs(KEEP.lump.avg).toFixed(1)}%`)}${row('比較了幾次', `${KEEP.lump.n} 個起點`)}</div><p class="note">意思：年終、紅包、獎金這種一筆錢，<b>下一個交易日就全部買</b>，不要拆開慢慢買。書上美國資料是約 7 成時間分批比較差，台灣也一樣。</p></section>
<section class="card"><header><h2>等跌下來再買，比較好嗎？</h2><span class="aside">台灣實測</span></header><p class="lead tight">假設有人是「神」，每次都買在最低點，其他時間把錢存著等。和每個月照買比：</p><div class="pair">${KEEP.god.map(([y, n, w]) => row(`投資 ${y} 年`, `神只贏 ${w}%（${n} 段期間）`)).join('')}</div><p class="note">連每次都買在最低點的神都大多輸給「每月照買」，因為等待的時候錢沒有在長大。所以阿穩每月 5 日後有錢就買，不等回檔。</p></section>
<section class="card"><header><h2>大跌 30% 以上時買進</h2><span class="aside">台灣實測</span></header><div class="pair">${row('0050 跌超過 30% 的交易日', `${KEEP.dd30.days} 天`)}${row('那幾天買進，到回到前高的年報酬', `中位數 ${KEEP.dd30.median}%`)}${row('年報酬低於 5% 的比例', `${KEEP.dd30.below5}%`)}</div><p class="note">台灣只發生過一次：${KEEP.dd30.event}。次數很少，只能當參考。書上的做法是：大跌時如果<b>剛好有多的閒錢</b>就加碼，但不要平常先把錢扣下來等大跌。</p></section>
<section class="list" aria-label="試算"><p class="list-head">用書上的方法試算</p><button class="row" data-tool="fire"><span>財富自由要多久<small>25 倍年支出、照你每月放進去的錢</small></span>${GO}</button><button class="row" data-tool="raise50"><span>加薪了，要多存多少<small>加薪的一半拿去投資</small></span>${GO}</button></section>
<section class="card"><header><h2>阿穩照書上做的事</h2></header><div class="pair">${row('有錢就買、每月照買', '已經在做')}${row('不等回檔、不猜高低點', '已經在做')}${row('買大盤（0050、美國 500）', '已經在做')}${row('比例跑掉時調回', '偏離 5 個百分點才調')}${row('大跌 30% 提醒', '這一頁上方，每天收盤更新')}</div><p class="note">「對戰」裡有幾個帳戶會先留現金等回檔、或用 KD 進出，書上不建議這樣做；留著是讓真實資料繼續比給你看。</p></section>
<p class="note">全部是過去的資料，不保證未來一樣。書的照片與原文只留在電腦裡，這裡是阿穩用白話重寫的重點和自己算的數字。</p>`,
  mount() {
    fill('kDrop', ['stock/0050'], (d) => {
      const b = d.bars || []
      if (!b.length) return put('kDrop', '<p class="note">還沒有 0050 的價格。</p>')
      let hi = b[0],
        low = b[0]
      for (const x of b) if (x.adj >= hi.adj) hi = x
      const last = b.at(-1),
        dd = last.adj / hi.adj - 1
      for (const x of b) if (x.day >= hi.day && x.adj <= low.adj) low = x
      const say =
        dd <= -0.3
          ? '<b class="down">已經跌超過 30%。</b>如果你剛好有多的閒錢（不是生活費），書上和台灣實測都支持這時候加碼。'
          : dd <= -0.15
            ? '跌了一段，但還不到 30%。照常每月買就好，不用特別做什麼。'
            : '離最高點不遠。照常每月買就好，不用等跌。'
      put(
        'kDrop',
        `<p class="huge ${tone(dd)}">${pct(dd)}</p><div class="pair">${row('最近收盤', `${last.close.toFixed(2)} 元（${last.day}）`)}${row('近兩年最高點', `${hi.day}`)}</div><p class="note">${say}（含配息計算；只有近兩年的資料，所以是「離近兩年最高點」。）</p>`
      )
    })
  }
}

// ------------------------------------------------------------------ 子頁：試算工具

const F = {
  // [標籤, 單位, 預設, 換算]：輸入框顯示的數字 × 換算 = 計算用的數字
  money: (label, d) => [label, '萬元', d, 1e4],
  yuan: (label, d) => [label, '元', d, 1],
  rate: (label, d) => [label, '%', d, 0.01],
  age: (label, d) => [label, '歲', d, 1],
  years: (label, d) => [label, '年', d, 1],
  count: (label, d) => [label, '股', d, 1]
}
const mine = () => (app.state && (app.state.pending || app.state).amount) || 1500

const TOOLS = {
  fire: {
    name: '財富自由要多久',
    hint: '25 倍年支出、照你每月放進去的錢算',
    fields: () => ({
      spend: F.yuan('不工作後每個月要花', 20000),
      other: F.yuan('不工作後每月固定收入（年金等）', 0),
      monthly: F.yuan('每月放進去', mine()),
      have: F.money('現在已經有', 0),
      rate: F.rate('假設平均每年報酬', 6)
    }),
    out(v) {
      const target = 25 * 12 * Math.max(0, v.spend - v.other)
      const yearsTo = (monthly, rate) => {
        let x = v.have
        for (let m = 1; m <= 12 * 80; m++) {
          x = x * (1 + rate) ** (1 / 12) + monthly
          if (x >= target) return m / 12
        }
        return null
      }
      const fmt = (y) => (y == null ? '80 年內到不了' : `約 ${y.toFixed(1)} 年`)
      const n = yearsTo(v.monthly, v.rate)
      return `${big('財富自由要準備', target)}<div class="pair">${row(`照現在每月 ${num(v.monthly)} 元`, fmt(n))}${row('每月多放 1,000 元', fmt(yearsTo(v.monthly + 1000, v.rate)))}${row('每月放兩倍', fmt(yearsTo(v.monthly * 2, v.rate)))}${row('報酬只有 4%', fmt(yearsTo(v.monthly, 0.04)))}${row('報酬有 8%', fmt(yearsTo(v.monthly, 0.08)))}</div><p class="note">目標＝每年要花的錢（扣掉固定收入）× 25，也就是每年只領出 4%。報酬率是你輸入的假設，不是保證；表格讓你看「多存一點」和「報酬好一點」各差多少年。</p>`
    }
  },
  raise50: {
    name: '加薪了，要多存多少',
    hint: '加薪的錢一半拿去投資',
    fields: () => ({
      income: F.yuan('現在每月收入', 8000),
      newIncome: F.yuan('加薪後每月收入', 10000),
      monthly: F.yuan('現在每月放進去', mine()),
      rate: F.rate('假設平均每年報酬', 6)
    }),
    out(v) {
      const more = Math.max(0, v.newIncome - v.income) * 0.5,
        next = v.monthly + more
      const fv = (m) => C.grow({ yearly: m * 12, rate: v.rate, years: 10 }).at(-1)
      return `${big('建議每月改放', null, num(Math.round(next / 100) * 100) + ' 元')}<div class="pair">${row('加薪多出來', num(v.newIncome - v.income) + ' 元／月')}${row('一半拿去投資', num(Math.round(more)) + ' 元／月')}${row('另一半', '可以花，生活變好也重要')}${row('10 年後（照原本）', wan(fv(v.monthly)) + '元')}${row('10 年後（加碼後）', wan(fv(next)) + '元')}</div><p class="note">書上的建議：加薪的錢存一半、花一半，存錢的速度會越來越快，又不會覺得生活被壓縮。改金額要在電腦上改設定（手機只能看）。</p>`
    }
  },
  retire: {
    name: '退休要準備多少',
    hint: '收入的七成、算進通膨、每年領 4%',
    fields: () => ({
      income: F.money('現在一年的收入', 50),
      ratio: F.rate('退休後要原本收入的幾成', 70),
      inflation: F.rate('每年通膨', 2),
      age: F.age('現在幾歲', 30),
      retireAge: F.age('幾歲退休', 65),
      rate: F.rate('退休後每年提領', 4)
    }),
    out(v) {
      const r = C.retireNeed(v),
        yearly = mine() * 12,
        rate = C.needRate({ yearly, years: r.years, target: r.target })
      return `${big('要準備', r.target)}<div class="pair">${row(`退休那年一年要花`, `${wan(r.first)}元（每月約 ${wan(r.first / 12)}元）`)}${row(`照你每月 ${num(mine())} 元`, rate == null ? '光靠報酬做不到' : `每年要賺 ${pct(rate)}`)}${row('改成每月存兩倍', fmtRate(C.needRate({ yearly: yearly * 2, years: r.years, target: r.target })))}${row('每月存五倍', fmtRate(C.needRate({ yearly: yearly * 5, years: r.years, target: r.target })))}</div><p class="note">書上的順序：本金 &gt; 時間 &gt; 報酬率。ETF 長期大約每年 6–10%，算出來要超過 10% 的話，與其冒險追高報酬，不如多存、早點開始。</p>`
    }
  },
  save: {
    name: '每年要存多少',
    hint: '幾歲開始、幾歲要存到多少',
    fields: () => ({
      target: F.money('目標', 2000),
      rate: F.rate('平均每年報酬', 7),
      startAge: F.age('幾歲開始', 30),
      endAge: F.age('幾歲要存到', 65)
    }),
    out(v) {
      const n = v.endAge - v.startAge
      if (n <= 0) return '<p class="note">開始的年紀要比目標年紀小。</p>'
      const r = C.yearlySave({ target: v.target, rate: v.rate, years: n })
      const later = [0, 5, 10, 15, 20].filter((k) => n - k > 0)
      return `${big('每個月要存', r.monthly)}<div class="pair">${row('每年年初放進', wan(r.yearly) + '元')}${row('或現在一次放進', wan(r.once) + '元')}</div><table class="mt"><thead><tr><th>晚幾年開始</th><th>每月要存</th></tr></thead><tbody>${later.map((k) => `<tr><th>${k ? k + ' 年後（' + (v.startAge + k) + ' 歲）' : '現在'}</th><td>${wan(C.yearlySave({ target: v.target, rate: v.rate, years: n - k }).monthly)}元</td></tr>`).join('')}</tbody></table><p class="note">每年年初投入、年底結算。越晚開始，每年要存的越多。</p>`
    }
  },
  need: {
    name: '要多少報酬率才存得到',
    hint: '多存錢和多賺報酬，哪個比較實際',
    fields: () => ({
      yearly: F.yuan('每年放進', mine() * 12),
      years: F.years('放幾年', 30),
      target: F.money('目標', 500),
      start: F.money('現在已經有', 0)
    }),
    out(v) {
      const r = C.needRate(v),
        path = C.grow({ ...v, rate: 0.07 })
      return `${big('平均每年要賺', null, fmtRate(r))}<div class="pair">${row('每年多存 50%', fmtRate(C.needRate({ ...v, yearly: v.yearly * 1.5 })))}${row('每年存兩倍', fmtRate(C.needRate({ ...v, yearly: v.yearly * 2 })))}${row('多放 10 年', fmtRate(C.needRate({ ...v, years: v.years + 10 })))}${row('照每年 7% 最後會有', wan(path.at(-1)) + '元')}</div><p class="note">超過 10% 就要很幸運；超過 15% 指數 ETF 幾乎做不到，這時候多存或拉長時間比較可靠。</p>`
    }
  },
  draw: {
    name: '退休後可以領多久',
    hint: '每年領一筆、隨通膨調高，錢夠不夠',
    fields: () => ({
      start: F.money('退休時有', 3000),
      spend: F.money('第一年要領', 120),
      rate: F.rate('退休後每年報酬', 4),
      inflation: F.rate('每年通膨', 2),
      age: F.age('退休年紀', 65),
      crash: F.rate('退休第一年的報酬（試試 -30）', 4)
    }),
    out(v) {
      const r = C.drawdown({ ...v, until: 100 }),
        show = r.rows.filter((x) => (x.age - v.age) % 5 == 0 || x.age == r.broke)
      return `${big(r.broke ? `${r.broke} 歲錢就用完` : '100 歲還剩', r.broke ? null : r.left, r.broke ? ' ' : null)}<div class="plot" id="drawPlot"></div><table class="mt"><thead><tr><th>年紀</th><th>年初本金</th><th>這年領</th></tr></thead><tbody>${show.map((x) => `<tr><th>${x.age} 歲</th><td>${wan(Math.max(0, x.begin))}</td><td>${wan(x.out)}</td></tr>`).join('')}</tbody></table><p class="note">領 4% 只是概念，不是保證；剛退休就遇到大跌，本金會掉得特別快。書上建議退休前先留 1–2 年生活費，股市差時不用賣股。</p>`
    },
    after(v) {
      const r = C.drawdown({ ...v, until: 100 })
      lineChart($('drawPlot'), {
        label: '每年年初的本金',
        zero: true,
        days: [v.age + ' 歲', r.rows.at(-1).age + ' 歲'],
        axis: (x) => (x ? wan(x) : '0'),
        lines: [{ values: r.rows.map((x) => Math.max(0, x.begin)), tone: 'mine' }]
      })
    }
  },
  budget: {
    name: '每月預算',
    hint: '先存再花：每月、每年能存多少',
    fields: () => ({
      salary: F.yuan('每月薪水', 40000),
      bonus: F.yuan('年終', 80000),
      rent: F.yuan('每月房租', 10000),
      living: F.yuan('每月吃飯、交通', 12000),
      fun: F.yuan('每月娛樂、其他', 4000),
      family: F.yuan('每月給家裡', 0),
      special: F.yuan('每月存特別費（旅遊、換手機）', 2000),
      insurance: F.yuan('一年一次：保險', 20000),
      gifts: F.yuan('一年一次：紅包', 12000),
      tax: F.yuan('一年一次：所得稅與其他', 0),
      bonusSave: F.yuan('年終要存', 30000),
      raiseTo: F.yuan('加薪後每月', 45000)
    }),
    out(v) {
      const r = C.budget({
          salary: v.salary,
          bonus: v.bonus,
          special: v.special,
          bonusSave: v.bonusSave,
          monthly: { rent: v.rent, living: v.living, fun: v.fun, family: v.family },
          yearly: { insurance: v.insurance, gifts: v.gifts, tax: v.tax }
        }),
        spend = v.rent + v.living + v.fun + v.family + v.special,
        up = C.raise({ income: v.salary, spend, newIncome: v.raiseTo, spendShare: 0 })
      return `${big('每個月可以存', r.perMonth)}<div class="pair">${row('一年可以存', wan(r.perYear) + '元')}${row('年終付完一年一次的開銷，還剩', wan(r.bonusLeft) + '元')}${row('一年的特別費', wan(r.specialTotal) + '元')}${row('準備金要有（半年生活費＋一年一次的開銷）', wan(r.reserve) + '元')}${row('加薪後生活費不變，每月可以存', wan(up.save) + '元')}</div><p class="note">${r.perMonth < 0 ? '每月的支出已經超過薪水，先調預算再投資。' : '發薪當天先把要存的轉走，預算內安心花。'}認真記帳後，實際花費常是估計的 1.5–2 倍；準備金存夠之前，先不要投資。</p>`
    }
  },
  tax: {
    name: '股利拿到手多少',
    hint: '二代健保、匯費、合併或分開計稅',
    fields: () => ({
      shares: F.count('持有股數', 1000),
      perShare: F.yuan('每次每股配息', 1),
      times: F.years('一年配幾次', 4),
      bracket: F.rate('你的綜所稅率（5、12、20、30、40）', 5)
    }),
    out(v) {
      const one = C.dividendNet(v),
        year = one.gross * v.times,
        t = C.dividendTax({ yearly: year, bracket: v.bracket })
      return `${big('每次拿到', one.net)}<div class="pair">${row('每次配', num(one.gross) + ' 元')}${row('健保補充保費（單筆 2 萬以上扣 2.11%）', num(one.nhi) + ' 元')}${row('匯費（每次約 10 元）', `${num(one.wire)} 元，占 ${pct(one.wireShare, 1).replace('+', '')}`)}${row('一年股利', num(year) + ' 元')}${row('合併計稅要多繳', (t.together < 0 ? '反而退 ' : '') + num(Math.abs(t.together)) + ' 元')}${row('分開計稅（28%）要繳', num(t.apart) + ' 元')}</div><p class="note">報稅時兩種選低的：這裡是${t.best == 'together' ? '合併計稅' : '分開計稅'}比較省。合併計稅的抵減是股利的 8.5%、每戶最多 8 萬。只是粗估，實際以國稅局試算為準。</p>`
    }
  },
  fee: {
    name: '手續費占多少',
    hint: '台股零股和複委託每月小額買的成本',
    fields: () => ({
      amount: F.yuan('每次買多少（台幣）', Math.round(mine() / 2)),
      minFee: F.yuan('台股最低手續費', 1),
      subMin: F.yuan('複委託每筆最低（美元）', 4),
      subRate: F.rate('複委託費率', 0.1),
      fx: F.yuan('美元匯率', 32)
    }),
    out(v) {
      const tw = C.feeShare({ amount: v.amount, minFee: v.minFee }),
        sub = C.feeShare({ amount: v.amount, rate: v.subRate, minFee: v.subMin * v.fx })
      return `<div class="pair">${row('台股零股（0.1425%）', `${num(tw.fee)} 元，占 ${pct(tw.share, 2).replace('+', '')}`)}${row('複委託買美國 ETF', `${num(sub.fee)} 元，占 ${pct(sub.share, 2).replace('+', '')}`)}${row('一年 12 次差', num((sub.fee - tw.fee) * 12) + ' 元')}</div><p class="note">複委託每筆有最低手續費，小額買很吃虧，書上建議一次至少 2,000 美元。00646 在台灣就能用台幣零股買，免換匯、免開複委託，代價是內扣費用比美國的 VOO 高；ETF 健檢有算它實際落後指數多少。</p>`
    }
  }
}
const fmtRate = (r) => (r == null ? '要超過 100%，做不到' : r == 0 ? '不用賺也存得到' : pct(r))
function big(label, value, text) {
  return `<p class="label">${label}</p><p class="huge">${text != null ? esc(text) : `${wan(value)}<i>元</i>`}</p>`
}

export const tool = {
  title: (k) => TOOLS[k].name,
  html(k) {
    const t = TOOLS[k],
      saved = (app.calc ||= {})[k] || {}
    return `<form class="card fields" id="toolForm" data-tool-form="${k}">${Object.entries(t.fields())
      .map(
        ([name, [label, unit, d]]) =>
          `<label><span>${label}</span><span class="in"><input type="number" inputmode="decimal" step="any" name="${name}" value="${saved[name] ?? d}"><i>${unit}</i></span></label>`
      )
      .join(
        ''
      )}</form><section class="card" id="toolOut" aria-live="polite"></section><div id="toolWhy"></div>`
  },
  mount(k) {
    tool.update(k)
    fill('toolWhy', ['books/lessons'], (L) =>
      put(
        'toolWhy',
        L.lessons
          .filter((x) => x.tool == k)
          .map(
            (x) =>
              `<button class="card goal-card" data-lesson="${x.id}"><span><small>書上的依據・${esc(x.pages)}</small><b>${esc(x.title)}</b></span>${GO}</button>`
          )
          .join('')
      )
    )
  },
  update(k) {
    const t = TOOLS[k],
      spec = t.fields(),
      form = $('toolForm'),
      v = {},
      saved = (app.calc ||= {})[k] || (app.calc[k] = {})
    for (const [name, [, , d, scale]] of Object.entries(spec)) {
      const raw = form.elements[name].value,
        x = raw === '' || isNaN(+raw) ? d : +raw
      saved[name] = raw
      v[name] = x * scale
    }
    put('toolOut', t.out(v))
    if (t.after) t.after(v)
  }
}

document.addEventListener('submit', (e) => {
  if (e.target.closest('[data-tool-form]')) e.preventDefault()
})
document.addEventListener('input', (e) => {
  const form = e.target.closest && e.target.closest('[data-tool-form]')
  if (form) tool.update(form.dataset.toolForm)
})
