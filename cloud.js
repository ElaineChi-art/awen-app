// 雲端版（GitHub Pages）的入口。沒有後端：帳戶資料是加密的靜態檔，每個交易日由 GitHub Actions 更新。
// 這支程式先接手畫面對 /api/ 的請求，改從解密後的資料回答，再載入原本的 app.js，所以畫面和 Mac 版一樣。
// - 鑰匙：安裝連結 #k=…（網址 # 後面的字不會送到任何伺服器）。設定密碼後，鑰匙用密碼包起來存在這台手機。
// - 密碼：6 位數，PBKDF2 31 萬次；連錯 5 次開始要等；閒置 15 分鐘自動鎖。
// - 手機上不能改設定（沒有後端）；要改請 Claude 用 workflow_dispatch 從雲端改。
// 加密格式見 ops/seal.mjs；檔名規則和 service/cloud.py 的 name_of() 相同。

const WRAP = 'awen.wrap'
const PENDING = 'awen.pending'
const IDLE = 15 * 60 * 1000
const FREE_TRIES = 5
const FIRST_WAIT = 30
const MAX_WAIT = 3600
const ROUNDS = 310000
const LATE = 30 * 3600 * 1000
const FRESH = 5 * 60 * 1000
const NO_CHANGE = '手機版不能直接改設定。請告訴 Claude，會從雲端幫你改（不需要電腦開著）。'
const realFetch = globalThis.fetch.bind(globalThis)
const text = new TextEncoder()

let pending = null // 安裝連結帶來、還沒用密碼包起來的鑰匙
let dataKey = null
let lastUse = 0
let core = null
let coreAt = 0
let details = {}

const fromB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const toB64 = (u8) => btoa(String.fromCharCode(...u8))
export const fileOf = (path) =>
  path.replace(/[^A-Za-z0-9]/g, (c) => '_' + c.charCodeAt(0).toString(16).padStart(2, '0'))

function stored() {
  try {
    return JSON.parse(localStorage.getItem(WRAP) || 'null')
  } catch {
    return null
  }
}
const save = (s) => localStorage.setItem(WRAP, JSON.stringify(s))

/** 從安裝連結（或貼上的連結）拿出 32 位元組的鑰匙；格式不對回傳 null。 */
export function keyFrom(link) {
  const hash = String(link).split('#')[1] || ''
  const k = new URLSearchParams(hash).get('k')
  try {
    const raw = k && fromB64(k)
    return raw && raw.length == 32 ? raw : null
  } catch {
    return null
  }
}

// ------------------------------------------------------------------ 密碼

export function weak(pin) {
  if (!/^\d{6}$/.test(pin)) return '密碼要是 6 位數字'
  const d = [...pin].map(Number),
    steps = new Set(d.slice(1).map((x, i) => x - d[i]))
  if (new Set(d).size == 1 || (steps.size == 1 && (steps.has(1) || steps.has(-1))))
    return '這組太好猜了，換一組'
  return null
}

async function pinKey(pin, salt) {
  const base = await crypto.subtle.importKey('raw', text.encode(pin), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ROUNDS, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

async function wrap(pin, raw) {
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12))
  const box = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await pinKey(pin, salt), raw)
  )
  save({ salt: toB64(salt), iv: toB64(iv), box: toB64(box), fails: 0, until: 0 })
}

async function unwrap(pin) {
  const s = stored()
  try {
    return new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: fromB64(s.iv) },
        await pinKey(pin, fromB64(s.salt)),
        fromB64(s.box)
      )
    )
  } catch {
    return null
  }
}

const waitLeft = () => Math.max(0, Math.ceil(((stored()?.until || 0) - Date.now()) / 1000))

function failed() {
  const s = stored()
  s.fails = (s.fails || 0) + 1
  if (s.fails >= FREE_TRIES)
    s.until = Date.now() + 1000 * Math.min(MAX_WAIT, FIRST_WAIT * 2 ** (s.fails - FREE_TRIES))
  save(s)
}

async function unlock(raw) {
  dataKey = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt'])
  lastUse = Date.now()
  core = null
  details = {}
  await data('core') // 鑰匙不對會在這裡失敗
}

function lockUp() {
  dataKey = core = null
  details = {}
}

function unlocked() {
  if (dataKey && Date.now() - lastUse > IDLE) lockUp()
  return Boolean(dataKey)
}

// ------------------------------------------------------------------ 讀加密資料

async function gunzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).text()
}

/** 下載並解開一個檔。找不到回傳 null；網路不通會丟出 TypeError（畫面會顯示連不上）。 */
async function data(name) {
  const reply = await realFetch(`data/${name}.bin`, { cache: 'no-cache' })
  if (reply.status == 404) return null
  if (!reply.ok) throw new TypeError('download failed')
  const all = new Uint8Array(await reply.arrayBuffer())
  if (String.fromCharCode(...all.slice(0, 4)) != 'AWN1') throw new Error('資料格式不對')
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: all.slice(4, 16), additionalData: text.encode(name) },
    dataKey,
    all.slice(16)
  )
  const value = JSON.parse(await gunzip(plain))
  if (name == 'core') {
    core = value
    coreAt = Date.now()
  }
  return value
}

const DAY = 24 * 3600 * 1000
const TPE = 8 * 3600 * 1000
/** 兩個時間之間，扣掉台北時間週六、週日的毫秒數。雲端週末本來就不執行，週末不該跳出「超過一天沒有執行」。 */
function awake(from, to) {
  let t = from,
    ms = 0
  while (t < to) {
    const next = Math.min(to, (Math.floor((t + TPE) / DAY) + 1) * DAY - TPE),
      day = new Date(t + TPE).getUTCDay()
    if (day != 0 && day != 6) ms += next - t
    t = next
  }
  return ms
}

