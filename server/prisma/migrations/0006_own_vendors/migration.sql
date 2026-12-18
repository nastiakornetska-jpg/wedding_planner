-- Власні підрядники пари: видно лише на їхньому весіллі. Порожнє значення: загальний каталог
ALTER TABLE vendors ADD COLUMN wedding_id INTEGER REFERENCES weddings(id) ON DELETE CASCADE;
CREATE INDEX vendors_wedding_id_idx ON vendors (wedding_id);
