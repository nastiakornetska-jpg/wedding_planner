// Перерахунок сум у валюту бюджету (п. 2.2.1, формула 2.2)

export const CURRENCIES = ['UAH', 'USD', 'EUR', 'PLN', 'GBP'];

/**
 * Сума у валюті бюджету: a · k / kB, де k і kB: курси валюти витрати та валюти бюджету до гривні.
 * Якщо валюти збігаються, сума не змінюється.
 */
export function toBudgetCurrency({ amount, currency, rate }, budget) {
  if (currency === budget.currency) return amount;
  return Math.round(((amount * rate) / budget.rate) * 100) / 100;
}

/** Підсумки за валютами: [{ currency, amount }] у сталому порядку. */
export function sumByCurrency(items) {
  return CURRENCIES
    .map((currency) => ({
      currency,
      amount: Math.round(items.filter((i) => i.currency === currency).reduce((s, i) => s + i.amount, 0) * 100) / 100,
    }))
    .filter((x) => x.amount > 0);
}
