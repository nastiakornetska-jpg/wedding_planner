import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../api.js';
import { useAction } from '../hooks.js';
import { ConfirmModal, ErrorNote, PageHead } from '../components/ui.jsx';
import { readWedding, WeddingFields } from '../components/WeddingFields.jsx';
import { useWedding } from '../components/Layout.jsx';

export default function Settings() {
  const { wedding, reload, base } = useWedding();
  const form = useAction();
  const [saved, setSaved] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const navigate = useNavigate();
  const isOwner = wedding.role === 'owner';

  const save = async (e) => {
    e.preventDefault();
    const body = readWedding(new FormData(e.target), true);
    // Інше місто без нових координат: сервер підставить координати міста
    if (body.city !== wedding.city && body.latitude === wedding.latitude && body.longitude === wedding.longitude) {
      body.latitude = null;
      body.longitude = null;
    }
    setSaved(await form.run(async () => { await api.patch(base, body); await reload(); }));
  };
  return (
    <>
      <PageHead title="Налаштування" />
      <section>
        <h2>Дані весілля</h2>
        <p className="quiet">Якщо змінити дату, терміни невиконаних задач зсунуться, а бронювання треба буде підтвердити знову.</p>
        <form key={JSON.stringify(wedding)} onSubmit={save} onChange={() => setSaved(false)}>
          <div className="form-grid"><WeddingFields wedding={wedding} full /></div>
          <ErrorNote>{form.error}</ErrorNote>
          <button className="btn primary" disabled={form.busy}>Зберегти</button>
          {saved && <span className="saved" role="status">Збережено</span>}
        </form>
      </section>
      {isOwner && (
        <section>
          <h2>Видалення</h2>
          <button className="btn danger" onClick={() => setDeleting(true)}>Видалити весілля</button>
        </section>
      )}
      {deleting && (
        <ConfirmModal title="Видалити весілля?" text={`«${wedding.title}» зникне разом із гостями, бюджетом, розсадкою і задачами. Відновити дані не можна.`}
          onConfirm={async () => { await api.delete(base); navigate('/weddings'); }} onClose={() => setDeleting(false)} />
      )}
    </>
  );
}
