// 入口：分頁、子頁堆疊、點擊、盤中報價。畫面在 views.js，圖表在 charts.js。
import { app, api, forget, once, esc, num, toast, $, DEEPEST } from './core.js'
import * as Views from './views.js'
import * as Learn from './learn.js'
import * as Arena from './arena.js'
import { gate, lock, lockNow, changePin, forgetCache } from './lock.js'

const V = { ...Views, ...Learn, ...Arena }
const TABS = {
  home: ['總覽', 'M4 11.5L12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z'],
  market: ['市場', 'M7 4v3M7 14v4M5 7h4v7H5zM17 6v3M17 16v3M15 9h4v7h-4z'],
  picks: ['選股', 'M4 5h16l-6 7.5V19l-4-2v-4.5z'],
  trade: ['交易', 'M4 18l5-6 4 3 7-9M15 6h5v5'],
  arena: [
    '對戰',
    'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5v1.5A3 3 0 0 0 8 10.5M16 6h3v1.5a3 3 0 0 1-3 3M12 13v4M8.5 20h7M10 17h4'
  ],
  more: ['全部', 'M5 7h14M5 12h14M5 17h14']
}
const TERMS = {
  drop: [
    '最深跌幅',
    '從最高點跌到最低點的幅度。10 萬變 8 萬，就是跌 20%。這是 2018 年 2 月到 2026 年 12 月的紀錄，未來可能跌得更深。'
  ],
  range: [
    '為什麼給一個範圍',
    '沒有人知道未來。這裡用過去的漲跌重新排列 5,000 次，並把平均報酬刻意調低。十次大約有八次會落在這個範圍，仍可能更差。'
  ]
}
const stack = [] // 子頁：[名稱, 參數]

// ------------------------------------------------------------------ 資料

async function load(keep) {
  try {
    app.state = await api('state')
    app.off = false
    forget()
    try {
      sessionStorage.awen = JSON.stringify({ state: app.state }) // 關掉 App 就清掉，不留在硬碟
    } catch {}
    if (app.state.status == 'not_setup') app.onboard = Math.max(0, app.onboard)
    else {
      if (!app.redo) app.onboard = -1
      if (!app.touched) reset()
    }
  } catch (e) {
    if (e.locked) return
    if (!e.offline) toast(e.message)
    app.off = true
    if (!app.state) recall()
  }
  draw(keep)
}

function reset() {
  const now = app.state.pending || app.state
  app.plan = now.plan
  app.amount = now.amount
  if (!app.monthlySet) app.monthly = now.amount
  app.touched = false
}

function recall() {
  try {
    const old = JSON.parse(sessionStorage.awen || 'null')
    if (old && old.state && old.state.plan) {
      app.state = old.state
      reset()
    }
  } catch {}
}

async function act(work, message) {
  try {
    await work()
    app.touched = false
    app.redo = false
    app.onboard = -1
    closeSheet()
    await load(true)
    toast(message)
    return true
  } catch (e) {
    closeSheet()
    if (e.offline) {
      app.off = true
      draw(true)
    }
    toast(e.offline ? '沒有成功：連不上阿穩，請確認手機有網路。' : e.message)
    return false
  }
}

/** 開盤時間每 10 秒更新一次大盤與持股的即時價格。 */
async function tick() {
  const now = new Date(),
    t = now.getUTCHours() * 60 + now.getUTCMinutes() + 480,
    open = now.getUTCDay() % 6 && t >= 535 && t <= 815
  if (document.hidden || !app.state || app.onboard >= 0) return
  if (!open && Object.keys(app.quotes).length) return
  try {
    const mine = await once('auto/live').catch(() => null),
      wanted = new Set([
        ...app.state.holdings.filter((h) => h.shares > 0).map((h) => h.symbol),
        ...(mine ? mine.positions.map((p) => p.symbol) : [])
      ])
    if (stack.at(-1)?.[0] == 'stock') wanted.add(stack.at(-1)[1])
    const list = await api('quotes?symbols=' + [...wanted].join(','))
    for (const q of list) app.quotes[q.symbol] = q
    if (open && !stack.length && ['home', 'market'].includes(app.tab) && !$('shade').className) {
      V.retape() // 只換最上面的指數卡，不打斷正在滑動的畫面
    }
  } catch {}
}

