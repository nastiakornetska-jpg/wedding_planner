// Геометрія плану залу. Усі розміри в метрах, кути в градусах.

export const CHAIR = 0.5; // діаметр стільця
const PLACE = 0.62; // ширина місця за столом
const GAP = 0.08; // від краю столу до стільця
const AISLE = 0.5; // прохід між столами під час розставляння

export const SHAPES = {
  round: { name: 'Круглий', capacity: 8, max: 16 },
  square: { name: 'Квадратний', capacity: 8, max: 16 },
  rect: { name: 'Прямокутний', capacity: 10, max: 40 },
  head: { name: 'Президіум', capacity: 4, max: 20 },
};

/** Розмір стільниці та центри стільців відносно центра столу (без повороту). */
function base(shape, capacity) {
  const out = CHAIR / 2 + GAP;
  const line = (n, length) => Array.from({ length: n }, (_, i) => ((i + 0.5) / n - 0.5) * length);

  if (shape === 'round') {
    const r = Math.max(0.6, (capacity * PLACE) / (2 * Math.PI));
    const chairs = Array.from({ length: capacity }, (_, i) => {
      const a = (i / capacity) * 2 * Math.PI - Math.PI / 2;
      return [Math.cos(a) * (r + out), Math.sin(a) * (r + out)];
    });
    return { w: 2 * r, h: 2 * r, chairs };
  }
  if (shape === 'square') {
    const side = Math.max(0.9, Math.ceil(capacity / 4) * PLACE);
    const counts = [0, 1, 2, 3].map((k) => Math.floor(capacity / 4) + (k < capacity % 4 ? 1 : 0));
    const at = side / 2 + out;
    const chairs = [
      ...line(counts[0], side).map((x) => [x, -at]),
      ...line(counts[2], side).map((y) => [at, y]),
      ...line(counts[1], side).map((x) => [-x, at]),
      ...line(counts[3], side).map((y) => [-at, -y]),
    ];
    return { w: side, h: side, chairs };
  }
  if (shape === 'head') {
    // Гості сидять з одного боку, обличчям до залу
    const w = Math.max(1.2, capacity * PLACE);
    return { w, h: 0.8, chairs: line(capacity, w).map((x) => [x, -(0.4 + out)]) };
  }
  // Прямокутний: по одному місцю в торцях, решта вздовж довгих сторін
  const ends = capacity >= 6 ? 2 : 0;
  const top = Math.ceil((capacity - ends) / 2);
  const bottom = capacity - ends - top;
  const w = Math.max(1.2, top * PLACE);
  const chairs = [...line(top, w).map((x) => [x, -(0.45 + out)])];
  if (ends) chairs.push([w / 2 + out, 0]);
  chairs.push(...line(bottom, w).map((x) => [-x, 0.45 + out]));
  if (ends) chairs.push([-(w / 2 + out), 0]);
  return { w, h: 0.9, chairs };
}

