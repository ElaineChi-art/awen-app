// 鎖定畫面：6 位數密碼；在 iPhone 視窗裡另外可以用 Touch ID。
// 真正的鎖在後端（沒登入拿不到任何資料），這裡只負責輸入。
import { $ } from './core.js'

const TEXT = {
  setup: ['設定密碼', '6 位數字。之後每次打開阿穩都要輸入。'],
  again: ['再輸入一次', '確認剛剛的 6 位數字。'],
  login: ['輸入密碼', ''],
  old: ['輸入目前的密碼', '要先確認是你本人。'],
  fresh: ['輸入新密碼', '6 位數字。'],
  freshAgain: ['再輸入一次新密碼', '']
}
const shell = () => Boolean(globalThis.webkit?.messageHandlers?.awen)
let mode = '',
  typed = '',
  first = '',
  old = '',
  note = '',
  busy = false,
  done = null,
  waiting = null

async function send(path, body) {
  const reply = await fetch('/api/auth/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Awen': '1' },
    body: JSON.stringify(body)
  })
  const data = await reply.json().catch(() => ({}))
  if (!reply.ok) throw new Error(typeof data.detail == 'string' ? data.detail : '沒有完成，請再試一次')
}

/** 已解鎖就直接過；沒有就顯示鎖定畫面，解鎖後才繼續。 */
export async function gate() {
  let s
  try {
    s = await (await fetch('/api/auth')).json()
  } catch {
    return // 連不上：畫面會顯示「連不上」，沒有資料可看
  }
  if (s.ok) return
  return show(s.pin_set ? 'login' : 'setup', s.wait ? `錯太多次，請 ${s.wait} 秒後再試` : '')
}

/** 後端說要重新登入時呼叫。 */
export const lock = () => show('login', '')

/** 立刻鎖上。 */
export async function lockNow() {
  await send('logout', {}).catch(() => {})
  forgetCache()
  return show('login', '')
}

/** 更改密碼：目前的 → 新的 → 再一次。 */
export const changePin = () => show('old', '')

export function forgetCache() {
  try {
    sessionStorage.removeItem('awen')
  } catch {}
}

function show(m, message) {
  if ($('lock') && mode == m) return waiting // 好幾個請求同時被擋，只顯示一次、只問一次 Touch ID
  mode = m
  typed = first = old = ''
  note = message
  if (!$('lock')) {
    const box = document.createElement('div')
    box.id = 'lock'
    box.setAttribute('role', 'dialog')
    box.setAttribute('aria-modal', 'true')
    box.setAttribute('aria-label', '阿穩已上鎖')
    document.body.append(box)
  }
  $('main').inert = $('page').inert = true
  draw()
  if (mode == 'login' && shell()) globalThis.webkit.messageHandlers.awen.postMessage('locked') // 請外殼問 Touch ID
  if (!waiting) waiting = new Promise((resolve) => (done = resolve))
  return waiting
}

function hide() {
  $('lock')?.remove()
  $('main').inert = false
  $('page').inert = !$('page').classList.contains('on')
  const finish = done
  waiting = done = null
  finish?.()
}

function draw() {
  const [title, sub] = TEXT[mode],
    dots = [...Array(6)].map((_, i) => `<i class="${i < typed.length ? 'on' : ''}"></i>`).join(''),
    keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del']
  const touch =
    mode == 'login' && shell() ? '<button class="btn ghost" data-lock="touch">用 Touch ID 解鎖</button>' : ''
  const cancel = ['old', 'fresh', 'freshAgain'].includes(mode)
    ? '<button class="btn ghost" data-lock="cancel">取消</button>'
    : ''
  $('lock').innerHTML =
    `<div class="lockbox"><svg class="padlock" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>
<h1>${title}</h1><p class="sub">${sub}</p>
<div class="dots" role="status" aria-label="已輸入 ${typed.length} 位，共 6 位">${dots}</div>
<p class="note" role="alert">${note}</p>
<div class="pad">${keys
      .map((k) =>
        k == 'del'
          ? '<button data-lock="del" aria-label="刪除一位"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5-6zM12 10l4 4M16 10l-4 4"/></svg></button>'
          : k
            ? `<button data-lock="${k}">${k}</button>`
            : '<span></span>'
      )
      .join(
        ''
      )}</div>${touch}${cancel}${mode == 'login' ? '<button class="btn ghost" data-forgot="1">忘記密碼（貼上安裝連結重設）</button>' : ''}</div>`
}

async function full() {
  const pin = typed
  typed = ''
  busy = true
  try {
    if (mode == 'setup') {
      first = pin
      mode = 'again'
      note = ''
    } else if (mode == 'again') {
      if (pin != first) {
        mode = 'setup'
        note = '兩次不一樣，請重新設定'
      } else {
        await send('setup', { pin })
        return hide()
      }
    } else if (mode == 'login') {
      await send('login', { pin })
      return hide()
    } else if (mode == 'old') {
      old = pin
      mode = 'fresh'
      note = ''
    } else if (mode == 'fresh') {
      first = pin
      mode = 'freshAgain'
    } else if (mode == 'freshAgain') {
      if (pin != first) {
        mode = 'fresh'
        note = '兩次不一樣，請重新輸入新密碼'
      } else {
        await send('change', { old, new: pin })
        note = ''
        hide()
        return 'changed'
      }
    }
  } catch (e) {
    note = e.message
    if (mode == 'again') mode = 'setup'
    if (mode == 'freshAgain') mode = e.message.includes('密碼不對') ? 'old' : 'fresh'
  } finally {
    busy = false
  }
  if ($('lock')) draw()
}

async function key(k) {
  if (busy) return
  if (k == 'touch') return globalThis.webkit?.messageHandlers?.awen?.postMessage('touchid')
  if (k == 'cancel') return hide()
  if (k == 'del') typed = typed.slice(0, -1)
  else if (typed.length < 6) typed += k
  note = typed ? '' : note
  draw()
  if (typed.length == 6) {
    const r = await full()
    if (r == 'changed') document.dispatchEvent(new Event('awen-pin-changed'))
  }
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-lock]')
  if (b) key(b.dataset.lock)
})
document.addEventListener('keydown', (e) => {
  if (!$('lock')) return
  if (/^[0-9]$/.test(e.key)) key(e.key)
  else if (e.key == 'Backspace') key('del')
  else return
  e.preventDefault()
})
