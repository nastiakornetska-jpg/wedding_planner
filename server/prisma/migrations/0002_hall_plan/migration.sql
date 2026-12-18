-- План залу: розміри приміщення, форма і розташування столів (метри, градуси)

CREATE TYPE table_shape AS ENUM ('round', 'square', 'rect', 'head');

ALTER TABLE weddings
  ADD COLUMN hall_width  NUMERIC(4,1) NOT NULL DEFAULT 14 CHECK (hall_width BETWEEN 4 AND 60),
  ADD COLUMN hall_length NUMERIC(4,1) NOT NULL DEFAULT 10 CHECK (hall_length BETWEEN 4 AND 60);

ALTER TABLE seating_tables
  ADD COLUMN shape    table_shape NOT NULL DEFAULT 'round',
  ADD COLUMN pos_x    NUMERIC(5,2) CHECK (pos_x BETWEEN 0 AND 60),
  ADD COLUMN pos_y    NUMERIC(5,2) CHECK (pos_y BETWEEN 0 AND 60),
  ADD COLUMN rotation SMALLINT NOT NULL DEFAULT 0 CHECK (rotation BETWEEN 0 AND 359);
