-- Aşama 1: hesaplar, köpekler, gezdirici başvurusu, müsaitlik ve yönetici kararları.

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL,
  password_hash text NOT NULL,
  display_name  text NOT NULL,
  is_active     boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_key ON users (lower(email));

CREATE TABLE user_roles (
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role       text NOT NULL CHECK (role IN ('owner', 'admin')),
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role)
);

CREATE TABLE refresh_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id);

CREATE TABLE dogs (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id          uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name              text NOT NULL,
  breed             text,
  birth_date        date,
  weight_kg         numeric(5, 2) CHECK (weight_kg > 0),
  energy_level      text CHECK (energy_level IN ('low', 'medium', 'high')),
  walking_notes     text,
  care_notes        text,
  emergency_contact text,
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX dogs_owner_idx ON dogs (owner_id);

CREATE TABLE walkers (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
  status             text NOT NULL DEFAULT 'pending'
                       CHECK (status IN ('pending', 'approved', 'rejected', 'suspended')),
  bio                text NOT NULL,
  experience         text,
  hourly_rate_minor  integer NOT NULL CHECK (hourly_rate_minor > 0),
  currency           text NOT NULL DEFAULT 'TRY' CHECK (currency = 'TRY'),
  service_center     geography(Point, 4326) NOT NULL,
  service_radius_km  numeric(5, 2) NOT NULL CHECK (service_radius_km > 0),
  timezone           text NOT NULL DEFAULT 'Europe/Istanbul',
  submitted_at       timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX walkers_service_center_gix ON walkers USING gist (service_center);
CREATE INDEX walkers_status_idx ON walkers (status);

-- Haftalık müsaitlik gezdiricinin yerel saatiyle yorumlanır. Başlangıç dahil, bitiş hariç.
CREATE TABLE availabilities (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  walker_id  uuid NOT NULL REFERENCES walkers (id) ON DELETE CASCADE,
  weekday    smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  start_time time NOT NULL,
  end_time   time NOT NULL,
  CHECK (start_time < end_time),
  -- Aynı gün içinde çakışan aralıklar kaydedilemez.
  EXCLUDE USING gist (
    walker_id WITH =,
    weekday WITH =,
    tsrange('2000-01-01'::date + start_time, '2000-01-01'::date + end_time, '[)') WITH &&
  )
);

-- Her başvuru kararı kimin verdiği ve gerekçesiyle saklanır.
CREATE TABLE walker_decisions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  walker_id   uuid NOT NULL REFERENCES walkers (id) ON DELETE CASCADE,
  from_status text,
  to_status   text NOT NULL,
  reason      text NOT NULL,
  decided_by  uuid REFERENCES users (id),
  decided_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX walker_decisions_walker_idx ON walker_decisions (walker_id, decided_at);