// ------------------------------------------------------------------ 畫面

function draw(keep) {
  const view = $('view'),
    y = view.scrollTop,
    asking = app.onboard >= 0
  document.body.classList.toggle('asking', asking || !app.state)
  if (!app.state)
    view.innerHTML = app.off
      ? '<div class="empty"><h1>連不上阿穩</h1><p>請確認手機有網路，再試一次。</p><button class="btn" data-do="retry">再試一次</button></div>'
      : V.skeleton(4)
  else if (asking) view.innerHTML = questions()
  else {
    view.innerHTML = V[app.tab].html()
    V[app.tab].mount()
  }
  widths(view)
  view.scrollTop = keep ? y : 0
  $('title').textContent = asking || !app.state || app.tab == 'home' ? '阿穩' : TABS[app.tab][0]
  $('tabs').innerHTML = Object.entries(TABS)
    .map(
      ([k, [name, path]]) =>
        `<button data-tab="${k}" ${k == app.tab ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>${name}</button>`
    )
    .join('')
  if (stack.length) drawPage(keep)
}

const widths = (box) => box.querySelectorAll('[data-w]').forEach((i) => (i.style.width = i.dataset.w + '%'))

function drawPage(keep) {
  const body = $('pageBody'),
    y = body.scrollTop,
    [name, arg] = stack.at(-1)
  $('pageTitle').textContent = V[name].title(arg)
  body.innerHTML = V[name].html(arg)
  V[name].mount(arg)
  widths(body)
  body.scrollTop = keep ? y : 0
}

function open(name, arg) {
  if (name == 'plan' && !app.touched) reset()
  stack.push([name, arg])
  $('page').classList.add('on')
  $('page').inert = false
  $('main').inert = true
  drawPage()
  $('back').focus({ preventScroll: true })
}

function back() {
  stack.pop()
  app.touched = false
  if (stack.length) return drawPage()
  $('page').classList.remove('on')
  $('page').inert = true
  $('main').inert = false
}

let opener = null
function sheet(title, body, buttons) {
  opener = document.activeElement
  $('sheet').innerHTML =
    `<i class="grip"></i><h2>${title}</h2>${body}${buttons || '<button class="btn" data-do="close">知道了</button>'}`
  $('shade').className = 'on'
  $('sheet').querySelector('.btn').focus({ preventScroll: true })
}
function closeSheet() {
  $('shade').className = ''
  if (opener && opener.isConnected) opener.focus({ preventScroll: true })
  opener = null
}

// ------------------------------------------------------------------ 第一次使用

const ASK = [
  ['這筆錢多久後會用到？', ['3 年以內', '3 到 7 年', '7 年以上']],
  ['10 萬元跌到剩 8 萬，你會怎麼做？', ['很難受，想賣掉', '放著不動', '照樣每月投入']],
  ['手邊有 6 個月的生活費嗎？', ['還沒有', '有']]
]
function questions() {
  const i = app.onboard
  if (i < 3)
    return `<div class="ask"><p class="label">第 ${i + 1} 題，共 3 題</p><h1>${ASK[i][0]}</h1>${ASK[i][1]
      .map((x, n) => `<button class="option" data-answer="${n}">${x}</button>`)
      .join('')}${i || app.redo ? '<button class="btn ghost" data-do="previous">上一步</button>' : ''}</div>`
  const early = app.answers[0] == 0 || app.answers[2] == 0
  return early
    ? `<div class="ask"><h1>先別急著投資</h1><p class="lead">${app.answers[2] == 0 ? '先存 6 個月生活費。' : '三年內要用的錢，放銀行比較好。'}股市可能連跌好幾年，急用時被迫賣出是最常見的虧損原因。</p><button class="btn" data-do="begin">先用模擬版看看</button><button class="btn ghost" data-do="previous">改答案</button></div>`
    : `<div class="ask"><h1>適合你的是「${app.plan}」</h1><p class="lead">過去最深跌過 ${DEEPEST[app.plan]}%。如果這個數字讓你睡不著，選更保守的就好。</p><button class="btn" data-do="begin">開始模擬</button><button class="btn ghost" data-do="previous">改答案</button></div>`
}

