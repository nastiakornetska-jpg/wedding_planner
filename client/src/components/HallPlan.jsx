import { useEffect, useRef, useState } from 'react';
import {
  DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, pointerWithin, rectIntersection,
  useDraggable, useDroppable, useSensor, useSensors,
} from '@dnd-kit/core';
import { arrange, clampToHall, findOverlaps, findSpot, geometry, groupColors, SHAPES, withPlaces } from '../hall.js';
import { plural } from '../format.js';
import { Empty, Field } from './ui.jsx';
import { GroupLegend, TableDrawing } from './TableDrawing.jsx';

const MIN_SCALE = 34; // пікселів на метр: менші стільці незручно брати пальцем

/** Зразок столу на панелі: перетягнути в зал або натиснути. */
function PaletteItem({ shape, capacity, onAdd, disabled }) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id: `new-${shape}`, data: { type: 'new', shape }, disabled });
  const { onKeyDown: _skip, ...mouse } = listeners ?? {}; // з клавіатури працює звичайне натискання
  return (
    <button type="button" ref={setNodeRef} {...mouse} aria-describedby={attributes['aria-describedby']} disabled={disabled} className="palette-item" onClick={() => onAdd(shape)}>
      <i className={`shape-icon top-${shape}`} />{SHAPES[shape].name}<small>{capacity}</small>
    </button>
  );
}

function Chair({ owner, tableId, className, style, text }) {
  const { guest, companion } = owner;
  const id = `chair-${guest.id}${companion ? `-${style.left}-${style.top}` : ''}`;
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id, data: { type: 'guest', guest, tableId } });
  // Стілець приймає гостя з того самого столу: вони міняються місцями
  const drop = useDroppable({ id: `seat-${id}`, data: { accepts: 'guest', tableId, guestId: guest.id } });
  const swap = drop.isOver && drop.active?.data.current?.tableId === tableId && drop.active.data.current.guest.id !== guest.id;
  const name = companion ? `${guest.fullName}, супутник` : guest.fullName;
  return (
    <span ref={(node) => { setNodeRef(node); drop.setNodeRef(node); }} {...listeners} {...attributes} tabIndex={companion ? -1 : 0} title={`${name}${guest.diet ? `, ${guest.diet}` : ''}`} aria-label={`${text}, ${name}`}
      className={`${className}${isDragging ? ' dragging' : ''}${swap ? ' swap' : ''}`} style={style}>{text}</span>
  );
}

function HallTable({ table, scale, colors, selected, problem, onSelect }) {
  const g = geometry(table);
  const drag = useDraggable({ id: `table-${table.id}`, data: { type: 'table', table }, attributes: { role: 'group' } });
  const drop = useDroppable({ id: table.id, data: { accepts: 'guest' } });
  const t = drag.transform;
  return (
    <div ref={(node) => { drag.setNodeRef(node); drop.setNodeRef(node); }} {...drag.listeners} {...drag.attributes}
      aria-label={`${table.number} ${table.capacity - table.free}/${table.capacity}, ${table.forKids ? 'дитячий' : SHAPES[table.shape].name.toLowerCase()} стіл`} aria-roledescription="стіл, який можна переставити"
      onClick={() => onSelect(table.id)} onFocus={(e) => e.target === e.currentTarget && onSelect(table.id)}
      className={`hall-table${table.forKids ? ' for-kids' : ''}${selected ? ' selected' : ''}${problem ? ' problem' : ''}${drag.isDragging ? ' moving' : ''}${drop.isOver && drop.active?.data.current?.type === 'guest' ? ' target' : ''}`}
      style={{
        left: (table.posX - g.halfX) * scale, top: (table.posY - g.halfY) * scale, width: 2 * g.halfX * scale, height: 2 * g.halfY * scale,
        transform: t ? `translate(${t.x}px, ${t.y}px)` : undefined,
      }}>
      <TableDrawing table={table} scale={scale} colors={colors}
        renderChair={({ key, ...chair }) => <Chair key={key} tableId={table.id} {...chair} />} />
    </div>
  );
}

