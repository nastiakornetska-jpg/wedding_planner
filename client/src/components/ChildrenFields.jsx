import { useState } from 'react';
import { plural } from '../format.js';

const AGES = Array.from({ length: 18 }, (_, a) => a);
export const ageLabel = (a) => (a === 0 ? 'до 1 року' : plural(a, 'рік', 'роки', 'років'));
/** Коротко про дітей гостя: «2 дітей: 5, 9 р.» */
export const kidsText = (ages) => (ages?.length ? ages.map((a) => (a === 0 ? '<1' : a)).join(', ') + ' р.' : '');

/** Діти гостя: чи будуть і скільки їм років на день весілля. Значення йде у приховане поле childAges. */
export function ChildrenFields({ ages: initial = [], question = 'Чи будуть з вами діти?' }) {
  const [ages, setAges] = useState(initial);
  const [withKids, setWithKids] = useState(initial.length > 0);
  const shown = withKids ? ages : [];
  const resize = (n) => setAges((list) => Array.from({ length: n }, (_, i) => list[i] ?? 5));
  return (
    <fieldset className="kids wide">
      <legend>{question}</legend>
      <input type="hidden" name="childAges" value={JSON.stringify(shown)} />
      <div className="choice small" role="radiogroup">
        {[[false, 'Ні'], [true, 'Так']].map(([value, label]) => (
          <label key={label}>
            <input type="radio" name="withKids" checked={withKids === value}
              onChange={() => { setWithKids(value); if (value && ages.length === 0) resize(1); }} />
            <span>{label}</span>
          </label>
        ))}
      </div>
      {withKids && (
        <div className="kids-list">
          <label className="field">
            <span>Скільки дітей</span>
            <select value={ages.length} onChange={(e) => resize(Number(e.target.value))}>
              {[1, 2, 3, 4, 5, 6].map((n) => <option key={n}>{n}</option>)}
            </select>
          </label>
          {ages.map((a, i) => (
            <label className="field" key={i}>
              <span>Вік {ages.length > 1 ? `${i + 1}-ї дитини` : 'дитини'}</span>
              <select value={a} onChange={(e) => setAges((list) => list.map((x, j) => (j === i ? Number(e.target.value) : x)))}>
                {AGES.map((n) => <option key={n} value={n}>{ageLabel(n)}</option>)}
              </select>
            </label>
          ))}
          <p className="quiet">Вік на день весілля. Так ми підготуємо місця і, можливо, дитячий стіл.</p>
        </div>
      )}
    </fieldset>
  );
}

export const readChildAges = (f) => JSON.parse(f.get('childAges') ?? '[]');
