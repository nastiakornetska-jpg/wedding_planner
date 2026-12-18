import { useState } from 'react';
import { api } from '../api.js';
import { useAction, useLoad } from '../hooks.js';
import { guestStatus, longDate, plural, RSVP } from '../format.js';
import { Badge, ConfirmModal, Empty, ErrorNote, Field, FormModal, Loaded, Modal, PageHead, orNull, str } from '../components/ui.jsx';
import { Share } from '../components/Share.jsx';
import { useWedding } from '../components/Layout.jsx';
import { ChildrenFields, kidsText, readChildAges } from '../components/ChildrenFields.jsx';

function GuestForm({ guest, groups, base, onSaved, onClose }) {
  const [newGroup, setNewGroup] = useState(false);
  const save = async (f) => {
    let groupId = Number(str(f, 'groupId')) || null;
    if (newGroup) groupId = (await api.post(`${base}/groups`, { name: str(f, 'groupName') })).id;
    const body = {
      fullName: str(f, 'fullName'), groupId, phone: orNull(f, 'phone'), email: orNull(f, 'email'),
      plusOnes: Number(str(f, 'plusOnes')), diet: orNull(f, 'diet'), rsvpStatus: str(f, 'rsvpStatus'), childAges: readChildAges(f),
    };
    if (guest) await api.patch(`/guests/${guest.id}`, body);
    else await api.post(`${base}/guests`, body);
    onSaved();
  };
  return (
    <FormModal title={guest ? 'Гість' : 'Новий гість'} submit={guest ? 'Зберегти' : 'Додати'} onSubmit={save} onClose={onClose}>
      <Field label="Прізвище та ім'я" wide><input name="fullName" required maxLength="150" defaultValue={guest?.fullName} /></Field>
      {newGroup
        ? <Field label="Назва нової групи"><input name="groupName" required maxLength="80" autoFocus /></Field>
        : (
          <Field label="Група">
            <select name="groupId" defaultValue={guest?.groupId ?? ''} onChange={(e) => e.target.value === 'new' && setNewGroup(true)}>
              <option value="">Без групи</option>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              <option value="new">Створити нову…</option>
            </select>
          </Field>
        )}
      <Field label="Відповідь">
        <select name="rsvpStatus" defaultValue={guest?.rsvpStatus ?? 'pending'}>{Object.entries(RSVP).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </Field>
      <Field label="Телефон"><input name="phone" type="tel" maxLength="20" defaultValue={guest?.phone ?? ''} /></Field>
      <Field label="E-mail"><input name="email" type="email" maxLength="120" defaultValue={guest?.email ?? ''} /></Field>
      <Field label="Дорослі супутники"><input name="plusOnes" type="number" min="0" max="5" required defaultValue={guest?.plusOnes ?? 0} /></Field>
      <ChildrenFields ages={guest?.childAges ?? []} question="Діти" />
      <Field label="Харчові обмеження" wide><textarea name="diet" rows="2" maxLength="500" defaultValue={guest?.diet ?? ''} /></Field>
    </FormModal>
  );
}

/** Підсумок у людях: кожен запис разом із супутниками й дітьми. */
function GuestTotals({ list }) {
  const people = (rows) => rows.reduce((s, g) => s + 1 + g.plusOnes + g.childAges.length, 0);
  const kids = list.filter((g) => g.rsvpStatus === 'accepted').reduce((s, g) => s + g.childAges.length, 0);
  const parts = [
    ['прийдуть', list.filter((g) => g.rsvpStatus === 'accepted')],
    ['чекаємо відповіді', list.filter((g) => g.rsvpStatus === 'pending' && g.invited)],
    ['ще не запрошено', list.filter((g) => g.rsvpStatus === 'pending' && !g.invited)],
    ['не прийдуть', list.filter((g) => g.rsvpStatus === 'declined')],
  ].filter(([, rows]) => rows.length);
  return (
    <p className="quiet totals">
      Усього {plural(people(list), 'особа', 'особи', 'осіб')} у {plural(list.length, 'записі', 'записах', 'записах')}
      {parts.map(([label, rows]) => <span key={label}> · {label}: <b>{people(rows)}</b>{label === 'прийдуть' && kids > 0 && ` (з них дітей: ${kids})`}</span>)}
    </p>
  );
}

function Conflicts({ base, onClose }) {
  const conflicts = useLoad(`${base}/conflicts`);
  const guests = useLoad(`${base}/guests`);
  const { run, busy, error } = useAction();
  const add = (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    run(async () => {
      await api.post(`${base}/conflicts`, { guestAId: Number(f.get('a')), guestBId: Number(f.get('b')) });
      await conflicts.reload();
      e.target.reset();
    });
  };
  const options = <><option value="">Оберіть гостя</option>{guests.data?.map((g) => <option key={g.id} value={g.id}>{g.fullName}</option>)}</>;
  return (
    <Modal title="Не садити разом" onClose={onClose}>
      <Loaded from={conflicts}>
        {(list) => list.length === 0 ? <Empty>Таких пар немає.</Empty> : (
          <ul className="rows">
            {list.map(({ a, b }) => (
              <li key={`${a.id}-${b.id}`}>
                <span>{a.fullName} і {b.fullName}</span>
                <button className="link" onClick={() => run(async () => { await api.delete(`${base}/conflicts/${a.id}/${b.id}`); await conflicts.reload(); })}>Прибрати</button>
              </li>
            ))}
          </ul>
        )}
      </Loaded>
      <form onSubmit={add} className="inline">
        <select name="a" required aria-label="Перший гість">{options}</select>
        <select name="b" required aria-label="Другий гість">{options}</select>
        <button className="btn primary" disabled={busy}>Додати пару</button>
      </form>
      <ErrorNote>{error}</ErrorNote>
    </Modal>
  );
}

function InviteModal({ guest, wedding, onChange, onClose }) {
  const [sent, setSent] = useState(guest.invited);
  const { run, error } = useAction();
  const mark = (invited) => run(async () => { await api.patch(`/guests/${guest.id}`, { invited }); setSent(invited); await onChange(); });
  const place = [wedding.venue, wedding.city].filter(Boolean).join(', ');
  return (
    <Modal title={`Запрошення: ${guest.fullName}`} onClose={onClose}>
      <p>Надішліть його зручним способом. Гість відкриє посилання й відповість, <b>реєструватися йому не треба</b>. Відповідь одразу з'явиться у вашому списку.</p>
      <Share path={`/rsvp/${guest.rsvpToken}`} email={guest.email} subject={`Запрошення: ${wedding.title}`} onSend={() => sent || mark(true)}
        message={(url) => `${guest.fullName}, запрошуємо вас на свято «${wedding.title}»!\n${longDate(wedding.date)}, ${place}.\n\nБудь ласка, дайте знати, чи прийдете. Реєструватися не треба, просто відкрийте посилання:\n${url}`}>
        <p>
          <a href={`/rsvp/${guest.rsvpToken}?preview`} target="_blank" rel="noreferrer">Подивитися очима гостя</a>
          <label className="check"><input type="checkbox" checked={sent} onChange={() => mark(!sent)} />Запрошення надіслано</label>
        </p>
      </Share>
      <ErrorNote>{error}</ErrorNote>
    </Modal>
  );
}

export default function Guests() {
  const { base, wedding } = useWedding();
  const [filter, setFilter] = useState({ search: '', group: '', status: '' });
  const guests = useLoad(`${base}/guests?${new URLSearchParams(Object.entries(filter).filter(([, v]) => v))}`);
  const groups = useLoad(`${base}/groups`);
  const [modal, setModal] = useState(null);
  const close = () => setModal(null);
  const refresh = () => Promise.all([guests.reload(), groups.reload()]);
  const set = (key) => (e) => setFilter({ ...filter, [key]: e.target.value });
  const filtered = Object.values(filter).some(Boolean);

  return (
    <>
      <PageHead title="Гості" text="Гості не реєструються: кожен отримує особисте посилання й відповідає за ним.">
        <button className="btn" onClick={() => setModal({ type: 'conflicts' })}>Не садити разом</button>
        <button className="btn primary" onClick={() => setModal({ type: 'form' })}>Додати гостя</button>
      </PageHead>
      <div className="filters">
        <input type="search" placeholder="Пошук за ім'ям" aria-label="Пошук за ім'ям" value={filter.search} onChange={set('search')} />
        <select aria-label="Група" value={filter.group} onChange={set('group')}>
          <option value="">Усі групи</option>{groups.data?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <select aria-label="Відповідь" value={filter.status} onChange={set('status')}>
          <option value="">Усі відповіді</option><option value="new">не запрошено</option>{Object.entries(RSVP).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      <Loaded from={guests}>
        {(list) => list.length === 0
          ? <Empty>{filtered ? 'За цими умовами нікого не знайдено.' : 'Список порожній. Додайте першого гостя.'}</Empty>
          : (
            <>
              <GuestTotals list={list} />
              <div className="table-wrap">
                <table className="stack">
                  <thead><tr><th>Гість</th><th>Група</th><th>Відповідь</th><th className="num">Супутники</th><th>Діти</th><th>Меню</th><th>Стіл</th><th><span className="sr">Дії</span></th></tr></thead>
                  <tbody>
                    {list.map((g) => (
                      <tr key={g.id}>
                        <th scope="row">{g.fullName}</th>
                        <td data-label="Група">{g.group ?? '—'}</td>
                        <td data-label="Відповідь"><Badge tone={guestStatus(g)[1]}>{guestStatus(g)[0]}</Badge></td>
                        <td data-label="Супутники" className="num">{g.plusOnes}</td>
                        <td data-label="Діти">{kidsText(g.childAges) || '—'}</td>
                        <td data-label="Меню">{g.diet ?? '—'}</td>
                        <td data-label="Стіл">{g.table ?? '—'}</td>
                        <td className="row-actions">
                          <button className="link" aria-label={`${g.invited ? 'Запрошення' : 'Запросити'}: ${g.fullName}`} onClick={() => setModal({ type: 'invite', guest: g })}>{g.invited ? 'Запрошення' : 'Запросити'}</button>
                          <button className="link" onClick={() => setModal({ type: 'form', guest: g })}>Змінити</button>
                          <button className="link danger" onClick={() => setModal({ type: 'delete', guest: g })}>Видалити</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
      </Loaded>
      {modal?.type === 'form' && <GuestForm guest={modal.guest} groups={groups.data ?? []} base={base} onSaved={refresh} onClose={close} />}
      {modal?.type === 'invite' && <InviteModal guest={modal.guest} wedding={wedding} onChange={guests.reload} onClose={close} />}
      {modal?.type === 'conflicts' && <Conflicts base={base} onClose={close} />}
      {modal?.type === 'delete' && (
        <ConfirmModal title="Видалити гостя?" text={`${modal.guest.fullName} зникне зі списку та розсадки, а посилання перестане працювати.`}
          onConfirm={async () => { await api.delete(`/guests/${modal.guest.id}`); await refresh(); }} onClose={close} />
      )}
    </>
  );
}
