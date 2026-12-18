-- Валюти бюджету, витрат і бронювань. Курс: скільки гривень коштує одиниця валюти.

CREATE TYPE currency_code AS ENUM ('UAH', 'USD', 'EUR', 'PLN', 'GBP');

ALTER TABLE weddings
  ADD COLUMN currency    currency_code NOT NULL DEFAULT 'UAH',
  ADD COLUMN budget_rate NUMERIC(10,4) NOT NULL DEFAULT 1 CHECK (budget_rate > 0);

ALTER TABLE expenses
  ADD COLUMN currency currency_code NOT NULL DEFAULT 'UAH',
  ADD COLUMN rate     NUMERIC(10,4) NOT NULL DEFAULT 1 CHECK (rate > 0);

ALTER TABLE bookings
  ADD COLUMN currency currency_code NOT NULL DEFAULT 'UAH';
