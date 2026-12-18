-- Діти гостей і дитячий стіл
-- Вік кожної дитини на день весілля
ALTER TABLE guests ADD COLUMN child_ages SMALLINT[] NOT NULL DEFAULT '{}';
-- Дитячий стіл, за яким сидять діти цього гостя
ALTER TABLE guests ADD COLUMN kids_table_id INTEGER REFERENCES seating_tables(id) ON DELETE SET NULL;
ALTER TABLE seating_tables ADD COLUMN for_kids BOOLEAN NOT NULL DEFAULT FALSE;
-- Налаштування пари
ALTER TABLE weddings ADD COLUMN with_children BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE weddings ADD COLUMN kids_table BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE weddings ADD COLUMN kids_min_age SMALLINT NOT NULL DEFAULT 4;
ALTER TABLE weddings ADD COLUMN kids_max_age SMALLINT NOT NULL DEFAULT 12;
ALTER TABLE weddings ADD COLUMN kids_table_min SMALLINT NOT NULL DEFAULT 5;
