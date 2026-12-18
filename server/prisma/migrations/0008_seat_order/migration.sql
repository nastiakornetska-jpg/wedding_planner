-- Порядок місць за столом: у якому гостей посадили, а не за абеткою
ALTER TABLE guests ADD COLUMN seat_order INTEGER;
