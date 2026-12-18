import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useAction, useLoad } from '../hooks.js';
import { shortDate } from '../format.js';
import { Share } from '../components/Share.jsx';
import { ErrorNote, Loaded, Modal, PageHead } from '../components/ui.jsx';

export default function AdminUsers() {
  const { user } = useAuth();
  const users = useLoad('/admin/users');
  const { run, busy, error } = useAction();
  const [reset, setReset] = useState(null);
  return (
    <>
      <PageHead title="Користувачі" text="Адміністратор керує каталогом і довідниками, але не бачить чужих весіль" />
      <ErrorNote>{error}</ErrorNote>
      <Loaded from={users}>
        {(list) => (
          <div className="table-wrap">
            <table className="stack">
              <thead><tr><th>Ім'я</th><th>E-mail</th><th>Зареєстровано</th><th>Роль</th><th><span className="sr">Дії</span></th></tr></thead>
              <tbody>
                {list.map((u) => (
                  <tr key={u.id}>
                    <th scope="row">{u.fullName}</th><td data-label="E-mail">{u.email}</td><td data-label="Зареєстровано">{shortDate(u.createdAt.slice(0, 10))}</td>
                    <td data-label="Роль">
                      <select aria-label={`Роль: ${u.fullName}`} value={u.role} disabled={busy || u.id === user.id}
                        onChange={(e) => run(async () => { await api.patch(`/admin/users/${u.id}`, { role: e.target.value }); await users.reload(); })}>
                        <option value="user">користувач</option><option value="admin">адміністратор</option>
                      </select>
                    </td>
                    <td className="row-actions">{u.id !== user.id && <button className="link" aria-label={`Скинути пароль: ${u.fullName}`} disabled={busy} onClick={() => run(async () => setReset({ user: u, ...(await api.post(`/admin/users/${u.id}/reset-link`)) }))}>Скинути пароль</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Loaded>
      {reset && (
        <Modal title={`Новий пароль: ${reset.user.fullName}`} onClose={() => setReset(null)}>
          <p>Надішліть це посилання користувачу. За ним він сам задасть новий пароль. Посилання діє 24 години й лише один раз.</p>
          <Share path={`/reset/${reset.token}`} email={reset.user.email} subject="Новий пароль у системі «План весілля»"
            message={(url) => `Щоб задати новий пароль у системі «План весілля», відкрийте посилання:\n${url}\nВоно діє 24 години.`} />
        </Modal>
      )}
    </>
  );
}
