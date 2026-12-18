import { useState } from 'react';
import { useLoad } from '../hooks.js';
import { CURRENCY, money } from '../format.js';
import { Field, number, str } from './ui.jsx';

/**
 * Сума з валютою. Для іноземної валюти показує курс: підставляє курс НБУ, його можна змінити.
 * budget: валюта і курс бюджету; якщо задано, показує суму у валюті бюджету.
 */
export function MoneyFields({ label, amountName = 'amount', currencyName = 'currency', rateName = 'rate', amount, currency = 'UAH', rate, budget, withRate = true }) {
  const rates = useLoad('/rates');
  const [value, setValue] = useState(amount ?? '');
  const [cur, setCur] = useState(currency);
  const [ownRate, setOwnRate] = useState(rate && currency !== 'UAH' ? String(rate) : null);
  const bank = rates.data?.rates?.[cur];
  const shownRate = ownRate ?? (bank ? String(bank) : '');
  const needsRate = withRate && cur !== 'UAH' && cur !== budget?.currency;
  const converted = budget && cur !== budget.currency && value !== '' && (cur === 'UAH' || Number(shownRate) > 0)
    ? (Number(value) * (cur === 'UAH' ? 1 : Number(shownRate))) / budget.rate : null;
  return (
    <>
      <div className="field">
        <span id={`${amountName}-label`}>{label}</span>
        <div className="money-input">
          <input name={amountName} type="number" min="0" step="0.01" required aria-labelledby={`${amountName}-label`} value={value} onChange={(e) => setValue(e.target.value)} />
          <select name={currencyName} aria-label={`Валюта: ${label.toLowerCase()}`} value={cur} onChange={(e) => { setCur(e.target.value); setOwnRate(null); }}>
            {Object.entries(CURRENCY).map(([code, c]) => <option key={code} value={code}>{code}, {c.sign}</option>)}
          </select>
        </div>
        {converted !== null && <small>У бюджеті: {money(converted, budget.currency)}</small>}
      </div>
      {needsRate && (
        <Field label={`Курс, грн за 1 ${CURRENCY[cur].sign}`}
          hint={bank ? `Курс НБУ на ${rates.data.date}: ${String(bank).replace('.', ',')}. Можна вказати свій` : rates.data || rates.error ? 'Курс НБУ недоступний, вкажіть вручну' : 'Завантажуємо курс НБУ…'}>
          <input name={rateName} type="number" min="0.0001" step="0.0001" required value={shownRate} onChange={(e) => setOwnRate(e.target.value)} />
        </Field>
      )}
    </>
  );
}

/** Читає поля суми: { amount, currency, rate }. */
export const readMoney = (f, amountName = 'amount', currencyName = 'currency', rateName = 'rate') => ({
  amount: number(f, amountName), currency: str(f, currencyName), rate: number(f, rateName) ?? null,
});