// ------------------------------------------------------------------ 按鈕

const DO = {
  close: closeSheet,
  retry: () => gate().then(() => load()),
  async lockNow() {
    await lockNow()
    await load()
  },
  changePin,
  more() {
    app.more += 30
    draw(true)
  },
  previous() {
    if (app.onboard > 0) app.onboard--
    else {
      app.onboard = -1
      app.redo = false
    }
    draw()
  },
  redo() {
    app.redo = true
    app.onboard = 0
    app.answers = []
    draw()
  },
  async begin() {
    const first = app.state.status == 'not_setup'
    const done = await act(
      () => api(first ? 'setup' : 'plan', first ? 'POST' : 'PUT', { plan: app.plan, amount: app.amount }),
      first ? '設定好了' : '已儲存，下一個投資月生效'
    )
    if (done) go('home')
  },
  save: () =>
    act(() => api('plan', 'PUT', { plan: app.plan, amount: app.amount }), '已儲存，下一個投資月生效'),
  resume: () =>
    act(async () => {
      await api('auto/resume', 'POST')
      if (app.state.status == 'stopped_user') await api('resume', 'POST')
    }, '已重新開始'),
  stop: () =>
    sheet(
      '要停止全部自動交易嗎？',
      '<p>全自動帳戶和定期定額都不會再買賣，等待中的委託會取消。已經買的不會被賣掉。</p>',
      '<button class="btn ghost" data-do="close">先不要停</button><button class="btn stop" data-do="stopNow">停止</button>'
    ),
  stopNow: () =>
    act(async () => {
      await api('auto/stop', 'POST')
      if (!app.state.status.startsWith('stopped')) await api('stop', 'POST')
    }, '已停止'),
  async diff() {
    const x = await api('differences')
    sheet(
      x.length ? '帳目不一樣的地方' : '帳目對得上',
      x.length
        ? `<ul>${x.map((y) => `<li>${esc(y)}</li>`).join('')}</ul><p>自動投資會保持停止，直到兩邊一致。你不需要自己改帳。</p>`
        : '<p>券商和阿穩的現金、股數完全相同，帳本也沒有被改過。</p>'
    )
  },
  crash() {
    const v = app.state.value > 1000 ? app.state.value : 100000
    sheet(
      '遇到大跌會怎樣？',
      `<p>2008 年金融海嘯時，台灣 50 從高點跌了 <b>55.8%</b>，最久花了約 <b>40 個月</b>才回到前一次高點。</p><p>如果全部放在台灣 50，${num(v)} 元會變成約 <b>${num(v * 0.442)} 元</b>。分散投資一樣會跌，只是跌少一點。</p><p>阿穩不會恐慌賣出。全自動帳戶跌破半年線的股票會賣掉，台灣 50 會留著。你想停，隨時可以按停止。</p>`
    )
  }
}

function go(tab) {
  app.tab = tab
  while (stack.length) back()
  draw()
}

function look(v) {
  if (v) localStorage.look = v
  const now = localStorage.look || 'dark',
    dark = now == 'dark' || (now == 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name=theme-color]').content = dark ? '#000000' : '#f2f2f5'
  globalThis.webkit?.messageHandlers?.awen?.postMessage(dark ? 'dark' : 'light') // 告訴外殼狀態列用白字或黑字
}

