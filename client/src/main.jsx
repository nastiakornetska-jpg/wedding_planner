import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router';
import '@fontsource-variable/manrope';
import '@fontsource-variable/literata';
import './styles.css';
import { AuthProvider } from './auth.jsx';
import { AdminLayout, PlainLayout, Private, WeddingLayout } from './components/Layout.jsx';
import { Login, Register, ResetPassword } from './pages/Login.jsx';
import Account from './pages/Account.jsx';
import Join from './pages/Join.jsx';
import Team from './pages/Team.jsx';
import Rsvp from './pages/Rsvp.jsx';
import Weddings from './pages/Weddings.jsx';
import Overview from './pages/Overview.jsx';
import Guests from './pages/Guests.jsx';
import Budget from './pages/Budget.jsx';
import Vendors from './pages/Vendors.jsx';
import Seating from './pages/Seating.jsx';
import Tasks from './pages/Tasks.jsx';
import Reports from './pages/Reports.jsx';
import Settings from './pages/Settings.jsx';
import AdminVendors from './pages/AdminVendors.jsx';
import AdminDictionaries from './pages/AdminDictionaries.jsx';
import AdminUsers from './pages/AdminUsers.jsx';

const NotFound = () => (
  <main className="auth"><div><h1>Сторінку не знайдено</h1><p><Link to="/weddings">До моїх весіль</Link></p></div></main>
);

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <Routes>
      {/* Публічна частина */}
      <Route path="/rsvp/:token" element={<Rsvp />} />
      <Route path="*" element={<AuthProvider><App /></AuthProvider>} />
    </Routes>
  </BrowserRouter>,
);

function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/reset/:token" element={<ResetPassword />} />
      <Route path="/join/:token" element={<Join />} />
      <Route path="/" element={<Navigate to="/weddings" replace />} />
      {/* Кабінет весілля */}
      <Route element={<Private />}>
        <Route element={<PlainLayout />}>
          <Route path="/weddings" element={<Weddings />} />
          <Route path="/account" element={<Account />} />
        </Route>
        <Route path="/weddings/:id" element={<WeddingLayout />}>
          <Route index element={<Overview />} />
          <Route path="guests" element={<Guests />} />
          <Route path="budget" element={<Budget />} />
          <Route path="vendors" element={<Vendors />} />
          <Route path="seating" element={<Seating />} />
          <Route path="tasks" element={<Tasks />} />
          <Route path="reports" element={<Reports />} />
          <Route path="team" element={<Team />} />
          <Route path="settings" element={<Settings />} />
        </Route>
      </Route>
      {/* Адміністрування */}
      <Route path="/admin" element={<Private admin />}>
        <Route element={<AdminLayout />}>
          <Route index element={<Navigate to="/admin/vendors" replace />} />
          <Route path="vendors" element={<AdminVendors />} />
          <Route path="dictionaries" element={<AdminDictionaries />} />
          <Route path="users" element={<AdminUsers />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