/** Скільки ще місць: супутники дорослого або кількість дітей. */
const Extra = ({ guest: g }) => (g.kids ? <b> {g.size}</b> : g.size > 1 && <b>+{g.size - 1}</b>);

function TrayGuest({ guest, color }) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: `tray-${guest.id}`, data: { type: 'guest', guest, tableId: null } });
  return (
    <li>
      <div ref={setNodeRef} {...listeners} {...attributes} aria-roledescription="гість, якого можна перетягнути" className={isDragging ? 'tray-guest dragging' : 'tray-guest'}>
        <i className={`chair taken ${color ?? 'none'}`} />{guest.fullName}<Extra guest={guest} />
      </div>
    </li>
  );
}

function Tray({ unseated, colors }) {
  const { setNodeRef, isOver, active } = useDroppable({ id: 'unseated', data: { accepts: 'guest' } });
  return (
    <section ref={setNodeRef} aria-label="Не розсаджені" className={`tray${isOver && active?.data.current?.type === 'guest' ? ' over' : ''}`}>
      <h2>Не розсаджені{unseated.length > 0 && <span className="quiet"> {unseated.length}</span>}</h2>
      {unseated.length === 0
        ? <p className="quiet">Усі, хто прийде, мають місця. Щоб звільнити місце, перетягніть гостя сюди.</p>
        : <ul>{unseated.map((g) => <TrayGuest key={g.id} guest={g} color={colors.get(g.group)} />)}</ul>}
    </section>
  );
}