/** Стіл разом зі стільцями з урахуванням повороту; half: половина габариту. */
export function geometry({ shape, capacity, rotation = 0 }) {
  const { w, h, chairs } = base(shape, capacity);
  const a = (rotation * Math.PI) / 180;
  const turn = ([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  const turned = chairs.map(turn);
  const corners = shape === 'round' ? [[w / 2, h / 2]] : [[w / 2, h / 2], [w / 2, -h / 2]].map(turn);
  const reach = (k) => Math.max(...corners.map((c) => Math.abs(c[k])), ...turned.map((c) => Math.abs(c[k]) + CHAIR / 2));
  return { w, h, chairs: turned, halfX: reach(0), halfY: reach(1) };
}

const round = (n) => Math.round(n * 100) / 100;

/** Не дає столу вийти за стіни залу. */
export function clampToHall(table, hall) {
  const g = geometry(table);
  const fit = (v, half, size) => (2 * half >= size ? size / 2 : Math.min(size - half, Math.max(half, v)));
  return { ...table, posX: round(fit(table.posX, g.halfX, hall.width)), posY: round(fit(table.posY, g.halfY, hall.length)) };
}

function overlaps(a, b, gap = 0) {
  const [ga, gb] = [geometry(a), geometry(b)];
  const [dx, dy] = [Math.abs(a.posX - b.posX), Math.abs(a.posY - b.posY)];
  if (a.shape === 'round' && b.shape === 'round') return Math.hypot(dx, dy) < ga.halfX + gb.halfX + gap - 0.01;
  return dx < ga.halfX + gb.halfX + gap - 0.01 && dy < ga.halfY + gb.halfY + gap - 0.01;
}

/** Номери столів, що накладаються один на одного: [[1, 3], …]. */
export function findOverlaps(tables) {
  const pairs = [];
  tables.forEach((a, i) => tables.slice(i + 1).forEach((b) => { if (overlaps(a, b)) pairs.push([a.number, b.number]); }));
  return pairs;
}

/** Перше вільне місце в залі: зверху вниз, зліва направо. null, якщо місця немає. */
export function findSpot(table, others, hall) {
  const g = geometry(table);
  for (const gap of [AISLE, 0.05]) {
    for (let y = g.halfY + 0.2; y <= hall.length - g.halfY; y += 0.25) {
      for (let x = g.halfX + 0.2; x <= hall.width - g.halfX; x += 0.25) {
        const spot = { ...table, posX: round(x), posY: round(y) };
        if (!others.some((o) => overlaps(spot, o, gap))) return spot;
      }
    }
  }
  return null;
}

/** Розставляє всі столи рядами: президіум угорі посередині, решта нижче. */
export function arrange(tables, hall) {
  const placed = [];
  const heads = tables.filter((t) => t.shape === 'head').map((t) => ({ ...t, rotation: 0 }));
  const rest = tables.filter((t) => t.shape !== 'head').map((t) => ({ ...t, rotation: 0 }));
  let top = 0.3;
  for (const t of heads) {
    const g = geometry(t);
    placed.push(clampToHall({ ...t, posX: hall.width / 2, posY: top + g.halfY }, hall));
    top += 2 * g.halfY + AISLE;
  }
  // Рядки столів, вирівняні по центру залу
  const rows = [];
  for (const t of rest) {
    const g = geometry(t);
    const row = rows.at(-1);
    if (row && row.width + AISLE + 2 * g.halfX <= hall.width - 0.4) {
      row.items.push([t, g]);
      row.width += AISLE + 2 * g.halfX;
    } else rows.push({ items: [[t, g]], width: 2 * g.halfX });
  }
  const heights = rows.map((r) => Math.max(...r.items.map(([, g]) => 2 * g.halfY)));
  const used = heights.reduce((s, h) => s + h, 0);
  const free = hall.length - top - used;
  const gapY = Math.max(0.1, Math.min(1.5, free / (rows.length + 1)));
  let y = top + gapY;
  rows.forEach((row, i) => {
    const gapX = Math.min(2, (hall.width - row.items.reduce((s, [, g]) => s + 2 * g.halfX, 0)) / (row.items.length + 1));
    let x = (hall.width - row.items.reduce((s, [, g]) => s + 2 * g.halfX, 0) - gapX * (row.items.length - 1)) / 2;
    for (const [t, g] of row.items) {
      placed.push(clampToHall({ ...t, posX: x + g.halfX, posY: y + heights[i] / 2 }, hall));
      x += 2 * g.halfX + gapX;
    }
    y += heights[i] + gapY;
  });
  return placed;
}

/** Столи без координат отримують вільне місце; ті, що поза залом, повертаються в нього. */
export function withPlaces(tables, hall) {
  const ready = tables.filter((t) => t.posX !== null && t.posY !== null).map((t) => clampToHall(t, hall));
  for (const t of tables.filter((x) => x.posX === null || x.posY === null)) {
    ready.push(findSpot(t, ready, hall) ?? clampToHall({ ...t, posX: hall.width / 2, posY: hall.length / 2 }, hall));
  }
  return ready.sort((a, b) => a.number - b.number);
}

/** Хто сидить на кожному стільці: гість, далі його супутники, далі вільні місця. */
export function chairOwners(table) {
  const owners = table.guests.flatMap((g) => Array.from({ length: g.size }, (_, i) => ({ guest: g, companion: i > 0 })));
  return Array.from({ length: table.capacity }, (_, i) => owners[i] ?? null);
}

export const initials = (name) => name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/** Колір групи: однаковий для всіх її гостей. */
export function groupColors(guests) {
  const names = [...new Set(guests.map((g) => g.group).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'uk'));
  return new Map(names.map((n, i) => [n, `g${i % 8}`]));
}