// ------------------------------------------------------------------ 假裝成原本的後端

const reply = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const no = (status, detail) => reply(status, { detail })

async function auth(path, body) {
  const s = stored()
  if (path == '') return reply(200, { pin_set: Boolean(s), ok: unlocked(), wait: s ? waitLeft() : 0 })
  if (path == 'logout') {
    lockUp()
    return reply(200, { ok: true })
  }
  if (path == 'setup') {
    if (s) return no(403, '已經設定過密碼')
    if (!pending) return no(403, '需要安裝連結才能設定密碼')
    const problem = weak(body.pin || '')
    if (problem) return no(409, problem)
    try {
      await unlock(pending)
    } catch (e) {
      lockUp()
      if (e instanceof TypeError) throw e
      return no(403, '安裝連結的鑰匙不對，請用最新的安裝連結')
    }
    await wrap(body.pin, pending)
    pending = null
    return reply(200, { ok: true })
  }
  if (path == 'login' || path == 'change') {
    if (!s) return no(403, '還沒設定密碼')
    if (path == 'change' && !unlocked()) return no(401, '請先解鎖')
    if (waitLeft()) return no(403, `錯太多次，請 ${waitLeft()} 秒後再試`)
    const raw = await unwrap(path == 'login' ? body.pin || '' : body.old || '')
    if (!raw) {
      failed()
      return no(403, '密碼不對')
    }
    if (path == 'change') {
      const problem = weak(body.new || '')
      if (problem) return no(409, problem)
      await wrap(body.new, raw)
      return reply(200, { ok: true })
    }
    try {
      await unlock(raw)
    } catch (e) {
      lockUp()
      if (e instanceof TypeError) throw e
      // 雲端換過鑰匙：舊的作廢，改用安裝連結重新設定
      localStorage.removeItem(WRAP)
      return no(403, '資料的鑰匙換過了，請用新的安裝連結打開一次')
    }
    save({ ...stored(), fails: 0, until: 0 })
    return reply(200, { ok: true })
  }
  return no(404, '沒有這個功能')
}

async function answer(path, method, body) {
  if (path == 'auth' || path.startsWith('auth/')) return auth(path.slice(5), body)
  if (method != 'GET') return no(409, NO_CHANGE)
  if (!unlocked()) return reply(401, { detail: '請先解鎖', locked: true })
  lastUse = Date.now()
  if (path.startsWith('quotes')) return reply(200, []) // 盤中即時報價要有後端，手機版只顯示收盤價
  if (!core || (path == 'state' && Date.now() - coreAt > FRESH)) {
    await data('core') // 畫面每次重新整理總覽時，超過 5 分鐘就重新下載，雲端更新後不用重新解鎖
    details = {}
  }
  if (path.startsWith('stock/') || path.startsWith('us/') || path.startsWith('arena/')) {
    if (!(path in details)) details[path] = await data('d/' + fileOf(path))
    return details[path] ? reply(200, details[path]) : no(404, '找不到這一檔')
  }
  if (path == 'state') {
    const s = core.state
    return reply(200, {
      ...s,
      late: Boolean(s.heartbeat) && awake(Date.parse(s.heartbeat), Date.now()) > LATE
    })
  }
  if (path in core) return reply(200, core[path])
  if (path.startsWith('report/')) return no(409, '這個月還沒有資料')
  return no(404, '手機版沒有這個資料')
}

globalThis.fetch = async (input, init = {}) => {
  if (typeof input != 'string' || !input.startsWith('/api/')) return realFetch(input, init)
  const path = decodeURIComponent(input.slice(5))
  return answer(path, (init.method || 'GET').toUpperCase(), init.body ? JSON.parse(init.body) : {})
}

// ------------------------------------------------------------------ 開始

function askLink(reason) {
  document.getElementById('lock')?.remove()
  const box = document.createElement('div')
  box.id = 'lock'
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-modal', 'true')
  box.setAttribute('aria-label', '需要安裝連結')
  box.innerHTML = `<div class="lockbox"><h1>需要安裝連結</h1><p class="sub">${reason}</p>
<label class="sub" for="link">安裝連結</label><input id="link" type="url" autocomplete="off" autocapitalize="off" spellcheck="false" />
<p class="note" role="alert" id="linkNote"></p><button class="btn" id="linkGo">繼續</button></div>`
  document.body.append(box)
  document.getElementById('main').inert = true
  return new Promise((resolve) =>
    document.getElementById('linkGo').addEventListener('click', () => {
      const raw = keyFrom(document.getElementById('link').value.trim())
      if (!raw)
        return (document.getElementById('linkNote').textContent = '這個連結沒有鑰匙，請確認是完整的安裝連結')
      box.remove()
      document.getElementById('main').inert = false
      resolve(raw)
    })
  )
}

/** 忘記密碼：貼上安裝連結就能重設密碼。帳本在雲端，不受影響。 */
async function forgot() {
  const raw = await askLink('忘記密碼時，貼上安裝連結就能重新設定密碼。帳本在雲端，不受影響。')
  localStorage.removeItem(WRAP)
  sessionStorage.setItem(PENDING, toB64(raw))
  location.reload()
}

async function start() {
  const kept = sessionStorage.getItem(PENDING)
  pending = kept ? fromB64(kept) : keyFrom(location.href)
  sessionStorage.removeItem(PENDING)
  if (location.hash) history.replaceState(null, '', location.pathname + location.search) // 鑰匙讀完立刻從網址清掉，不留在瀏覽紀錄
  if (!stored() && !pending) pending = await askLink('第一次使用要用含鑰匙的安裝連結打開。請把連結貼在這裡。')
  document.addEventListener('click', (e) => e.target.closest('[data-forgot]') && forgot())
  await import('./app.js')
}

if (globalThis.document) start()
