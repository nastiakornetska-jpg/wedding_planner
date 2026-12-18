import { useState } from 'react';
import { api } from '../api.js';
import { useLoad } from '../hooks.js';
import { money } from '../format.js';
import { MoneyFields } from '../components/MoneyFields.jsx';
import { ConfirmModal, Empty, Field, FormModal, Loaded, PageHead, number, numberOrNull, orNull, str } from '../components/ui.jsx';

export default function AdminVendors() {
  const vendors = useLoad('/admin/vendors');
  const categories = useLoad('/admin/categories');
  const cities = useLoad('/cities');
  const [filter, setFilter] = useState({ text: '', category: '' });
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const save = async (f) => {
    const body = {
      name: str(f, 'name'), categoryId: Number(str(f, 'categoryId')), city: str(f, 'city'),
      priceFrom: number(f, 'priceFrom'), currency: str(f, 'currency'), rating: number(f, 'rating'), reviewsCount: number(f, 'reviewsCount'),
      phone: orNull(f, 'phone'), website: orNull(f, 'website'),
      latitude: numberOrNull(f, 'latitude'), longitude: numberOrNull(f, 'longitude'),
      busyDates: str(f, 'busyDates').split(/[\s,;]+/).filter(Boolean),
    };
    if (editing.id && body.city !== editing.city && body.latitude === editing.latitude && body.longitude === editing.longitude) {
      body.latitude = null;
      body.longitude = null;
    }
    if (editing.id) await api.patch(`/admin/vendors/${editing.id}`, body);
    else await api.post('/admin/vendors', body);
    await vendors.reload();
  };
  const v = editing;
  return (
    <>
      <PageHead title="Каталог підрядників"><button className="btn primary" onClick={() => setEditing({})}>Додати підрядника</button></PageHead>
      <div className="filters">
        <input type="search" aria-label="Пошук за назвою або містом" placeholder="Назва або місто" value={filter.text} onChange={(e) => setFilter({ ...filter, text: e.target.value })} />
        <select aria-label="Категорія" value={filter.category} onChange={(e) => setFilter({ ...filter, category: e.target.value })}>
          <option value="">Усі категорії</option>{categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <Loaded from={vendors}>
        {(all) => {
          const text = filter.text.trim().toLowerCase();
          const list = all.filter((x) => (!filter.category || x.categoryId === Number(filter.category)) && `${x.name} ${x.city}`.toLowerCase().includes(text));
          return list.length === 0 ? <Empty>Нічого не знайдено.</Empty> : (
            <div className="table-wrap">
              <table className="stack">
                <thead><tr><th>Назва</th><th>Категорія</th><th>Місто</th><th className="num">Ціна від</th><th className="num">Рейтинг</th><th className="num">Відгуки</th><th className="num">Зайняті дати</th><th><span className="sr">Дії</span></th></tr></thead>
                <tbody>
                  {list.map((x) => (
                    <tr key={x.id}>
                      <th scope="row">{x.name}</th><td data-label="Категорія">{x.category}</td><td data-label="Місто">{x.city}</td>
                      <td data-label="Ціна від" className="num">{money(x.priceFrom, x.currency)}</td><td data-label="Рейтинг" className="num">{x.rating.toLocaleString('uk-UA', { minimumFractionDigits: 1 })}</td>
                      <td data-label="Відгуки" className="num">{x.reviewsCount}</td><td data-label="Зайняті дати" className="num">{x.busyDates.length}</td>
                      <td className="row-actions"><button className="link" onClick={() => setEditing(x)}>Змінити</button><button className="link danger" onClick={() => setDeleting(x)}>Видалити</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }}
      </Loaded>
      {v && (
        <FormModal title={v.id ? 'Підрядник' : 'Новий підрядник'} onSubmit={save} onClose={() => setEditing(null)}>
          <Field label="Назва" wide><input name="name" required maxLength="150" defaultValue={v.name} /></Field>
          <Field label="Категорія"><select name="categoryId" defaultValue={v.categoryId}>{categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field label="Місто"><input name="city" list="cities" required maxLength="80" defaultValue={v.city} /></Field>
          <datalist id="cities">{cities.data?.map((c) => <option key={c} value={c} />)}</datalist>
          <MoneyFields label="Ціна від" amountName="priceFrom" amount={v.priceFrom} currency={v.currency} withRate={false} />
          <Field label="Рейтинг"><input name="rating" type="number" min="0" max="5" step="0.1" required defaultValue={v.rating} /></Field>
          <Field label="Кількість відгуків"><input name="reviewsCount" type="number" min="0" required defaultValue={v.reviewsCount ?? 0} /></Field>
          <Field label="Телефон"><input name="phone" type="tel" maxLength="20" defaultValue={v.phone ?? ''} /></Field>
          <Field label="Сайт" wide><input name="website" type="url" maxLength="200" placeholder="https://" defaultValue={v.website ?? ''} /></Field>
          <Field label="Широта" hint="Порожньо: координати міста"><input name="latitude" type="number" step="any" min="-90" max="90" defaultValue={v.latitude ?? ''} /></Field>
          <Field label="Довгота"><input name="longitude" type="number" step="any" min="-180" max="180" defaultValue={v.longitude ?? ''} /></Field>
          <Field label="Зайняті дати" hint="У форматі РРРР-ММ-ДД, через кому або з нового рядка" wide><textarea name="busyDates" rows="3" defaultValue={v.busyDates?.join('\n')} /></Field>
        </FormModal>
      )}
      {deleting && (
        <ConfirmModal title="Видалити підрядника?" text={`«${deleting.name}» зникне з каталогу. Підрядника з бронюваннями видалити не можна.`}
          onConfirm={async () => { await api.delete(`/admin/vendors/${deleting.id}`); await vendors.reload(); }} onClose={() => setDeleting(null)} />
      )}
    </>
  );
}
