import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useAction, useLoad } from '../hooks.js';
import { longDate } from '../format.js';
import { ErrorNote, Field, Loaded, orNull } from '../components/ui.jsx';
import { ChildrenFields, ageLabel, readChildAges } from '../components/ChildrenFields.jsx';

function Invitation({ data, onAnswer, preview }) {
  const { guest, wedding } = data;
  const [status, setStatus] = useState(guest.status === 'pending' ? null : guest.status);
  const [editing, setEditing] = useState(guest.status === 'pending');
  const { run, busy, error } = useAction();
  useEffect(() => { document.title = wedding.title; }, [wedding.title]);

  const submit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    run(() => onAnswer({ status, plusOnes: Number(f.get('plusOnes') ?? 0), diet: orNull(f, 'diet'), childAges: wedding.withChildren ? readChildAges(f) : [] }));
  };
  return (
    <>
      <p className="dear">{guest.fullName}, запрошуємо вас на свято</p>
      <h1>{wedding.title}</h1>
      <p className="when">{longDate(wedding.date)}<br />{[wedding.venue, wedding.city].filter(Boolean).join(', ')}</p>
      {wedding.program && <section><h2>Програма</h2><p className="pre">{wedding.program}</p></section>}
      {wedding.dressCode && <section><h2>Дрес-код</h2><p>{wedding.dressCode}</p></section>}
      <section className="answer">
        <h2>Ваша відповідь</h2>
        {!editing ? (
          <>
            <p role="status">
              {guest.status === 'accepted'
                ? `Дякуємо! Чекаємо на вас${guest.plusOnes ? `. Супутників: ${guest.plusOnes}` : ''}${guest.childAges.length ? `. Діти: ${guest.childAges.map(ageLabel).join(', ')}` : ''}${guest.diet ? `. Побажання до меню: ${guest.diet.replace(/[.!…]+$/, '')}` : ''}.`
                : 'Дякуємо за відповідь. Шкода, що не побачимося.'}
            </p>
            <button className="btn" onClick={() => setEditing(true)}>Змінити відповідь</button>
          </>
        ) : (
          <form onSubmit={submit}>
            <div className="choice" role="radiogroup" aria-label="Чи прийдете ви?">
              {[['accepted', 'Прийду'], ['declined', 'Не прийду']].map(([value, label]) => (
                <label key={value}>
                  <input type="radio" name="status" value={value} required checked={status === value} onChange={() => setStatus(value)} />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            {status === 'accepted' && (
              <>
                <Field label={wedding.withChildren ? 'Скільки дорослих прийде з вами?' : 'Скільки людей прийде з вами?'}>
                  <select name="plusOnes" defaultValue={guest.plusOnes}>{[0, 1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select>
                </Field>
                {wedding.withChildren && <ChildrenFields ages={guest.childAges} />}
                <Field label="Харчові обмеження" hint="Наприклад: без глютену, алергія на горіхи. До 500 символів">
                  <textarea name="diet" rows="3" defaultValue={guest.diet ?? ''} maxLength="500" />
                </Field>
              </>
            )}
            <ErrorNote>{error}</ErrorNote>
            <button className="btn primary" disabled={busy || !status || preview}>Надіслати відповідь</button>
            {!wedding.withChildren && <p className="quiet">Свято для дорослих.</p>}
            <p className="quiet">Реєструватися не треба. Відповідь можна змінити за цим самим посиланням.</p>
          </form>
        )}
      </section>
    </>
  );
}

export default function Rsvp() {
  const { token } = useParams();
  const preview = useSearchParams()[0].has('preview');
  const load = useLoad(`/rsvp/${encodeURIComponent(token)}`);
  const [version, setVersion] = useState(0);
  const answer = async (body) => {
    load.setData(await api.post(`/rsvp/${encodeURIComponent(token)}`, body));
    setVersion((v) => v + 1); // показує подяку замість форми
  };
  return (
    <main className="invite">
      {preview && <p className="note warn">Так запрошення бачить гість. Це перегляд, тому відповідь тут не надсилається.</p>}
      <article>
        <Loaded from={load}>{(data) => <Invitation key={version} data={data} onAnswer={answer} preview={preview} />}</Loaded>
      </article>
    </main>
  );
}
