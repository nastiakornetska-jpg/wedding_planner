import { useState } from 'react';
import { useLoad } from '../hooks.js';
import { MoneyFields } from './MoneyFields.jsx';
import { Field, number, numberOrNull, orNull, str } from './ui.jsx';

/** Поля весілля: спільні для створення і налаштувань. */
export function WeddingFields({ wedding: w = {}, full }) {
  const cities = useLoad('/cities');
  return (
    <>
      <Field label="Назва" wide><input name="title" required maxLength="150" defaultValue={w.title} placeholder="Весілля Олени та Андрія" /></Field>
      <Field label="Дата"><input name="date" type="date" required defaultValue={w.date} /></Field>
      <Field label="Місто"><input name="city" list="cities" required maxLength="80" defaultValue={w.city} /></Field>
      <datalist id="cities">{cities.data?.map((c) => <option key={c} value={c} />)}</datalist>
      <MoneyFields label="Бюджет" amountName="totalBudget" rateName="budgetRate" amount={w.totalBudget} currency={w.currency} rate={w.budgetRate} />
      <Field label="Орієнтовна кількість гостей"><input name="guestsEstimate" type="number" min="0" max="5000" required defaultValue={w.guestsEstimate} /></Field>
      {full && (
        <>
          <Field label="Місце святкування" wide><input name="venue" maxLength="200" defaultValue={w.venue ?? ''} /></Field>
          <Field label="Ціна за гостя" hint="У валюті бюджету, для розрахунку кейтерингу"><input name="pricePerGuest" type="number" min="0" step="0.01" defaultValue={w.pricePerGuest ?? ''} /></Field>
          <Field label="Дрес-код"><input name="dressCode" maxLength="200" defaultValue={w.dressCode ?? ''} /></Field>
          <Field label="Програма" hint="Гості побачать її на своїй сторінці" wide><textarea name="program" rows="5" maxLength="2000" defaultValue={w.program ?? ''} /></Field>
          <Field label="Широта" hint="Порожньо: координати міста"><input name="latitude" type="number" step="any" min="-90" max="90" defaultValue={w.latitude ?? ''} /></Field>
          <Field label="Довгота"><input name="longitude" type="number" step="any" min="-180" max="180" defaultValue={w.longitude ?? ''} /></Field>
          <KidsSettings wedding={w} />
        </>
      )}
    </>
  );
}

/** Діти: чи запрошені й коли організовувати окремий дитячий стіл. */
function KidsSettings({ wedding: w }) {
  const [invited, setInvited] = useState(w.withChildren ?? true);
  const [table, setTable] = useState(w.kidsTable ?? true);
  return (
    <fieldset className="kids-settings wide">
      <legend>Діти</legend>
      <label className="check"><input type="checkbox" name="withChildren" checked={invited} onChange={(e) => setInvited(e.target.checked)} />Запрошуємо гостей із дітьми</label>
      {invited && (
        <>
          <label className="check"><input type="checkbox" name="kidsTable" checked={table} onChange={(e) => setTable(e.target.checked)} />Окремий дитячий стіл</label>
          {table && (
            <div className="kids-rule">
              <span>Для дітей від</span>
              <input name="kidsMinAge" type="number" min="0" max="17" required aria-label="Вік від" defaultValue={w.kidsMinAge ?? 4} />
              <span>до</span>
              <input name="kidsMaxAge" type="number" min="0" max="17" required aria-label="Вік до" defaultValue={w.kidsMaxAge ?? 12} />
              <span>років, якщо таких дітей щонайменше</span>
              <input name="kidsTableMin" type="number" min="2" max="50" required aria-label="Мінімум дітей" defaultValue={w.kidsTableMin ?? 5} />
            </div>
          )}
          <small className="quiet">Молодші й старші діти, а також усі діти, коли їх менше, сидять із батьками.</small>
        </>
      )}
    </fieldset>
  );
}

export const readWedding = (f, full) => ({
  title: str(f, 'title'), date: str(f, 'date'), city: str(f, 'city'),
  totalBudget: number(f, 'totalBudget'), currency: str(f, 'currency'), budgetRate: number(f, 'budgetRate') ?? null, guestsEstimate: number(f, 'guestsEstimate'),
  ...(full && {
    venue: orNull(f, 'venue'), pricePerGuest: numberOrNull(f, 'pricePerGuest'), dressCode: orNull(f, 'dressCode'),
    program: orNull(f, 'program'), latitude: numberOrNull(f, 'latitude'), longitude: numberOrNull(f, 'longitude'),
    withChildren: f.has('withChildren'),
    ...(f.has('withChildren') && { kidsTable: f.has('kidsTable') }),
    ...(f.has('kidsTable') && { kidsMinAge: number(f, 'kidsMinAge'), kidsMaxAge: number(f, 'kidsMaxAge'), kidsTableMin: number(f, 'kidsTableMin') }),
  }),
});
