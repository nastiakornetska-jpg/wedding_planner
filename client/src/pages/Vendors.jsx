import { useState } from 'react';
import { api } from '../api.js';
import { useAction, useLoad } from '../hooks.js';
import { BOOKING, BOOKING_TONE, longDate, money, plural } from '../format.js';
import { Badge, ConfirmModal, Empty, ErrorNote, Field, FormModal, Loaded, PageHead, number, orNull, str } from '../components/ui.jsx';
import { MoneyFields } from '../components/MoneyFields.jsx';
import { useWedding } from '../components/Layout.jsx';

const CRITERIA = [['price', 'Ціна'], ['rating', 'Рейтинг'], ['reviews', 'Відгуки'], ['distance', 'Відстань']];
const DEFAULTS = { price: 35, rating: 35, reviews: 10, distance: 20 };
/** Свій підрядник пари: додати або змінити. */
function OwnVendorForm({ vendor, categories, categoryId, base, onSaved, onClose }) {
  const isNew = !vendor.id;
  return (
    <FormModal title={isNew ? 'Свій підрядник' : `Змінити: ${vendor.name}`} submit={isNew ? 'Додати' : 'Зберегти'} onClose={onClose}
      onSubmit={async (f) => {
        const body = {
          name: str(f, 'name'), categoryId: Number(str(f, 'categoryId')), city: orNull(f, 'city'),
          priceFrom: number(f, 'priceFrom'), currency: str(f, 'currency'), phone: orNull(f, 'phone'), website: orNull(f, 'website'),
        };
        if (isNew) await api.post(`${base}/own-vendors`, { ...body, book: f.has('book') });
        else await api.patch(`${base}/own-vendors/${vendor.id}`, body);
        await onSaved(body.categoryId);
      }}>
      {isNew && <p className="wide quiet">Підрядник, якого немає в каталозі: знайомий фотограф, ведучий за рекомендацією тощо. Його бачите лише ви та співорганізатори.</p>}
      <Field label="Назва або ім'я" wide><input name="name" required maxLength="150" defaultValue={vendor.name} /></Field>
      <Field label="Категорія">
        <select name="categoryId" defaultValue={vendor.categoryId ?? categoryId}>{categories.map((i) => <option key={i.categoryId} value={i.categoryId}>{i.name}</option>)}</select>
      </Field>
      <Field label="Місто"><input name="city" maxLength="80" defaultValue={vendor.city} /></Field>
      <MoneyFields label="Ціна" amountName="priceFrom" amount={vendor.priceFrom} currency={vendor.currency} withRate={false} />
      <Field label="Телефон"><input name="phone" type="tel" maxLength="20" defaultValue={vendor.phone ?? ''} /></Field>
      <Field label="Сайт або сторінка" wide><input name="website" type="url" maxLength="200" placeholder="https://" defaultValue={vendor.website ?? ''} /></Field>
      {isNew && <label className="check wide"><input type="checkbox" name="book" defaultChecked />Одразу забронювати за цією ціною</label>}
    </FormModal>
  );
}

const dec = (n, digits) => n.toLocaleString('uk-UA', { minimumFractionDigits: digits, maximumFractionDigits: digits });

