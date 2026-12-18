import { useEffect, useId, useRef } from 'react';
import { useAction } from '../hooks.js';

export function Field({ label, hint, children, wide }) {
  return (
    <label className={wide ? 'field wide' : 'field'}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export const Badge = ({ tone = 'muted', children }) => <span className={`badge ${tone}`}>{children}</span>;
export const ErrorNote = ({ children }) => (children ? <p className="note bad" role="alert">{children}</p> : null);
export const Empty = ({ children }) => <p className="empty">{children}</p>;
export const Bar = ({ value, tone = 'good', label }) => (
  <div className="bar" role="img" aria-label={label}>
    <i className={tone} style={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }} />
  </div>
);

/** Показує стан завантаження або помилку, доки немає даних. */
export function Loaded({ from, children }) {
  if (from.data === null && !from.error) return <p className="loading" role="status">Завантаження…</p>;
  return (
    <>
      {from.error && <ErrorNote>{from.error} <button className="link" onClick={from.reload}>Спробувати ще раз</button></ErrorNote>}
      {from.data !== null && children(from.data)}
    </>
  );
}

export function PageHead({ title, text, children }) {
  useEffect(() => { document.title = `${title} · План весілля`; }, [title]);
  return (
    <header className="page-head">
      <div><h1>{title}</h1>{text && <p>{text}</p>}</div>
      {children && <div className="actions">{children}</div>}
    </header>
  );
}

export function Modal({ title, onClose, children }) {
  const ref = useRef(null);
  const id = useId();
  useEffect(() => { if (!ref.current.open) ref.current.showModal(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose}>
      <div className="modal-head">
        <h2 id={id}>{title}</h2>
        <button type="button" className="icon" aria-label="Закрити" onClick={onClose}>×</button>
      </div>
      {children}
    </dialog>
  );
}

/** Форма у вікні: у разі помилки введені дані залишаються. */
export function FormModal({ title, submit = 'Зберегти', onSubmit, onClose, children }) {
  const { run, busy, error } = useAction();
  const send = async (e) => {
    e.preventDefault();
    if (await run(() => onSubmit(new FormData(e.target)))) onClose();
  };
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={send}>
        <div className="form-grid">{children}</div>
        <ErrorNote>{error}</ErrorNote>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>Скасувати</button>
          <button className="btn primary" disabled={busy}>{submit}</button>
        </div>
      </form>
    </Modal>
  );
}

export function ConfirmModal({ title, text, submit = 'Видалити', onConfirm, onClose }) {
  const { run, busy, error } = useAction();
  return (
    <Modal title={title} onClose={onClose}>
      <p>{text}</p>
      <ErrorNote>{error}</ErrorNote>
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>Скасувати</button>
        <button className="btn danger" disabled={busy} onClick={async () => { if (await run(onConfirm)) onClose(); }}>{submit}</button>
      </div>
    </Modal>
  );
}

// Читання полів форми
export const str = (f, name) => f.get(name)?.toString().trim() ?? '';
export const orNull = (f, name) => str(f, name) || null;
export const number = (f, name) => (str(f, name) === '' ? undefined : Number(str(f, name).replace(',', '.')));
export const numberOrNull = (f, name) => number(f, name) ?? null;
