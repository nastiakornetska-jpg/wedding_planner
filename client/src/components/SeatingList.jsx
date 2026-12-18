import { useState } from 'react';
import { DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { plural } from '../format.js';
import { SHAPES } from '../hall.js';
import { Empty } from './ui.jsx';

const Person = ({ guest }) => (
  <span className="person">{guest.fullName}{guest.kids ? <b title="Дітей">{guest.size}</b> : guest.size > 1 && <b title="Разом із супутниками">+{guest.size - 1}</b>}<small className="clamp" title={guest.diet ?? undefined}>{[guest.group, guest.diet].filter(Boolean).join(' · ')}</small></span>
);

/** Гість, якого можна перетягнути або пересадити через список столів. */
function Guest({ guest, tables, tableId, onMove, busy }) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: guest.id, data: { guest, tableId } });
  return (
    <li className={isDragging ? 'guest dragging' : 'guest'}>
      <div ref={setNodeRef} {...listeners} {...attributes} aria-roledescription="елемент для перетягування"><Person guest={guest} /></div>
      <select aria-label={`Стіл для гостя ${guest.fullName}`} value={tableId ?? ''} disabled={busy}
        onChange={(e) => onMove(guest, e.target.value ? Number(e.target.value) : null)}>
        <option value="">без столу</option>
        {tables.filter((t) => t.forKids === Boolean(guest.kids)).map((t) => <option key={t.id} value={t.id}>стіл {t.number}</option>)}
      </select>
    </li>
  );
}

function Zone({ id, className, children, label }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return <section ref={setNodeRef} aria-label={label} className={`${className}${isOver ? ' over' : ''}`}>{children}</section>;
}

/** Розсадка списком: зручніше на телефоні та для великої кількості гостей. */
export default function SeatingList({ data, busy, actions }) {
  const { tables, unseated } = data;
  const [dragged, setDragged] = useState(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );
  const drop = ({ active, over }) => {
    setDragged(null);
    if (!over) return;
    const { guest, tableId } = active.data.current;
    const target = over.id === 'unseated' ? null : over.id;
    if (target !== tableId) actions.moveGuest(guest, target);
  };
  return (
    <DndContext sensors={sensors} onDragStart={({ active }) => setDragged(active.data.current.guest)} onDragEnd={drop} onDragCancel={() => setDragged(null)}>
      <div className="seating">
        <Zone id="unseated" className="unseated" label="Не розсаджені">
          <h2>Не розсаджені</h2>
          {unseated.length === 0 ? <Empty>Усі, хто прийде, мають місця.</Empty> : (
            <ul>{unseated.map((g) => <Guest key={g.id} guest={g} tables={tables} tableId={null} onMove={actions.moveGuest} busy={busy} />)}</ul>
          )}
        </Zone>
        {tables.length === 0 ? <Empty>Столів ще немає. Додайте їх на плані залу.</Empty> : (
          <div className="tables">
            {tables.map((t) => (
              <Zone key={t.id} id={t.id} className="seat-table" label={`Стіл ${t.number}`}>
                <header>
                  <h2>{t.forKids ? 'Дитячий стіл' : 'Стіл'} {t.number}</h2>
                  <span className="seats" role="img" aria-label={`Зайнято ${t.capacity - t.free} з ${t.capacity}`}>
                    {Array.from({ length: t.capacity }, (_, i) => <i key={i} className={i < t.capacity - t.free ? 'taken' : ''} />)}
                  </span>
                  <span className="quiet">{SHAPES[t.shape].name}, {t.free > 0 ? plural(t.free, 'вільне місце', 'вільні місця', 'вільних місць') : 'місць немає'}</span>
                </header>
                <ul>{t.guests.map((g) => <Guest key={g.id} guest={g} tables={tables} tableId={t.id} onMove={actions.moveGuest} busy={busy} />)}</ul>
                <footer><button className="link danger" aria-label={`Видалити стіл ${t.number}`} onClick={() => actions.askDelete(t)}>Видалити</button></footer>
              </Zone>
            ))}
          </div>
        )}
      </div>
      <DragOverlay>{dragged && <div className="guest overlay"><Person guest={dragged} /></div>}</DragOverlay>
    </DndContext>
  );
}