export default function Vendors() {
  const { wedding, base } = useWedding();
  const budget = useLoad(`${base}/budget`);
  const bookings = useLoad(`${base}/bookings`);
  const [chosen, setChosen] = useState(null);
  const [weights, setWeights] = useState(DEFAULTS); // положення повзунків
  const [applied, setApplied] = useState(DEFAULTS); // надіслані на сервер
  const [withinPlan, setWithinPlan] = useState(false);
  const [booking, setBooking] = useState(null);
  const [own, setOwn] = useState(null); // форма свого підрядника
  const [removing, setRemoving] = useState(null);
  const { run, busy, error } = useAction();

  const category = chosen ?? budget.data?.items[1]?.categoryId ?? budget.data?.items[0]?.categoryId;
  const query = new URLSearchParams({ category, weights: CRITERIA.map(([k]) => applied[k]).join(','), ...(withinPlan && { withinPlan: '1' }) });
  const vendors = useLoad(category ? `${base}/vendors?${query}` : null);
  const sum = CRITERIA.reduce((s, [k]) => s + weights[k], 0);
  const active = new Map(bookings.data?.filter((b) => b.status !== 'cancelled').map((b) => [b.vendorId, b]));
  const setStatus = (b, status) => run(async () => { await api.patch(`${base}/bookings/${b.id}`, { status }); await bookings.reload(); });

  return (
    <>
      <PageHead title="Підрядники" text={`Показано лише тих, хто вільний ${longDate(wedding.date)}`}>
        <button className="btn" onClick={() => setOwn({ name: '', city: wedding.city ?? '', currency: 'UAH' })}>Додати свого підрядника</button>
      </PageHead>
      <ErrorNote>{error}</ErrorNote>
      <Loaded from={budget}>
        {(b) => (
          <div className="vendors">
            <aside>
              <Field label="Категорія"><select value={category} onChange={(e) => setChosen(Number(e.target.value))}>{b.items.map((i) => <option key={i.categoryId} value={i.categoryId}>{i.name}</option>)}</select></Field>
              <fieldset>
                <legend>Що важливіше</legend>
                {CRITERIA.map(([key, name]) => (
                  <label key={key} className="slider">
                    <span>{name}<b>{sum ? Math.round((weights[key] / sum) * 100) : 25}%</b></span>
                    <input type="range" min="0" max="100" value={weights[key]}
                      onChange={(e) => setWeights({ ...weights, [key]: Number(e.target.value) })}
                      onPointerUp={() => setApplied(weights)} onKeyUp={() => setApplied(weights)} onBlur={() => setApplied(weights)} />
                  </label>
                ))}
                <button className="link" onClick={() => { setWeights(DEFAULTS); setApplied(DEFAULTS); }}>Початкові ваги</button>
              </fieldset>
              <label className="check"><input type="checkbox" checked={withinPlan} onChange={(e) => setWithinPlan(e.target.checked)} />
                У межах плану{vendors.data && vendors.data.plan !== null && ` (${money(vendors.data.plan)})`}</label>
            </aside>
            <section>
              <Loaded from={vendors}>
                {(v) => (
                  <>
                    {v.own.length > 0 && (
                      <>
                        <h2>Ваші підрядники</h2>
                        <ul className="rows own-vendors">
                          {v.own.map((x) => (
                            <li key={x.id}>
                              <span>{x.name}<small>{[x.city, `${money(x.priceFrom, x.currency)}`, x.phone].filter(Boolean).join(' · ')}</small></span>
                              <span className="right">
                                {active.has(x.id)
                                  ? <Badge tone={BOOKING_TONE[active.get(x.id).status]}>{BOOKING[active.get(x.id).status]}</Badge>
                                  : <button className="link" onClick={() => setBooking(x)}>Забронювати</button>}
                                <button className="link" onClick={() => setOwn(x)}>Змінити</button>
                                <button className="link danger" onClick={() => setRemoving(x)}>Видалити</button>
                              </span>
                            </li>
                          ))}
                        </ul>
                        <h2>Каталог</h2>
                      </>
                    )}
                    {v.vendors.length === 0 ? <Empty>Вільних підрядників у цій категорії немає.</Empty> : (
                      <ol className="ranking">
                        {v.vendors.map((x, i) => (
                          <li key={x.id} className={i === 0 ? 'best' : ''}>
                            <div className="place">{i + 1}</div>
                            <div className="info">
                              <h2>{x.name}</h2>
                              <p>{x.city}{x.distance >= 1 && `, ${Math.round(x.distance)} км`} · рейтинг {dec(x.rating, 1)} · {plural(x.reviews, 'відгук', 'відгуки', 'відгуків')}</p>
                              <ul className="criteria" aria-label="Оцінки за критеріями">
                                {CRITERIA.map(([k, name]) => <li key={k}><span>{name}</span><i><u style={{ width: `${x.scores[k] * 100}%` }} /></i><b>{dec(x.scores[k], 2)}</b></li>)}
                              </ul>
                            </div>
                            <div className="deal">
                              <span className="score">{dec(x.score, 3)}<small>оцінка</small></span>
                              <b>від {money(x.priceFrom, x.currency)}</b>
                              {x.currency !== 'UAH' && <small>{x.price === null ? 'курс НБУ недоступний' : `≈ ${money(Math.round(x.price), 'UAH')}`}</small>}
                              {active.has(x.id)
                                ? <Badge tone={BOOKING_TONE[active.get(x.id).status]}>{BOOKING[active.get(x.id).status]}</Badge>
                                : <button className="btn" aria-label={`Забронювати: ${x.name}`} onClick={() => setBooking(x)}>Забронювати</button>}
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                    {v.hidden > 0 && <p className="quiet hidden-note">Приховано варіантів: {v.hidden} (зайняті на цю дату{withinPlan && ' або дорожчі за план'}).</p>}
                  </>
                )}
              </Loaded>
              <h2>Мої бронювання</h2>
              <Loaded from={bookings}>
                {(list) => list.length === 0 ? <Empty>Бронювань ще немає.</Empty> : (
                  <ul className="rows">
                    {list.map((x) => (
                      <li key={x.id}>
                        <span>{x.vendor}<small>{[x.category, money(x.price, x.currency), x.phone].filter(Boolean).join(' · ')}</small></span>
                        <span className="right">
                          <Badge tone={BOOKING_TONE[x.status]}>{BOOKING[x.status]}</Badge>
                          {x.status === 'pending' && <button className="link" disabled={busy} onClick={() => setStatus(x, 'confirmed')}>Підтвердити</button>}
                          {x.status !== 'cancelled' && <button className="link danger" disabled={busy} onClick={() => setStatus(x, 'cancelled')}>Скасувати</button>}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Loaded>
            </section>
          </div>
        )}
      </Loaded>
      {own && (
        <OwnVendorForm vendor={own} categories={budget.data?.items ?? []} categoryId={category} base={base} onClose={() => setOwn(null)}
          onSaved={async (cat) => { if (cat !== category) setChosen(cat); else await vendors.reload(); await bookings.reload(); }} />
      )}
      {removing && (
        <ConfirmModal title={`Видалити: ${removing.name}?`} text="Підрядника буде прибрано з вашого списку. Записані витрати залишаться."
          onClose={() => setRemoving(null)}
          onConfirm={async () => { await api.delete(`${base}/own-vendors/${removing.id}`); await vendors.reload(); await bookings.reload(); }} />
      )}
      {booking && (
        <FormModal title={`Забронювати: ${booking.name}`} submit="Забронювати" onClose={() => setBooking(null)}
          onSubmit={async (f) => { await api.post(`${base}/bookings`, { vendorId: booking.id, price: number(f, 'price'), currency: str(f, 'currency') }); await bookings.reload(); }}>
          <p className="wide">Дата: {longDate(wedding.date)}. Позначте бронювання підтвердженим, коли підрядник погодиться.</p>
          <div className="wide"><MoneyFields label="Домовлена ціна" amountName="price" amount={booking.priceFrom} currency={booking.currency} withRate={false} /></div>
        </FormModal>
      )}
    </>
  );
}
