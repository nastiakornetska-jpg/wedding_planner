import { useState } from 'react';
import { api } from '../api.js';
import { useAction, useLoad } from '../hooks.js';
import { shortDate } from '../format.js';
import { Badge, Bar, Empty, ErrorNote, Field, FormModal, Loaded, PageHead, str } from '../components/ui.jsx';
import { useWedding } from '../components/Layout.jsx';

const TABS = [['todo', 'Виконати'], ['done', 'Виконані'], ['all', 'Усі']];

const read = (f) => ({ title: str(f, 'title'), dueDate: str(f, 'dueDate'), assigneeId: Number(str(f, 'assigneeId')) || null });

export default function Tasks() {
  const { base } = useWedding();
  const tasks = useLoad(`${base}/tasks`);
  const members = useLoad(`${base}/members`);
  const [tab, setTab] = useState('todo');
  const [editing, setEditing] = useState(null);
  const { run, busy, error } = useAction();
  const save = async (f) => {
    const body = read(f);
    await api.patch(`/tasks/${editing.id}`, body);
    await tasks.reload();
  };
  const add = (e) => {
    e.preventDefault();
    const form = e.target;
    run(async () => {
      await api.post(`${base}/tasks`, read(new FormData(form)));
      form.reset();
      setTab('todo');
      await tasks.reload();
    });
  };
  const people = (current = '') => (
    <select key={members.data?.length} name="assigneeId" defaultValue={current}><option value="">Не вказано</option>{members.data?.map((m) => <option key={m.userId} value={m.userId}>{m.fullName}</option>)}</select>
  );
  return (
    <>
      <PageHead title="Задачі" />
      <form className="inline quick" onSubmit={add} aria-label="Нова задача">
        <Field label="Нова задача"><input name="title" required maxLength="200" placeholder="Наприклад, замовити торт" /></Field>
        <Field label="Термін"><input name="dueDate" type="date" required /></Field>
        <Field label="Відповідальний">{people()}</Field>
        <button className="btn primary" disabled={busy}>Додати</button>
      </form>
      <ErrorNote>{error}</ErrorNote>
      <Loaded from={tasks}>
        {(list) => {
          const done = list.filter((t) => t.status === 'done').length;
          const share = list.length ? done / list.length : 0;
          const shown = list.filter((t) => tab === 'all' || t.status === tab);
          return (
            <>
              <div className="progress"><Bar value={share} label="Прогрес підготовки" /><span>{done} з {list.length}, {Math.round(share * 100)}%</span></div>
              <div className="tabs" role="group" aria-label="Які задачі показати">
                {TABS.map(([key, name]) => <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>{name}</button>)}
              </div>
              {shown.length === 0 ? <Empty>{list.length === 0 ? 'Задач ще немає. Додайте першу у формі вище.' : tab === 'todo' ? 'Усе виконано.' : 'Виконаних задач ще немає.'}</Empty> : (
                <ul className="rows tasks">
                  {shown.map((t) => (
                    <li key={t.id}>
                      <label className="check">
                        <input type="checkbox" checked={t.status === 'done'} disabled={busy}
                          onChange={() => run(async () => { await api.patch(`/tasks/${t.id}`, { status: t.status === 'done' ? 'todo' : 'done' }); await tasks.reload(); })} />
                        <span className={t.status === 'done' ? 'done' : ''}>{t.title}<small>{t.assignee ?? 'без відповідального'}</small></span>
                      </label>
                      <span className="right">
                        {t.overdue && <Badge tone="bad">прострочено</Badge>}
                        <span className="quiet">{shortDate(t.dueDate)}</span>
                        <button className="link" aria-label={`Змінити задачу: ${t.title}`} onClick={() => setEditing(t)}>Змінити</button>
                        <button className="link danger" aria-label={`Видалити задачу: ${t.title}`} disabled={busy} onClick={() => run(async () => { await api.delete(`/tasks/${t.id}`); await tasks.reload(); })}>Видалити</button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          );
        }}
      </Loaded>
      {editing && (
        <FormModal title="Задача" onSubmit={save} onClose={() => setEditing(null)}>
          <Field label="Що зробити" wide><input name="title" required maxLength="200" defaultValue={editing.title} /></Field>
          <Field label="Термін"><input name="dueDate" type="date" required defaultValue={editing.dueDate} /></Field>
          <Field label="Відповідальний">{people(editing.assigneeId ?? '')}</Field>
        </FormModal>
      )}
    </>
  );
}
