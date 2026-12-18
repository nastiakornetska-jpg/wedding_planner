import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import { useAction, useLoad } from '../hooks.js';
import { ConfirmModal, ErrorNote, Loaded, PageHead } from '../components/ui.jsx';
import { useWedding } from '../components/Layout.jsx';
import HallPlan from '../components/HallPlan.jsx';
import SeatingList from '../components/SeatingList.jsx';

/** Пояснення, де сидять діти, і кнопка для дитячого столу. */
function KidsNote({ kids, busy, onAdd, settings }) {
  if (!kids.on || kids.total === 0) return null;
  const who = `Дітей від ${kids.minAge} до ${kids.maxAge} років: ${kids.total}.`;
  const change = <Link to={settings}>Змінити правило</Link>;
  if (!kids.active) {
    return <p className="note" role="status">{who} Для окремого столу потрібно щонайменше {kids.least}, тож вони сидять із батьками. {change}</p>;
  }
  return (
    <p className={kids.tables ? 'note' : 'note warn'} role="status">
      {who} {kids.tables ? 'Вони сидять за дитячим столом, а молодші й старші діти — з батьками.' : 'Для них потрібен дитячий стіл.'}{' '}
      {!kids.tables && <button className="btn" disabled={busy} onClick={() => onAdd(Math.min(Math.max(kids.total, 6), 20))}>Додати дитячий стіл</button>}{' '}
      {change}
    </p>
  );
}

export default function Seating() {
  const { base } = useWedding();
  const seating = useLoad(`${base}/seating`);
  const { run, busy, error } = useAction();
  const [view, setView] = useState(() => (window.matchMedia('(max-width: 48rem)').matches ? 'list' : 'plan'));
  const [modal, setModal] = useState(null);
  const data = seating.data;
  const reload = () => seating.reload();

  const actions = {
    // Сервер перевіряє обмеження (2.9); у разі відмови гість лишається на місці
    // Діти гостя пересідають між дитячими столами окремо від нього
    moveGuest: (guest, tableId) => run(async () => {
      await api.patch(`/guests/${guest.kids ? guest.guestId : guest.id}`, guest.kids ? { kidsTableId: tableId } : { tableId });
      await reload();
    }),
    addKidsTable: (capacity) => run(async () => seating.setData(await api.post(`${base}/tables`, { shape: 'round', capacity, forKids: true }))),
    reorder: (tableId, guestIds) => run(async () => { await api.post(`/tables/${tableId}/order`, { guestIds }); await reload(); }),
    addTable: ({ shape, capacity, posX, posY, rotation }) =>
      run(async () => seating.setData(await api.post(`${base}/tables`, { shape, capacity, posX, posY, rotation }))),
    // Стіл одразу показуємо на новому місці, а після помилки повертаємо назад
    changeTable: (id, patch) => run(async () => {
      seating.setData({ ...data, tables: data.tables.map((t) => (t.id === id && patch.capacity === undefined ? { ...t, ...patch } : t)) });
      try { await api.patch(`/tables/${id}`, patch); } finally { await reload(); }
    }),
    saveLayout: (tables) => run(async () => seating.setData(await api.post(`${base}/tables/layout`, {
      tables: tables.map(({ id, posX, posY, rotation }) => ({ id, posX, posY, rotation })),
    }))),
    resizeHall: (size) => run(async () => { await api.patch(base, size); await reload(); }),
    askDelete: (table) => setModal({ type: 'delete', table }),
  };
  const auto = async () => seating.setData(await api.post(`${base}/seating/auto`));
  const seatedAny = data?.tables.some((t) => t.shape !== 'head' && t.guests.length > 0);
  const View = view === 'plan' ? HallPlan : SeatingList;

  return (
    <div className="seating-page">
      <PageHead title="Розсадка" text="Розставте столи в залі та перетягніть гостей на місця">
        <button className="btn primary" disabled={busy} onClick={() => (seatedAny ? setModal({ type: 'auto' }) : run(auto))}>Розсадити автоматично</button>
      </PageHead>
      <ErrorNote>{error}</ErrorNote>
      <Loaded from={seating}>
        {(s) => (
          <>
            <div className="seating-bar">
              <div className="tabs" role="group" aria-label="Вигляд розсадки">
                {[['plan', 'План залу'], ['list', 'Список столів']].map(([k, name]) => <button key={k} aria-pressed={view === k} onClick={() => setView(k)}>{name}</button>)}
              </div>
              <p className="quiet">
                Місць: {s.tables.reduce((n, t) => n + t.capacity, 0)}, зайнято: {s.tables.reduce((n, t) => n + t.capacity - t.free, 0)}.
                {' '}<span title="Формула (2.10): пари гостей однієї групи за спільним столом">Якість розсадки Q = {s.quality}</span>
              </p>
            </div>
            <KidsNote kids={s.kids} busy={busy} onAdd={actions.addKidsTable} settings={`${base}/settings`} />
            <View data={s} busy={busy} actions={actions} />
          </>
        )}
      </Loaded>
      {modal?.type === 'delete' && (
        <ConfirmModal title={`Видалити стіл ${modal.table.number}?`} text="Гості за цим столом повернуться до нерозсаджених."
          onConfirm={async () => { await api.delete(`/tables/${modal.table.id}`); await reload(); }} onClose={() => setModal(null)} />
      )}
      {modal?.type === 'auto' && (
        <ConfirmModal title="Розсадити заново?" text="Поточну розсадку буде замінено. Гості за президіумом і розташування столів не зміняться." submit="Розсадити"
          onConfirm={auto} onClose={() => setModal(null)} />
      )}
    </div>
  );
}
