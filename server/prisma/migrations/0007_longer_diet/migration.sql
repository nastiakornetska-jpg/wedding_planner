-- Побажання гостя до меню бувають довгими: до 500 символів
ALTER TABLE guests ALTER COLUMN diet TYPE VARCHAR(500);
