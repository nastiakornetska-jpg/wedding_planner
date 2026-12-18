import { useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate, useOutletContext, useParams } from 'react-router';
import { useAuth } from '../auth.jsx';
import { useLoad } from '../hooks.js';
import { longDate } from '../format.js';
import { Loaded } from './ui.jsx';

const SECTIONS = [
  ['', 'Огляд'], ['guests', 'Гості'], ['budget', 'Бюджет'], ['vendors', 'Підрядники'],
  ['seating', 'Розсадка'], ['tasks', 'Задачі'], ['reports', 'Звіти'],
  ['team', 'Організатори'], ['settings', 'Налаштування'],
];
const ADMIN = [['vendors', 'Каталог'], ['dictionaries', 'Довідники'], ['users', 'Користувачі']];

function Shell({ heading, sub, base, links, children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  // Після виходу наступний вхід починається з головної, а не з цієї сторінки
  const exit = () => { navigate('/login', { replace: true }); logout(); };
  const { pathname } = useLocation();
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);
  return (
    <div className={links ? 'shell' : 'shell plain'}>
      <header className="top">
        <Link to="/weddings" className="logo">План весілля</Link>
        <nav aria-label="Загальне меню">
          {user.role === 'admin' && <NavLink to="/admin/vendors">Адміністрування</NavLink>}
          <NavLink to="/account" className="who" title="Мій акаунт">{user.fullName}</NavLink>
          <button className="link" onClick={exit}>Вийти</button>
        </nav>
      </header>
      {links && (
        <aside className="side">
          <div className="side-head">
            <div><strong>{heading}</strong>{sub && <span>{sub}</span>}</div>
            <button className="btn menu" aria-expanded={open} aria-controls="sections" onClick={() => setOpen(!open)}>Розділи</button>
          </div>
          <nav id="sections" aria-label="Розділи" className={open ? 'open' : ''}>
            {links.map(([path, name]) => (
              <NavLink key={path} to={path ? `${base}/${path}` : base} end={!path}>{name}</NavLink>
            ))}
          </nav>
        </aside>
      )}
      <main>{children}</main>
    </div>
  );
}

/** Пускає далі лише після входу. */
export function Private({ admin }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  if (admin && user.role !== 'admin') return <Navigate to="/weddings" replace />;
  return <Outlet />;
}

export const PlainLayout = () => <Shell><Outlet /></Shell>;

export const AdminLayout = () => (
  <Shell heading="Адміністрування" base="/admin" links={ADMIN}><Outlet /></Shell>
);

export function WeddingLayout() {
  const { id } = useParams();
  const wedding = useLoad(`/weddings/${id}`);
  const w = wedding.data;
  return (
    <Shell heading={w?.title ?? 'Весілля'} sub={w && longDate(w.date)} base={`/weddings/${id}`} links={SECTIONS}>
      <Loaded from={wedding}>{(data) => <Outlet key={id} context={{ wedding: data, reload: wedding.reload, base: `/weddings/${id}` }} />}</Loaded>
    </Shell>
  );
}
export const useWedding = () => useOutletContext();
