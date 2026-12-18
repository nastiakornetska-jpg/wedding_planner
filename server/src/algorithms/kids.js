// Діти гостей і дитячий стіл
// Дитячий стіл має сенс, лише коли дітей потрібного віку достатньо багато.
// Інакше всі діти сидять із батьками й займають місця за їхнім столом.

/** Правило пари з налаштувань весілля. */
export const kidsRule = (w) => ({
  on: w.withChildren && w.kidsTable, minAge: w.kidsMinAge, maxAge: w.kidsMaxAge, least: w.kidsTableMin,
});

/**
 * Скільки дітей кожного гостя сідає за дитячий стіл.
 * @param {{id:number, childAges:number[]}[]} guests гості, які прийдуть
 * @returns {{active:boolean, total:number, perGuest:Map<number, number>}}
 * total: дітей потрібного віку; active: чи організовуємо стіл (total >= least)
 */
export function kidsPlan(guests, rule) {
  const perGuest = new Map();
  for (const g of guests) {
    const n = g.childAges.filter((a) => a >= rule.minAge && a <= rule.maxAge).length;
    if (n > 0) perGuest.set(g.id, n);
  }
  const total = [...perGuest.values()].reduce((s, n) => s + n, 0);
  const active = rule.on && total > 0 && total >= rule.least;
  return { active, total, perGuest: active ? perGuest : new Map() };
}

/** Місця гостя за дорослим столом: він, супутники й діти, які не йдуть за дитячий стіл. */
export const adultSeats = (g, plan) => 1 + g.plusOnes + g.childAges.length - (plan.perGuest.get(g.id) ?? 0);
