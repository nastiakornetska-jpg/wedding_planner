// Розподіл і контроль бюджету (п. 2.2.1, формули 2.1–2.5)

/** Нормує ваги так, щоб їхня сума дорівнювала 1. */
export function normalizeWeights(weights) {
  const sum = weights.reduce((s, w) => s + w, 0);
  if (sum <= 0) return weights.map(() => 1 / weights.length);
  return weights.map((w) => w / sum);
}

/**
 * Ділить суму пропорційно вагам з точністю до копійки.
 * Копійки, що лишилися після округлення, отримують частки з найбільшим залишком,
 * тому сума результатів завжди точно дорівнює amount.
 */
export function splitByWeights(amount, weights) {
  if (weights.length === 0) return [];
  const cents = Math.round(amount * 100);
  const exact = normalizeWeights(weights).map((w) => w * cents);
  const floors = exact.map((x) => Math.floor(x + 1e-6));
  let rest = cents - floors.reduce((s, x) => s + x, 0);
  const order = exact
    .map((x, i) => ({ i, frac: x - floors[i] }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (rest <= 0) break;
    floors[i] += 1;
    rest -= 1;
  }
  return floors.map((c) => c / 100);
}

/**
 * Обчислює план кожної категорії.
 * План закритої категорії дорівнює її факту, а решта бюджету ділиться між
 * відкритими категоріями пропорційно вагам. Це рівносильно формулі (2.3):
 * P'j = Pj + Δ · wj / Σw(відкритих).
 * @param {number} total загальний бюджет B
 * @param {{weight:number, fact:number, isClosed:boolean}[]} items
 */
export function planBudget(total, items) {
  const open = items.filter((i) => !i.isClosed);
  const closedFact = items.filter((i) => i.isClosed).reduce((s, i) => s + i.fact, 0);
  const left = Math.max(0, total - closedFact);
  const shares = splitByWeights(left, open.map((i) => i.weight));
  let k = 0;
  return items.map((i) => (i.isClosed ? i.fact : shares[k++]));
}

/** Стан категорії за рівнем використання u = F / P (2.4). */
export function budgetState(fact, plan) {
  if (plan <= 0) return fact > 0 ? 'over' : 'ok';
  const u = fact / plan;
  if (u > 1) return 'over';
  return u > 0.9 ? 'warning' : 'ok';
}

/** Кількість осіб, що прийдуть, разом із супутниками й дітьми (2.5). */
export function countPersons(guests) {
  return guests
    .filter((g) => g.rsvpStatus === 'accepted')
    .reduce((n, g) => n + 1 + g.plusOnes + (g.childAges?.length ?? 0), 0);
}
