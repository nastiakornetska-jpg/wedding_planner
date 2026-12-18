import { useState } from 'react';
import { api } from '../api.js';
import { useLoad } from '../hooks.js';
import { plural } from '../format.js';
import { ConfirmModal, Field, FormModal, Loaded, PageHead, number, str } from '../components/ui.jsx';

/** Один довідник: список, форма та видалення. */
function Dictionary({ title, text, path, nameOf, valueOf, fields, read }) {
  const list = useLoad(path);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  return (
    <section>
      <div className="section-head"><h2>{title}</h2><button className="btn" onClick={() => setEditing({})}>Додати</button></div>
      <p className="quiet">{text}</p>
      <Loaded from={list}>
        {(items) => (
          <ul className="rows">
            {items.map((x) => (
              <li key={x.id}>
                <span>{nameOf(x)}</span>
                <span className="right"><span className="quiet">{valueOf(x)}</span>
                  <button className="link" aria-label={`Змінити: ${nameOf(x)}`} onClick={() => setEditing(x)}>Змінити</button>
                  <button className="link danger" aria-label={`Видалити: ${nameOf(x)}`} onClick={() => setDeleting(x)}>Видалити</button></span>
              </li>
            ))}
          </ul>
        )}
      </Loaded>
      {editing && (
        <FormModal title={title} onClose={() => setEditing(null)}
          onSubmit={async (f) => { await (editing.id ? api.patch(`${path}/${editing.id}`, read(f)) : api.post(path, read(f))); await list.reload(); }}>
          {fields(editing)}
        </FormModal>
      )}
      {deleting && (
        <ConfirmModal title="Видалити запис?" text={`«${nameOf(deleting)}» зникне з довідника.`}
          onConfirm={async () => { await api.delete(`${path}/${deleting.id}`); await list.reload(); }} onClose={() => setDeleting(null)} />
      )}
    </section>
  );
}

export default function AdminDictionaries() {
  return (
    <>
      <PageHead title="Довідники" text="Зміни діють для нових весіль, наявні не змінюються" />
      <div className="columns">
        <Dictionary title="Категорії витрат" text="Під час створення весілля ваги нормуються, тому їхня сума не мусить точно дорівнювати 1."
          path="/admin/categories" nameOf={(c) => c.name} valueOf={(c) => c.defaultWeight.toLocaleString('uk-UA', { minimumFractionDigits: 2 })}
          read={(f) => ({ name: str(f, 'name'), defaultWeight: number(f, 'weight') })}
          fields={(c) => (
            <>
              <Field label="Назва" wide><input name="name" required maxLength="80" defaultValue={c.name} /></Field>
              <Field label="Початкова вага, від 0 до 1" wide><input name="weight" type="number" min="0" max="1" step="0.0001" required defaultValue={c.defaultWeight} /></Field>
            </>
          )} />
        <Dictionary title="Шаблони задач" text="З них складається список задач нового весілля."
          path="/admin/task-templates" nameOf={(t) => t.title} valueOf={(t) => `за ${plural(t.daysBefore, 'день', 'дні', 'днів')}`}
          read={(f) => ({ title: str(f, 'title'), daysBefore: number(f, 'days') })}
          fields={(t) => (
            <>
              <Field label="Назва" wide><input name="title" required maxLength="200" defaultValue={t.title} /></Field>
              <Field label="Днів до весілля" wide><input name="days" type="number" min="0" max="1000" required defaultValue={t.daysBefore} /></Field>
            </>
          )} />
      </div>
    </>
  );
}
