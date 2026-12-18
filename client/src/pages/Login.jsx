import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useAction, useLoad } from '../hooks.js';
import { ErrorNote, Field, Loaded, str } from '../components/ui.jsx';
import { PasswordField } from '../components/PasswordField.jsx';

function AuthForm({ title, text, button, path, children, footer, read, joinOnly }) {
  const { user, enter } = useAuth();
  const { run, busy, error } = useAction();
  const back = useLocation().state?.from;
  // Новий акаунт повертається лише до запрошення співорганізатора
  const from = back && (!joinOnly || back.startsWith('/join')) ? back : '/weddings';
  if (user) return <Navigate to={from} replace />;
  const submit = (e) => {
    e.preventDefault();
    const body = read(new FormData(e.target));
    run(async () => enter(await api.post(path, body)));
  };
  return (
    <AuthPage title={title} text={text}>
      <form onSubmit={submit}>
        {children}
        <ErrorNote>{error}</ErrorNote>
        <button className="btn primary" disabled={busy}>{button}</button>
      </form>
      {footer}
    </AuthPage>
  );
}

export const AuthPage = ({ title, text, children }) => (
  <main className="auth">
    <div>
      <p className="logo">План весілля</p>
      <h1>{title}</h1>
      {text && <p>{text}</p>}
      {children}
    </div>
  </main>
);

// Контакт адміністратора для відновлення пароля
function Support() {
  const support = useLoad('/support');
  const email = support.data?.email;
  return (
    <p>
      Напишіть адміністратору системи{email ? <> на <a href={`mailto:${email}?subject=${encodeURIComponent('Відновлення пароля')}`}>{email}</a></> : ''}.
      {' '}Вкажіть e-mail, з яким ви реєструвалися. Адміністратор надішле посилання, за яким ви задасте новий пароль.
    </p>
  );
}

const Email = () => <Field label="E-mail"><input name="email" type="email" autoComplete="email" required maxLength="120" /></Field>;

export const Login = () => (
  <AuthForm title="Вхід" text="Гості, бюджет, підрядники й розсадка в одному місці." button="Увійти" path="/auth/login"
    read={(f) => ({ email: str(f, 'email'), password: f.get('password') })}
    footer={(
      <>
        <details>
          <summary>Забули пароль?</summary>
          <Support />
        </details>
        {/* state зберігає адресу, куди повернутися після входу */}
        <p>Ще не маєте облікового запису? <Link to="/register" state={useLocation().state}>Зареєструйтеся</Link></p>
      </>
    )}>
    <Email />
    <PasswordField />
  </AuthForm>
);

export const Register = () => (
  <AuthForm title="Реєстрація" text="Обліковий запис потрібен лише тим, хто планує весілля. Гості відповідають за посиланням без реєстрації."
    button="Зареєструватися" path="/auth/register" joinOnly
    read={(f) => ({ fullName: str(f, 'fullName'), email: str(f, 'email'), password: f.get('password') })}
    footer={<p>Уже зареєстровані? <Link to="/login" state={useLocation().state}>Увійдіть</Link></p>}>
    <Field label="Ім'я та прізвище"><input name="fullName" autoComplete="name" required maxLength="150" /></Field>
    <Email />
    <PasswordField hint="Не менше 8 символів" isNew />
  </AuthForm>
);

/** Новий пароль за одноразовим посиланням від адміністратора. */
export function ResetPassword() {
  const path = `/auth/reset/${encodeURIComponent(useParams().token)}`;
  const link = useLoad(path);
  const navigate = useNavigate();
  const { enter } = useAuth();
  const { run, busy, error } = useAction();
  const submit = (e) => {
    e.preventDefault();
    const password = new FormData(e.target).get('password');
    run(async () => { enter(await api.post(path, { password })); navigate('/weddings'); });
  };
  return (
    <AuthPage title="Новий пароль">
      <Loaded from={link}>
        {({ email }) => (
          <form onSubmit={submit}>
            <p>Обліковий запис: {email}</p>
            <PasswordField label="Новий пароль" hint="Не менше 8 символів" isNew />
            <ErrorNote>{error}</ErrorNote>
            <button className="btn primary" disabled={busy}>Зберегти й увійти</button>
          </form>
        )}
      </Loaded>
      <p><Link to="/login">До входу</Link></p>
    </AuthPage>
  );
}
