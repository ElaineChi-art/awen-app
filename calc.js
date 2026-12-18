// 試算公式（純計算、不碰畫面）。tests/test_calc.py 用 node 跑，對照書上的表逐一驗算。
// 金額一律是元；報酬率、通膨用小數（0.07 = 7%）。

const sum = (list) => list.reduce((a, b) => a + b, 0)

/** 退休第一年要多少、要準備多少本金：收入 × 所得替代率 × (1 + 通膨)^年數，再除以提領率。 */
export function retireNeed({ income, ratio = 0.7, inflation = 0.02, age, retireAge, rate = 0.04 }) {
  const first = income * ratio * (1 + inflation) ** (retireAge - age)
  return { first, target: first / rate, years: retireAge - age }
}

/** 每年年初投入 yearly、每年報酬 rate，n 年後有多少（年初投入、年底結算）。 */
export function grow({ start = 0, yearly, rate, years }) {
  const path = [start]
  let v = start
  for (let i = 0; i < years; i++) {
    v = (v + yearly) * (1 + rate)
    path.push(v)
  }
  return path
}

/** 要在 years 年後存到 target：每年年初要投入多少；或現在一次投入多少。 */
export function yearlySave({ target, rate, years, start = 0 }) {
  const factor = sum(Array.from({ length: years }, (_, k) => (1 + rate) ** (k + 1)))
  const left = Math.max(0, target - start * (1 + rate) ** years)
  return { yearly: left / factor, monthly: left / factor / 12, once: target / (1 + rate) ** years }
}

/** 每年投入 yearly（年初）、years 年後要有 target，平均每年要賺多少。找不到（要超過 100%）回傳 null。 */
export function needRate({ yearly, years, target, start = 0 }) {
  const end = (r) => grow({ start, yearly, rate: r, years }).at(-1)
  if (end(0) >= target) return 0
  let lo = 0,
    hi = 1
  if (end(hi) < target) return null
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2
    if (end(mid) < target) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/**
 * 退休後逐年提領。退休那年年初先拿出第一年的生活費 first；之後每年本金 × (1 + rate)，
 * 年底再拿出「退休時的幣值 × 通膨」的生活費；later 歲起生活費改成 laterSpend。crash：第一年的報酬改成這個數字。
 */
export function drawdown({
  start,
  spend,
  inflation = 0.02,
  rate = 0.04,
  age = 65,
  until = 100,
  later,
  laterSpend,
  crash
}) {
  const rows = []
  let begin = start - spend
  for (let a = age; a <= until; a++) {
    const r = a == age && crash != null ? crash : rate,
      grown = begin * (1 + r),
      base = later && a >= later ? laterSpend : spend,
      out = base * (1 + inflation) ** (a - age + 1)
    rows.push({ age: a, begin, grown, out })
    if (begin <= 0) break
    begin = grown - out
  }
  const broke = rows.find((x) => x.begin <= 0)
  return { rows, broke: broke ? broke.age : null, left: rows.at(-1).begin }
}

/** 每月預算（照書上的預算規劃表）：月薪扣掉每月固定支出就是每月能存的；年終扣掉一年一次的支出，再決定存多少。 */
export function budget({ salary, bonus, monthly, yearly, bonusSave, special = 0 }) {
  const spend = sum(Object.values(monthly)),
    once = sum(Object.values(yearly)),
    perMonth = salary - spend - special,
    bonusLeft = bonus - once
  return {
    income: salary * 12 + bonus,
    perMonth,
    bonusLeft,
    specialFromBonus: bonusLeft - bonusSave,
    specialTotal: bonusLeft - bonusSave + special * 12,
    perYear: perMonth * 12 + bonusSave,
    reserve: spend * 6 + once // 準備金：半年生活費＋一年一次的固定支出
  }
}

/** 加薪後：只多花 spendShare 的部分，其他存起來。 */
export function raise({ income, spend, newIncome, spendShare = 0 }) {
  const more = (newIncome - income) * spendShare
  return { spend: spend + more, save: newIncome - spend - more, saveBefore: income - spend }
}

export const NHI_RATE = 0.0211 // 二代健保補充保費
export const NHI_FLOOR = 20000 // 單筆股利 2 萬元以上才扣
export const CREDIT = 0.085 // 股利可抵減稅額
export const CREDIT_CAP = 80000 // 每戶上限
export const SEPARATE = 0.28 // 分開計稅

/** 一次配息拿到手多少：股數 × 每股配息，扣補充保費與匯費。 */
export function dividendNet({ shares, perShare, wire = 10 }) {
  const gross = Math.round(shares * perShare),
    nhi = gross >= NHI_FLOOR ? Math.round(gross * NHI_RATE) : 0
  return { gross, nhi, wire, net: gross - nhi - wire, wireShare: gross ? wire / gross : 0 }
}

/** 一年的股利所得稅：合併計稅（併入綜所稅、8.5% 抵減，上限 8 萬）和分開計稅（28%）各多繳多少。bracket＝自己的邊際稅率。 */
export function dividendTax({ yearly, bracket }) {
  const credit = Math.min(yearly * CREDIT, CREDIT_CAP),
    together = yearly * bracket - credit,
    apart = yearly * SEPARATE
  return { together, apart, best: together <= apart ? 'together' : 'apart' }
}

/** 買一次的手續費占多少。台股：0.1425%，最低 minFee 元；複委託：費率與最低（美元 × 匯率）取高的。 */
export function feeShare({ amount, rate = 0.001425, minFee = 1 }) {
  const fee = Math.max(minFee, amount * rate)
  return { fee, share: amount ? fee / amount : 0 }
}

/** 跌了 drop（0.5 = 50%）之後，要漲多少才回本。 */
export const recover = (drop) => 1 / (1 - drop) - 1