const SET = {
  tab: go,
  page: (v) => open(v),
  stock: (v) => open('stock', v),
  us: (v) => open('usstock', v),
  sector: (v) => open('sector', v),
  bcase: (v) => open('bookcase', v),
  etf: (v) => open('etf', v),
  tool: (v) => open('tool', v),
  lesson: (v) => open('lesson', v),
  duel: (v) => open('duel', v),
  asort(v) {
    app.asort = v
    draw(true)
  },
  aall() {
    app.aall = true
    draw(true)
  },
  dmore() {
    app.dmore += 30
    drawPage(true)
  },
  do: (v) => DO[v](),
  term: (v) => sheet(TERMS[v][0], `<p>${TERMS[v][1]}</p>`),
  sort(v) {
    app.sort = v
    app.more = 30
    draw(true)
  },
  acct: (v) => set('acct', v),
  span: (v) => {
    app.span = +v
    drawPage(true)
  },
  pick: (v) => {
    app.picked = v
    drawPage(true)
  },
  target: (v) => {
    app.target = +v
    drawPage(true)
  },
  raise: (v) => {
    app.raise = +v
    drawPage(true)
  },
  look(v) {
    look(v)
    draw(true)
  },
  plan(v) {
    app.touched = true
    app.plan = v
    drawPage(true)
  },
  years(v) {
    app.years = +v
    drawPage(true)
  },
  answer(v) {
    app.answers[app.onboard++] = +v
    if (app.onboard == 3) app.plan = ['保守', '平衡', '積極'][Math.min(app.answers[0], app.answers[1])]
    draw()
  },
  trade(v) {
    const t = app.state.trades[+v]
    sheet(`為什麼${t.side == 'buy' ? '買' : '賣'}${esc(t.name)}？`, V.why(t))
  },
  report: async (v) => sheet(+v.slice(5) + ' 月報告', await V.report(v))
}
function set(key, value) {
  app[key] = value
  draw(true)
}

async function press(target) {
  const b = target.closest('button,[role=button]')
  if (!b || b.disabled) return
  for (const key in b.dataset)
    if (SET[key]) {
      try {
        await SET[key](b.dataset[key])
      } catch (e) {
        toast(e.offline ? '連不上阿穩' : e.message)
      }
      return
    }
}

document.addEventListener('click', (e) => {
  if (e.target.id == 'shade') closeSheet()
  else if (e.target.closest('#back')) {
    back()
    if (!stack.length) draw(true)
  } else press(e.target)
})
document.addEventListener('keydown', (e) => {
  if (e.key == 'Escape') $('shade').className ? closeSheet() : stack.length && back()
  if (e.key == 'Enter' && e.target.getAttribute('role') == 'button') press(e.target)
})
document.addEventListener('input', (e) => {
  const id = e.target.id
  if (id == 'amount') {
    app.touched = true
    app.amount = +e.target.value
    $('amountText').innerHTML = `${num(app.amount)}<i>元</i>`
    V.plan.update()
  } else if (id == 'monthly') {
    app.monthly = +e.target.value
    app.monthlySet = true
    $('gMonthly').innerHTML = `${num(app.monthly)}<i>元</i>`
    V.goal.update()
  } else if (id == 'find') {
    app.find = e.target.value
    if (app.board) V.search(app.board)
  }
})
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !stack.length && !$('shade').className) load(true)
})
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => look())

if (new URLSearchParams(location.search).has('shell')) document.documentElement.classList.add('shell')
if (TABS[location.hash.slice(1)]) app.tab = location.hash.slice(1)
document.addEventListener('awen-locked', async () => {
  forgetCache()
  closeSheet()
  await lock()
  load(true)
})
document.addEventListener('awen-pin-changed', () => toast('密碼已更改'))
try {
  localStorage.removeItem('awen') // 舊版把資料存在這裡，改放 sessionStorage
} catch {}

look()
draw()
gate()
  .then(() => load())
  .then(() => {
    if (app.state) once('lab').catch(() => {})
    tick()
    setInterval(tick, 10000)
  })
