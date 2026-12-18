-- Валюта, у якій підрядник вказує ціну. Для підбору ціни переводяться в гривні за курсом НБУ
ALTER TABLE vendors ADD COLUMN currency currency_code NOT NULL DEFAULT 'UAH';
