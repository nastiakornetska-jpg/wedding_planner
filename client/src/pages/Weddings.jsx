import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { useAuth } from '../auth.jsx';
import { api } from '../api.js';
import { useLoad } from '../hooks.js';
import { longDate, money, plural } from '../format.js';
import { FormModal, Loaded, PageHead } from '../components/ui.jsx';
import { readWedding, WeddingFields } from '../components/WeddingFields.jsx';

export default function Weddings() {
  const list = useLoad('/weddings');
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  const { user } = useAuth();
  // Адміністратор весіль не планує: без власних весіль одразу переходить до адміністрування
  if (user.role === 'admin' && list.data?.length === 0) return <Navigate to="/admin" replace />;
  return (
    <>
      <PageHead title="Мої весілля"><button className="btn primary" onClick={() => setCreating(true)}>Створити весілля</button></PageHead>
      <Loaded from={list}>
        {(items) => items.length === 0
          ? (
            <section className="start">
              <h2>З чого почати</h2>
              <ol>
                <li><b>Створіть весілля.</b> Вкажіть дату, місто й бюджет. Система одразу складе список задач і поділить бюджет на категорії, а ви зможете все змінити під себе.</li>
                <li><b>Запросіть співорганізаторів.</b> Наречений, подруга чи координатор отримають посилання й працюватимуть разом із вами.</li>
                <li><b>Додайте гостей.</b> Кожен відповість за особистим посиланням, реєструватися гостям не треба.</li>
              </ol>
              <button className="btn primary" onClick={() => setCreating(true)}>Створити перше весілля</button>
              <p className="quiet">Вас запросили допомагати? Відкрийте посилання, яке надіслала пара, і це весілля з'явиться тут.</p>
            </section>
          )
          : (
            <ul className="weddings">
              {items.map((w) => (
                <li key={w.id}>
                  <Link to={`/weddings/${w.id}`}>
                    <h2>{w.title}</h2>
                    <p>{longDate(w.date)}, {w.city}</p>
                    <p className="quiet">{money(w.totalBudget, w.currency)} · {plural(w.guestsEstimate, 'гість', 'гості', 'гостей')} · {w.role === 'owner' ? 'ви власник' : 'ви співорганізатор'}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
      </Loaded>
      {creating && (
        <FormModal title="Нове весілля" submit="Створити" onClose={() => setCreating(false)}
          onSubmit={async (f) => { const w = await api.post('/weddings', readWedding(f)); navigate(`/weddings/${w.id}`); }}>
          <WeddingFields />
        </FormModal>
      )}
    </>
  );
}