/** Властивості вибраного столу: те саме, що перетягуванням, але кнопками. */
function TablePanel({ table, tables, busy, onChange, onMove, onDelete, onClose }) {
  const [capacity, setCapacity] = useState(table.capacity);
  useEffect(() => setCapacity(table.capacity), [table.id, table.capacity]);
  const apply = () => { const n = Number(capacity); if (n !== table.capacity && n >= 1) onChange({ capacity: n }); else setCapacity(table.capacity); };
  return (
    <section className="table-panel" aria-label={`Стіл ${table.number}`}>
      <div className="section-head"><h2>Стіл {table.number}</h2><button className="icon" aria-label="Закрити" onClick={onClose}>×</button></div>
      <div className="panel-fields">
        <Field label="Форма">
          <select value={table.shape} disabled={busy} onChange={(e) => onChange({ shape: e.target.value })}>
            {Object.entries(SHAPES).map(([k, s]) => <option key={k} value={k}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Місць"><input type="number" min="1" max="50" value={capacity} disabled={busy} onChange={(e) => setCapacity(e.target.value)} onBlur={apply} onKeyDown={(e) => e.key === 'Enter' && apply()} /></Field>
      </div>
      {table.shape !== 'head' && (
        <label className="check"><input type="checkbox" checked={table.forKids} disabled={busy} onChange={(e) => onChange({ forKids: e.target.checked })} />Дитячий стіл</label>
      )}
      {table.shape !== 'round' && (
        <div className="turn" role="group" aria-label="Поворот столу">
          <button className="btn" disabled={busy} aria-label="Повернути ліворуч на 15 градусів" onClick={() => onChange({ rotation: (table.rotation + 345) % 360 })}>↺</button>
          <span>{table.rotation}°</span>
          <button className="btn" disabled={busy} aria-label="Повернути праворуч на 15 градусів" onClick={() => onChange({ rotation: (table.rotation + 15) % 360 })}>↻</button>
          <button className="btn" disabled={busy} onClick={() => onChange({ rotation: (table.rotation + 90) % 360 })}>90°</button>
        </div>
      )}
      {table.shape === 'head' && <p className="quiet">Президіум заповнюєте самі: автоматична розсадка його не змінює.</p>}
      {table.guests.length === 0 ? <Empty>За столом ще нікого немає.</Empty> : (
        <ul className="panel-guests">
          {table.guests.map((g) => (
            <li key={g.id}>
              <span>{g.fullName}<Extra guest={g} /><small className="clamp" title={g.diet ?? undefined}>{[g.group, g.diet].filter(Boolean).join(' · ')}</small></span>
              <select aria-label={`Стіл для гостя ${g.fullName}`} value={table.id} disabled={busy} onChange={(e) => onMove(g, e.target.value ? Number(e.target.value) : null)}>
                <option value="">без столу</option>{tables.filter((t) => t.forKids === Boolean(g.kids)).map((t) => <option key={t.id} value={t.id}>стіл {t.number}</option>)}
              </select>
            </li>
          ))}
        </ul>
      )}
      <button className="link danger" disabled={busy} onClick={onDelete}>Видалити стіл</button>
    </section>
  );
}

/** Гостя можна кинути лише на стіл або до нерозсаджених; столи рухаються вільно. */
function collide(args) {
  if (args.active.data.current?.type !== 'guest') return [];
  // Стілець під курсором важливіший за стіл, на якому він стоїть
  const hit = pointerWithin(args).sort((a, b) => String(b.id).startsWith('seat-') - String(a.id).startsWith('seat-'));
  return hit.length ? hit : args.pointerCoordinates ? [] : rectIntersection(args);
}

export default function HallPlan({ data, busy, actions }) {
  const { hall } = data;
  const tables = withPlaces(data.tables, hall);
  const colors = groupColors([...tables.flatMap((t) => t.guests), ...data.unseated]);
  const [selectedId, setSelectedId] = useState(null);
  const [capacities, setCapacities] = useState(() => Object.fromEntries(Object.entries(SHAPES).map(([k, s]) => [k, s.capacity])));
  const [dragged, setDragged] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const frame = useRef(null);
  const room = useRef(null);
  const selected = tables.find((t) => t.id === selectedId);

  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    watch.observe(frame.current);
    return () => watch.disconnect();
  }, []);
  const scale = Math.max(MIN_SCALE, (width - 4) / hall.width) * zoom;

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );
  const overlaps = findOverlaps(tables);
  const inTrouble = new Set(overlaps.flat());

  const create = (shape, place) => {
    const table = { shape, capacity: capacities[shape], rotation: 0 };
    const spot = place ? clampToHall({ ...table, ...place }, hall) : findSpot(table, tables, hall) ?? clampToHall({ ...table, posX: hall.width / 2, posY: hall.length / 2 }, hall);
    actions.addTable(spot);
  };
  const change = (table, patch) => {
    const next = clampToHall({ ...table, ...patch }, hall);
    actions.changeTable(table.id, { ...patch, posX: next.posX, posY: next.posY });
  };
  const drop = ({ active, over, delta }) => {
    setDragged(null);
    const d = active.data.current;
    if (d.type === 'table') {
      if (delta.x || delta.y) change(d.table, { posX: d.table.posX + delta.x / scale, posY: d.table.posY + delta.y / scale });
    } else if (d.type === 'guest') {
      const seat = over?.data.current?.guestId;
      if (seat && over.data.current.tableId === d.tableId && !d.guest.kids) {
        // Той самий стіл: гість стає на місце іншого, той — на його
        if (seat === d.guest.id) return;
        const ids = tables.find((t) => t.id === d.tableId).guests.map((g) => g.id);
        const [a, b] = [ids.indexOf(d.guest.id), ids.indexOf(seat)];
        [ids[a], ids[b]] = [ids[b], ids[a]];
        actions.reorder(d.tableId, ids);
        return;
      }
      const target = over ? (over.id === 'unseated' ? null : seat ? over.data.current.tableId : over.id) : d.tableId;
      if (target !== d.tableId) actions.moveGuest(d.guest, target);
    } else {
      const box = room.current.getBoundingClientRect();
      const r = active.rect.current.translated;
      const [x, y] = [r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top];
      if (x >= 0 && y >= 0 && x <= box.width && y <= box.height) create(d.shape, { posX: x / scale, posY: y / scale });
    }
  };

  return (
    <DndContext sensors={sensors} collisionDetection={collide} onDragStart={({ active }) => setDragged(active.data.current)} onDragEnd={drop} onDragCancel={() => setDragged(null)}>
      <div className="palette">
        {Object.keys(SHAPES).map((shape) => (
          <div key={shape}>
            <PaletteItem shape={shape} capacity={capacities[shape]} onAdd={create} disabled={busy} />
            <span className="stepper">
              <button aria-label={`${SHAPES[shape].name}: менше місць`} disabled={capacities[shape] <= 2} onClick={() => setCapacities({ ...capacities, [shape]: capacities[shape] - 1 })}>−</button>
              <button aria-label={`${SHAPES[shape].name}: більше місць`} disabled={capacities[shape] >= SHAPES[shape].max} onClick={() => setCapacities({ ...capacities, [shape]: capacities[shape] + 1 })}>+</button>
            </span>
          </div>
        ))}
        <p className="quiet">Перетягніть стіл у зал або натисніть на нього. Кнопки − і + змінюють кількість місць.</p>
      </div>
      <div className="plan">
        <div>
          <div className="plan-bar">
            <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.target); actions.resizeHall({ hallWidth: Number(f.get('w')), hallLength: Number(f.get('l')) }); }} key={`${hall.width}x${hall.length}`}>
              <label>Зал, м <input name="w" type="number" min="4" max="60" step="0.1" required defaultValue={hall.width} aria-label="Ширина залу, м" /></label>
              <label>× <input name="l" type="number" min="4" max="60" step="0.1" required defaultValue={hall.length} aria-label="Довжина залу, м" /></label>
              <button className="btn" disabled={busy}>Змінити</button>
            </form>
            <span>
              <button className="btn" disabled={busy || tables.length === 0} onClick={() => actions.saveLayout(arrange(tables, hall))}>Розставити столи</button>
              <button className="btn" aria-label="Зменшити план" disabled={zoom <= 1} onClick={() => setZoom(zoom - 0.5)}>−</button>
              <button className="btn" aria-label="Збільшити план" disabled={zoom >= 2.5} onClick={() => setZoom(zoom + 0.5)}>+</button>
            </span>
          </div>
          <div className="hall-frame" ref={frame}>
            {width > 0 && (
              <div className="hall" ref={room} style={{ width: hall.width * scale, height: hall.length * scale, backgroundSize: `${scale}px ${scale}px` }}
                onClick={(e) => e.target === e.currentTarget && setSelectedId(null)}>
                {tables.map((t) => (
                  <HallTable key={t.id} table={t} scale={scale} colors={colors} selected={t.id === selectedId} problem={inTrouble.has(t.number)} onSelect={setSelectedId} />
                ))}
                {tables.length === 0 && <p className="hall-empty">Зал порожній. Перетягніть сюди перший стіл.</p>}
              </div>
            )}
          </div>
          {overlaps.length > 0 && <p className="note warn" role="status">Столи накладаються: {overlaps.map(([a, b]) => `${a} і ${b}`).join(', ')}. Розсуньте їх.</p>}
          <GroupLegend colors={colors} />
        </div>
        <aside>
          {selected && (
            <TablePanel table={selected} tables={tables} busy={busy} onClose={() => setSelectedId(null)}
              onChange={(patch) => change(selected, patch)} onMove={actions.moveGuest} onDelete={() => actions.askDelete(selected)} />
          )}
          <Tray unseated={data.unseated} colors={colors} />
        </aside>
      </div>
      <DragOverlay dropAnimation={null}>
        {dragged?.type === 'guest' && <div className="tray-guest overlay"><i className={`chair taken ${colors.get(dragged.guest.group) ?? 'none'}`} />{dragged.guest.fullName}{(dragged.guest.size > 1 || dragged.guest.kids) && <b>{plural(dragged.guest.size, 'місце', 'місця', 'місць')}</b>}</div>}
        {dragged?.type === 'new' && <NewTable shape={dragged.shape} capacity={capacities[dragged.shape]} scale={scale} />}
      </DragOverlay>
    </DndContext>
  );
}

/** Стіл, який саме переносять із панелі в зал. Центр збігається з центром кнопки. */
function NewTable({ shape, capacity, scale }) {
  const table = { shape, capacity, rotation: 0, number: 'новий', free: capacity, guests: [] };
  const g = geometry(table);
  return (
    <div className="ghost"><div className="hall-table" style={{ position: 'relative', width: 2 * g.halfX * scale, height: 2 * g.halfY * scale }}>
      <TableDrawing table={table} scale={scale} colors={new Map()} />
    </div></div>
  );
}
