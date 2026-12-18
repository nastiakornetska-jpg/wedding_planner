import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useAction } from '../hooks.js';
import { ErrorNote, Field, PageHead, str } from '../components/ui.jsx';
import { PasswordField } from '../components/PasswordField.jsx';

export default function Account() {
  const { user, setUser, enter } = useAuth();
  const profile = useAction();
  const pass = useAction();
  const [saved, setSaved] = useState(null); // 'profile' або 'password'

  const saveProfile = async (e) => {
    e.preventDefault();
    const fullName = str(new FormData(e.target), 'fullName');
    if (await profile.run(async () => setUser(await api.patch('/auth/me', { fullName })))) setSaved('profile');
  };
  const savePassword = async (e) => {
    e.preventDefault();
    const form = e.target;
    const f = new FormData(form);
    setSaved(null);
    if (await pass.run(async () => enter(await api.post('/auth/password', { current: f.get('current'), password: f.get('password') })))) {
      form.reset();
      setSaved('password');
    }
  };
  return (
    <>
      <PageHead title="Мій акаунт" text={user.email} />
      <p className="back"><Link to="/weddings">До моїх весіль</Link></p>
      <section className="narrow">
        <h2>Ім'я</h2>
        <form onSubmit={saveProfile} onChange={() => setSaved(null)}>
          <Field label="Ім'я та прізвище"><input name="fullName" autoComplete="name" required maxLength="150" defaultValue={user.fullName} /></Field>
          <ErrorNote>{profile.error}</ErrorNote>
          <div><button className="btn" disabled={profile.busy}>Зберегти ім'я</button>{saved === 'profile' && <span className="saved" role="status">Збережено</span>}</div>
        </form>
      </section>
      <section className="narrow">
        <h2>Пароль</h2>
        <form onSubmit={savePassword}>
          <PasswordField label="Поточний пароль" name="current" />
          <PasswordField label="Новий пароль" hint="Не менше 8 символів. На інших пристроях доведеться увійти знову" isNew />
          <ErrorNote>{pass.error}</ErrorNote>
          <div><button className="btn primary" disabled={pass.busy}>Змінити пароль</button>{saved === 'password' && <span className="saved" role="status">Пароль змінено</span>}</div>
        </form>
      </section>
    </>
  );
}
