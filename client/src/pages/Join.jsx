import { useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useAction, useLoad } from '../hooks.js';
import { longDate } from '../format.js';
import { ErrorNote, Loaded } from '../components/ui.jsx';
import { AuthPage } from './Login.jsx';

/** Запрошення стати співорганізатором. */
export default function Join() {
  const { token } = useParams();
  const path = `/join/${encodeURIComponent(token)}`;
  const invite = useLoad(path);
  const { user, logout } = useAuth();
  const { run, busy, error } = useAction();
  const navigate = useNavigate();
  useEffect(() => { document.title = 'Запрошення · План весілля'; }, []);
  const back = { from: path };
  return (
    <AuthPage title="Запрошення до планування">
      <Loaded from={invite}>
        {(w) => (
          <>
            <p>{w.owner ? `${w.owner} запрошує вас` : 'Вас запрошують'} разом планувати: <b>{w.title}</b>, {longDate(w.date)}, {w.city}.</p>
            <p>Ви зможете вести гостей, бюджет, задачі й розсадку.</p>
            <ErrorNote>{error}</ErrorNote>
            {user ? (
              <>
                <button className="btn primary" disabled={busy}
                  onClick={() => run(async () => { const { weddingId } = await api.post(path); navigate(`/weddings/${weddingId}`); })}>Приєднатися</button>
                <p className="quiet">Ви увійшли як {user.fullName}. <button className="link" onClick={logout}>Увійти під іншим ім'ям</button></p>
              </>
            ) : (
              <>
                <Link className="btn primary" to="/register" state={back}>Зареєструватися</Link>
                <Link className="btn" to="/login" state={back}>Увійти, якщо вже маєте акаунт</Link>
              </>
            )}
          </>
        )}
      </Loaded>
    </AuthPage>
  );
}
