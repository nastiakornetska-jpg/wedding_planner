import { useState } from 'react';
import { api } from '../api.js';
import { useAction, useLoad } from '../hooks.js';
import { BUDGET_STATE, BUDGET_TONE, CURRENCY, money, plural } from '../format.js';
import { Badge, Bar, Empty, ErrorNote, Field, FormModal, Loaded, Modal, PageHead, str } from '../components/ui.jsx';
import { MoneyFields, readMoney } from '../components/MoneyFields.jsx';
import { useWedding } from '../components/Layout.jsx';

const percent = (w) => `${(w * 100).toLocaleString('uk-UA', { maximumFractionDigits: 1 })}%`;

const typical = (items) => {
  const sum = items.reduce((s, i) => s + i.typicalWeight, 0) || 1;
  return items.map((i) => (i.typicalWeight / sum) * 100);
};
const tenth = (n) => Math.round(n * 10) / 10;

/** Нова витрата. Вибір підрядника підставляє домовлену суму, валюту, категорію й назву. */
function ExpenseForm({ budget: b, base, bookings, expenses, onSaved, onClose }) {
  const active = bookings.filter((x) => x.status !== 'cancelled');
  const [vendorId, setVendorId] = useState('');
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState(String(b.items[0]?.categoryId ?? ''));
  const deal = active.find((x) => String(x.vendorId) === vendorId);
  // Уже внесені суми цьому підряднику в тій самій валюті (наприклад, завдаток)
  const paid = deal ? expenses.filter((e) => e.vendorId === deal.vendorId && e.currency === deal.currency).reduce((s, e) => s + e.amount, 0) : 0;
  const left = deal ? Math.max(Math.round((deal.price - paid) * 100) / 100, 0) : null;
  const pick = (id) => {
    const next = active.find((x) => String(x.vendorId) === id);
    const auto = (x) => x && `${x.category}: ${x.vendor}`;
    if (!title || title === auto(deal)) setTitle(auto(next) ?? '');
    if (next && b.items.some((i) => i.categoryId === next.categoryId)) setCategoryId(String(next.categoryId));
    setVendorId(id);
  };
  return (
    <FormModal title="Нова витрата" submit="Додати" onClose={onClose}
      onSubmit={async (f) => {
        await api.post(`${base}/expenses`, {
          title: str(f, 'title'), ...readMoney(f), categoryId: Number(str(f, 'categoryId')),
          vendorId: Number(str(f, 'vendorId')) || null, isPaid: f.has('isPaid'),
        });
        await onSaved();
      }}>
      <Field label="Підрядник" wide
        hint={deal && (left === 0 ? `Домовлено ${money(deal.price, deal.currency)}, уже внесено повністю` : paid > 0 ? `Домовлено ${money(deal.price, deal.currency)}, уже внесено ${money(paid, deal.currency)}` : `Домовлена ціна: ${money(deal.price, deal.currency)}`)}>
        <select name="vendorId" value={vendorId} onChange={(e) => pick(e.target.value)}>
          <option value="">Не вказано</option>
          {active.map((x) => <option key={x.id} value={x.vendorId}>{x.vendor}</option>)}
        </select>
      </Field>
      <Field label="На що" wide><input name="title" required maxLength="150" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      {/* key перестворює поля суми, щоб підставити ціну обраного підрядника */}
      <MoneyFields key={vendorId} label="Сума" amount={left > 0 ? left : undefined} currency={deal?.currency ?? b.currency} budget={b} />
      <Field label="Категорія">
        <select name="categoryId" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          {b.items.map((i) => <option key={i.categoryId} value={i.categoryId}>{i.name}</option>)}
        </select>
      </Field>
      <label className="check wide"><input type="checkbox" name="isPaid" />Уже оплачено</label>
    </FormModal>
  );
}

