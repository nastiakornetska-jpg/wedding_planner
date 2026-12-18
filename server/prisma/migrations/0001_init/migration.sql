-- Початкова структура бази даних (15 таблиць)

CREATE TYPE user_role AS ENUM ('user', 'admin');
CREATE TYPE member_role AS ENUM ('owner', 'coorganizer');
CREATE TYPE rsvp_status AS ENUM ('pending', 'accepted', 'declined');
CREATE TYPE booking_status AS ENUM ('pending', 'confirmed', 'cancelled');
CREATE TYPE task_status AS ENUM ('todo', 'done');

-- Користувачі та весілля
CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  email         VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,
  full_name     VARCHAR(150) NOT NULL,
  role          user_role NOT NULL DEFAULT 'user',
  created_at    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE weddings (
  id              SERIAL PRIMARY KEY,
  title           VARCHAR(150) NOT NULL,
  date            DATE NOT NULL,
  city            VARCHAR(80) NOT NULL,
  venue           VARCHAR(200),
  latitude        NUMERIC(9,6),
  longitude       NUMERIC(9,6),
  program         TEXT,
  dress_code      VARCHAR(200),
  total_budget    NUMERIC(12,2) NOT NULL CHECK (total_budget >= 0),
  guests_estimate INTEGER NOT NULL DEFAULT 0 CHECK (guests_estimate >= 0),
  price_per_guest NUMERIC(12,2) CHECK (price_per_guest >= 0),
  created_at      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE wedding_members (
  wedding_id INTEGER NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       member_role NOT NULL DEFAULT 'coorganizer',
  PRIMARY KEY (wedding_id, user_id)
);

-- Гості та розсадка
CREATE TABLE guest_groups (
  id         SERIAL PRIMARY KEY,
  wedding_id INTEGER NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
  name       VARCHAR(80) NOT NULL,
  UNIQUE (wedding_id, name)
);

CREATE TABLE seating_tables (
  id         SERIAL PRIMARY KEY,
  wedding_id INTEGER NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
  number     INTEGER NOT NULL CHECK (number > 0),
  capacity   INTEGER NOT NULL CHECK (capacity > 0),
  UNIQUE (wedding_id, number)
);

CREATE TABLE guests (
  id          SERIAL PRIMARY KEY,
  wedding_id  INTEGER NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
  group_id    INTEGER REFERENCES guest_groups(id) ON DELETE SET NULL,
  full_name   VARCHAR(150) NOT NULL,
  phone       VARCHAR(20),
  email       VARCHAR(120),
  plus_ones   SMALLINT NOT NULL DEFAULT 0 CHECK (plus_ones >= 0),
  diet        VARCHAR(100),
  rsvp_status rsvp_status NOT NULL DEFAULT 'pending',
  rsvp_token  VARCHAR(64) NOT NULL UNIQUE,
  table_id    INTEGER REFERENCES seating_tables(id) ON DELETE SET NULL
);
CREATE INDEX guests_wedding_id_idx ON guests (wedding_id);

CREATE TABLE guest_conflicts (
  guest_a_id INTEGER NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  guest_b_id INTEGER NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  PRIMARY KEY (guest_a_id, guest_b_id),
  CHECK (guest_a_id < guest_b_id)
);

-- Бюджет
CREATE TABLE budget_categories (
  id             SERIAL PRIMARY KEY,
  name           VARCHAR(80) NOT NULL UNIQUE,
  default_weight NUMERIC(5,4) NOT NULL CHECK (default_weight BETWEEN 0 AND 1)
);

CREATE TABLE budget_items (
  id             SERIAL PRIMARY KEY,
  wedding_id     INTEGER NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
  category_id    INTEGER NOT NULL REFERENCES budget_categories(id) ON DELETE RESTRICT,
  weight         NUMERIC(9,8) NOT NULL CHECK (weight BETWEEN 0 AND 1),
  planned_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (planned_amount >= 0),
  is_closed      BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (wedding_id, category_id)
);

-- Підрядники
CREATE TABLE vendors (
  id            SERIAL PRIMARY KEY,
  category_id   INTEGER NOT NULL REFERENCES budget_categories(id) ON DELETE RESTRICT,
  name          VARCHAR(150) NOT NULL,
  city          VARCHAR(80) NOT NULL,
  latitude      NUMERIC(9,6),
  longitude     NUMERIC(9,6),
  price_from    NUMERIC(12,2) NOT NULL CHECK (price_from >= 0),
  rating        NUMERIC(2,1) NOT NULL DEFAULT 0 CHECK (rating BETWEEN 0 AND 5),
  reviews_count INTEGER NOT NULL DEFAULT 0 CHECK (reviews_count >= 0),
  phone         VARCHAR(20),
  website       VARCHAR(200)
);
CREATE INDEX vendors_category_id_city_idx ON vendors (category_id, city);

CREATE TABLE vendor_busy_dates (
  vendor_id INTEGER NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  date      DATE NOT NULL,
  PRIMARY KEY (vendor_id, date)
);

CREATE TABLE bookings (
  id         SERIAL PRIMARY KEY,
  wedding_id INTEGER NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
  vendor_id  INTEGER NOT NULL REFERENCES vendors(id) ON DELETE RESTRICT,
  date       DATE NOT NULL,
  price      NUMERIC(12,2) NOT NULL CHECK (price >= 0),
  status     booking_status NOT NULL DEFAULT 'pending'
);
CREATE INDEX bookings_wedding_id_idx ON bookings (wedding_id);
-- Підрядник не може мати двох підтверджених бронювань на одну дату
CREATE UNIQUE INDEX bookings_vendor_date_confirmed_key
  ON bookings (vendor_id, date) WHERE status = 'confirmed';

CREATE TABLE expenses (
  id          SERIAL PRIMARY KEY,
  wedding_id  INTEGER NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES budget_categories(id) ON DELETE RESTRICT,
  vendor_id   INTEGER REFERENCES vendors(id) ON DELETE SET NULL,
  title       VARCHAR(150) NOT NULL,
  amount      NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  is_paid     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX expenses_wedding_id_category_id_idx ON expenses (wedding_id, category_id);

-- Задачі
CREATE TABLE task_templates (
  id          SERIAL PRIMARY KEY,
  title       VARCHAR(200) NOT NULL,
  days_before INTEGER NOT NULL CHECK (days_before >= 0)
);

CREATE TABLE tasks (
  id           SERIAL PRIMARY KEY,
  wedding_id   INTEGER NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
  assignee_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title        VARCHAR(200) NOT NULL,
  due_date     DATE NOT NULL,
  status       task_status NOT NULL DEFAULT 'todo',
  is_generated BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX tasks_wedding_id_due_date_idx ON tasks (wedding_id, due_date);
