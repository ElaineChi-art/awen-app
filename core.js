// 共用工具：格式、連線、狀態。所有模組共用同一份 app 狀態。
export const $ = (id) => document.getElementById(id)
export const ETF = {
  '0050': { name: '台灣 50', about: '台灣最大的 50 家公司' },
  '00646': { name: '美國 500', about: '美國約 500 家大公司' },
  '00719B': { name: '美國短期公債', about: '借錢給美國政府，1 到 3 年還' }
}
export const PLAN = {
  只買0050: [100, 0, 0],
  台美各半: [50, 50, 0],
  保守: [20, 20, 60],
  平衡: [35, 35, 30],
  積極: [45, 45, 10]
}
export const DEEPEST = { 只買0050: 34.0, 台美各半: 29.0, 保守: 11.2, 平衡: 20.1, 積極: 26.1 }

export const app = {
  tab: 'home',
  state: null,
  off: false,
  onboard: -1,
  answers: [],
  redo: false,
  plan: '平衡',
  amount: 5000,
  touched: false,
  years: 10,
  symbol: '0050',
  range: 120,
  kind: 'candle',
  lens: null, // 首頁圖：'mine' 我的帳戶、'past' 過去實測
  picked: 'balanced',
  sort: 'v',
  more: 30,
  acct: 'mine',
  span: 130,
  target: 1e7,
  monthly: 10000,
  raise: 0.05,
  startMoney: 0,
  find: '',
  quotes: {},
  board: null,
  cache: {}
}

export const esc = (x) => String(x).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
export const num = (n) => Math.round(n).toLocaleString('en-US')
export const wan = (n) => (n >= 1e4 ? (n / 1e4).toFixed(n >= 1e5 ? 0 : 1) + ' 萬' : num(n))
export const pct = (x, d = 1) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x * 100).toFixed(d) + '%'
export const tone = (x) => (x > 0 ? 'up' : x < 0 ? 'down' : '')
export const day = (d) => (d ? `${+d.slice(5, 7)} 月 ${+d.slice(8, 10)} 日` : '')
export const fullDay = (d) => (d ? `${d.slice(0, 4)} 年 ${day(d)}` : '')
export const month = (d) => `${d.slice(0, 4)} 年 ${+d.slice(5, 7)} 月`
export const clock = (iso) => (iso ? iso.slice(11, 16) : '')
export const weekday = (d) => '日一二三四五六'[new Date(d + 'T12:00:00').getDay()]

export async function api(path, method, body) {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), 9000)
  let reply
  try {
    reply = await fetch('/api/' + path, {
      method: method || 'GET',
      signal: stop.signal,
      headers: method ? { 'Content-Type': 'application/json', 'X-Awen': '1' } : {},
      body: body ? JSON.stringify(body) : undefined
    })
  } catch {
    throw Object.assign(new Error('連不上阿穩，請確認手機有網路'), { offline: true })
  } finally {
    clearTimeout(timer)
  }
  const data = await reply.json()
  if (reply.status == 401) {
    document.dispatchEvent(new Event('awen-locked')) // 閒置太久或服務重開：回到鎖定畫面
    throw Object.assign(new Error('請先解鎖'), { locked: true })
  }
  if (!reply.ok) throw new Error(typeof data.detail == 'string' ? data.detail : '沒有完成，請再試一次')
  return data
}

/** 抓一次就記住；重新整理資料時用 forget() 清掉。 */
export async function once(path) {
  if (!app.cache[path]) app.cache[path] = await api(path)
  return app.cache[path]
}
export const forget = () => {
  const keep = app.cache.lab
  app.cache = keep ? { lab: keep } : {}
}

export function toast(text) {
  const t = $('toast')
  t.textContent = text
  t.className = 'on'
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (t.className = ''), 4000)
}