/** Частки категорій саме для цього весілля. */
function Weights({ budget: b, focus, base, onSaved, onClose }) {
  const [values, setValues] = useState(() => b.items.map((i) => String(tenth(i.weight * 100))));
  const { run, busy, error } = useAction();
  const numbers = values.map((v) => Math.max(0, Number(v) || 0));
  const sum = tenth(numbers.reduce((s, v) => s + v, 0));
  const exact = Math.abs(sum - 100) < 0.05;
  const save = async (e) => {
    e.preventDefault();
    // Незмінені частки надсилаємо точними, без округлення до десятих
    const weights = b.items.map((i, k) => ({ id: i.id, weight: values[k] === String(tenth(i.weight * 100)) ? i.weight * 100 : numbers[k] }));
    if (await run(async () => onSaved(await api.put(`${base}/budget/weights`, { weights })))) onClose();
  };
  return (
    <Modal title="На що піде ваш бюджет" onClose={onClose}>
      <p>Вкажіть, яку частину бюджету виділяєте на кожну категорію. Для непотрібної поставте 0. Зміни стосуються лише вашого весілля.</p>
      <form onSubmit={save}>
        <ul className="rows weights">
          {b.items.map((i, k) => (
            <li key={i.id}>
              <label htmlFor={`w${i.id}`}>{i.name}</label>
              <span className="right">
                <span className="quiet">{money(Math.round(sum ? (b.total * numbers[k]) / sum : 0), b.currency)}</span>
                <span className="percent"><input id={`w${i.id}`} type="number" inputMode="decimal" min="0" max="100" step="0.1" required autoFocus={i.id === focus}
                  value={values[k]} onFocus={(e) => e.target.select()} onChange={(e) => setValues(values.map((v, n) => (n === k ? e.target.value : v)))} />%</span>
              </span>
            </li>
          ))}
        </ul>
        <p className={exact ? 'total' : 'total bad-text'} role="status">
          Разом {sum.toLocaleString('uk-UA')}%{!exact && sum > 0 && '. Під час збереження частки пропорційно зміняться, щоб разом було 100%'}
        </p>
        <ErrorNote>{error}</ErrorNote>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={() => setValues(typical(b.items).map((v) => String(tenth(v))))}>Типові частки</button>
          <button type="button" className="btn" onClick={onClose}>Скасувати</button>
          <button className="btn primary" disabled={busy || sum === 0}>Зберегти</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Budget() {
  const { base } = useWedding();
  const budget = useLoad(`${base}/budget`);
  const expenses = useLoad(`${base}/expenses`);
  const bookings = useLoad(`${base}/bookings`);
  const [modal, setModal] = useState(null);
  const { run, busy, error } = useAction();
  const close = () => setModal(null);
  const refresh = () => Promise.all([budget.reload(), expenses.reload()]);

  return (
    <>
      <PageHead title="Бюджет"><button className="btn primary" onClick={() => setModal({ type: 'expense' })}>Додати витрату</button></PageHead>
      <ErrorNote>{error}</ErrorNote>
      <Loaded from={budget}>
        {(b) => (
          <>
            <dl className="figures">
              <div><dt>Бюджет</dt><dd><b>{money(b.total, b.currency)}</b></dd></div>
              <div><dt>Витрати</dt><dd><b>{money(b.spent, b.currency)}</b><p>з них оплачено {money(b.paid, b.currency)}</p></dd></div>
              {b.unpaid.length > 0 && <div><dt>До сплати</dt><dd>{b.unpaid.map((u) => <b key={u.currency}>{money(u.amount, u.currency)}</b>)}</dd></div>}
              <div><dt>Залишок</dt><dd><b className={b.left < 0 ? 'bad-text' : ''}>{money(b.left, b.currency)}</b></dd></div>
              {b.catering.expected !== null && (
                <div><dt>Очікуваний кейтеринг</dt><dd><b>{money(b.catering.expected, b.currency)}</b><p>{plural(b.catering.persons, 'особа', 'особи', 'осіб')} × {money(b.catering.pricePerGuest, b.currency)}</p></dd></div>
              )}
            </dl>
            {b.currency !== 'UAH' && <p className="quiet">Бюджет ведеться у валюті «{CURRENCY[b.currency].name}», курс {String(b.rate).replace('.', ',')} грн.</p>}
            <section>
              <div className="section-head"><h2>Категорії</h2><button className="btn" onClick={() => setModal({ type: 'weights' })}>Змінити частки</button></div>
              <p className="quiet">Закрийте категорію, коли її суму остаточно відомо. Різниця між планом і фактом розподілиться між відкритими категоріями.</p>
              <div className="table-wrap">
                <table className="stack">
                  <thead><tr><th>Категорія</th><th className="num">Частка</th><th className="num">План</th><th className="num">Факт</th><th>Використано</th><th>Стан</th><th><span className="sr">Дії</span></th></tr></thead>
                  <tbody>
                    {b.items.map((i) => (
                      <tr key={i.id}>
                        <th scope="row">{i.name}</th>
                        <td data-label="Частка" className="num"><button className="link" aria-label={`${percent(i.weight)}, змінити частку: ${i.name}`} onClick={() => setModal({ type: 'weights', id: i.id })}>{percent(i.weight)}</button></td>
                        <td data-label="План" className="num">{money(i.plan, b.currency)}</td>
                        <td data-label="Факт" className="num">{money(i.fact, b.currency)}</td>
                        <td data-label="Використано" className="bar-cell"><Bar value={i.plan ? i.fact / i.plan : i.fact ? 1 : 0} tone={i.isClosed ? 'muted' : BUDGET_TONE[i.state]} label={`Використано ${i.plan ? Math.round((i.fact / i.plan) * 100) : 0}%`} /></td>
                        <td data-label="Стан">{i.isClosed ? <Badge>закрито</Badge> : <Badge tone={BUDGET_TONE[i.state]}>{BUDGET_STATE[i.state]}</Badge>}</td>
                        <td className="row-actions">
                          <button className="link" disabled={busy} onClick={() => run(async () => budget.setData(await api.patch(`/budget-items/${i.id}`, { isClosed: !i.isClosed })))}>{i.isClosed ? 'Відкрити' : 'Закрити'}</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <section>
              <h2>Витрати</h2>
              <Loaded from={expenses}>
                {(list) => list.length === 0 ? <Empty>Витрат ще немає.</Empty> : (
                  <ul className="rows">
                    {list.map((e) => (
                      <li key={e.id}>
                        <span>{e.title}<small>{[e.category, e.vendor].filter(Boolean).join(' · ')}</small></span>
                        <span className="right">
                          <b className="sum">{money(e.amount, e.currency)}{e.currency !== budget.data?.currency && e.currency !== 'UAH' && <small>курс {String(e.rate).replace('.', ',')}</small>}</b>
                          <label className="check"><input type="checkbox" checked={e.isPaid} disabled={busy} onChange={() => run(async () => { await api.patch(`/expenses/${e.id}`, { isPaid: !e.isPaid }); await refresh(); })} />оплачено</label>
                          <button className="link danger" disabled={busy} aria-label={`Видалити витрату: ${e.title}`} onClick={() => run(async () => { await api.delete(`/expenses/${e.id}`); await refresh(); })}>Видалити</button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Loaded>
            </section>
            {modal?.type === 'expense' && (
              <ExpenseForm budget={b} base={base} bookings={bookings.data ?? []} expenses={expenses.data ?? []} onSaved={refresh} onClose={close} />
            )}
            {modal?.type === 'weights' && <Weights budget={b} focus={modal.id} base={base} onSaved={budget.setData} onClose={close} />}
          </>
        )}
      </Loaded>
    </>
  );
}
