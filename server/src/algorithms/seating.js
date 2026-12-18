// Автоматична розсадка гостей (п. 2.2.3, формули 2.9–2.10)
// Одиниця розсадки: гість разом із супутниками, її не можна розділити.

const MAX_SWAPS = 100;

/** Цільова функція Q (2.10): пари гостей однієї групи за спільним столом. */
export function seatingQuality(units, seats) {
  let q = 0;
  for (let i = 0; i < units.length; i++) {
    for (let j = i + 1; j < units.length; j++) {
      const a = units[i];
      const b = units[j];
      if (a.groupId === null || a.groupId !== b.groupId) continue;
      const table = seats.get(a.id);
      if (table !== undefined && table === seats.get(b.id)) q += a.size * b.size;
    }
  }
  return q;
}

/**
 * @param {{id:number, size:number, groupId:number|null}[]} units
 * @param {{id:number, capacity:number}[]} tables
 * @param {[number, number][]} conflicts пари id, яких не можна садити разом
 * @returns {{ok:boolean, missing?:number, seats:Map<number,number>, unseated:number[], quality:number}}
 */
export function autoSeat(units, tables, conflicts) {
  const seats = new Map(); // id одиниці -> id столу

  // Крок 2. Чи вистачає місць загалом
  const need = units.reduce((s, u) => s + u.size, 0);
  const have = tables.reduce((s, t) => s + t.capacity, 0);
  if (need > have) {
    return { ok: false, missing: need - have, seats, unseated: units.map((u) => u.id), quality: 0 };
  }

  const foes = new Map(units.map((u) => [u.id, new Set()]));
  for (const [a, b] of conflicts) {
    foes.get(a)?.add(b);
    foes.get(b)?.add(a);
  }
  const state = new Map(tables.map((t) => [t.id, { id: t.id, free: t.capacity, units: new Set() }]));
  const byId = new Map(units.map((u) => [u.id, u]));

  const clash = (unit, table, ignoreId) => {
    for (const other of table.units) {
      if (other !== ignoreId && foes.get(unit.id).has(other)) return true;
    }
    return false;
  };
  const put = (unit, table) => {
    table.units.add(unit.id);
    table.free -= unit.size;
    seats.set(unit.id, table.id);
  };
  const remove = (unit, table) => {
    table.units.delete(unit.id);
    table.free += unit.size;
    seats.delete(unit.id);
  };

  // Крок 3. Групи за спаданням розміру, одиниці в групі теж.
  // Гість без групи утворює власну групу з однієї одиниці.
  const groups = new Map();
  for (const u of units) {
    const key = u.groupId === null ? `single-${u.id}` : `group-${u.groupId}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(u);
  }
  const total = (list) => list.reduce((s, u) => s + u.size, 0);
  const ordered = [...groups.values()].sort((a, b) => total(b) - total(a));
  for (const g of ordered) g.sort((a, b) => b.size - a.size);

  const unseated = [];
  for (const group of ordered) {
    const size = total(group);
    const friendly = !group.some((u) => group.some((v) => foes.get(u.id).has(v.id)));

    // Крок 4. Best Fit: найтісніший стіл, де вміщується вся група
    const whole = friendly
      ? [...state.values()]
          .filter((t) => t.free >= size && !group.some((u) => clash(u, t)))
          .sort((a, b) => a.free - b.free)[0]
      : undefined;
    if (whole) {
      group.forEach((u) => put(u, whole));
      continue;
    }

    // Крок 5. По одній одиниці: туди, де вже найбільше гостей цієї групи
    for (const u of group) {
      const mates = (t) =>
        u.groupId === null
          ? 0
          : [...t.units].reduce((s, id) => s + (byId.get(id).groupId === u.groupId ? byId.get(id).size : 0), 0);
      const best = [...state.values()]
        .filter((t) => t.free >= u.size && !clash(u, t))
        .map((t) => ({ t, mates: mates(t) }))
        .sort((a, b) => b.mates - a.mates || b.t.free - a.t.free)[0];
      if (best) put(u, best.t);
      else unseated.push(u.id); // Крок 6
    }
  }

  // Крок 7. Локальне покращення: обмін двох одиниць із різних столів
  const gainAt = (unit, table, ignoreId) => {
    if (unit.groupId === null) return 0;
    let s = 0;
    for (const id of table.units) {
      const other = byId.get(id);
      if (id !== unit.id && id !== ignoreId && other.groupId === unit.groupId) s += other.size;
    }
    return s * unit.size;
  };
  const seated = units.filter((u) => seats.has(u.id));
  const improveOnce = () => {
    for (let i = 0; i < seated.length; i++) {
      for (let j = i + 1; j < seated.length; j++) {
        const a = seated[i];
        const b = seated[j];
        const ta = state.get(seats.get(a.id));
        const tb = state.get(seats.get(b.id));
        if (ta === tb || a.groupId === b.groupId) continue;
        if (ta.free + a.size < b.size || tb.free + b.size < a.size) continue;
        if (clash(a, tb, b.id) || clash(b, ta, a.id)) continue;
        const before = gainAt(a, ta) + gainAt(b, tb);
        const after = gainAt(a, tb, b.id) + gainAt(b, ta, a.id);
        if (after <= before) continue;
        remove(a, ta);
        remove(b, tb);
        put(a, tb);
        put(b, ta);
        return true;
      }
    }
    return false;
  };
  for (let n = 0; n < MAX_SWAPS && improveOnce(); n++);

  return { ok: true, seats, unseated, quality: seatingQuality(units, seats) };
}

/** Перевіряє ручне переміщення за обмеженнями (2.9). Повертає текст помилки або null. */
export function checkMove(unit, table, seatedThere, conflictIds) {
  const others = seatedThere.filter((g) => g.id !== unit.id);
  const taken = others.reduce((s, g) => s + g.size, 0);
  const free = table.capacity - taken;
  if (unit.size > free) return `За столом ${table.number} вільних місць: ${free}, а потрібно ${unit.size}`;
  const foe = others.find((g) => conflictIds.has(g.id));
  if (foe) return `${unit.name} і ${foe.name} не повинні сидіти за одним столом`;
  return null;
}
