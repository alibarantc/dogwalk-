-- Aşama 2: planlı rezervasyon. Teklif, talep, davet, ödeme provizyonu ve tekrar gönderim koruması.

-- Sunucu tarafından hesaplanan ve kısa süre geçerli fiyat teklifi.
CREATE TABLE quotes (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id            uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  dog_id              uuid NOT NULL REFERENCES dogs (id) ON DELETE CASCADE,
  walker_id           uuid NOT NULL REFERENCES walkers (id) ON DELETE CASCADE,
  mode                text NOT NULL CHECK (mode IN ('scheduled')),
  start_at            timestamptz NOT NULL,
  end_at              timestamptz NOT NULL,
  meeting_point       geography(Point, 4326) NOT NULL,
  meeting_address     text NOT NULL,
  hourly_rate_minor   integer NOT NULL,
  amount_minor        integer NOT NULL CHECK (amount_minor > 0),
  commission_bps      integer NOT NULL CHECK (commission_bps BETWEEN 0 AND 10000),
  commission_minor    integer NOT NULL,
  walker_amount_minor integer NOT NULL,
  currency            text NOT NULL DEFAULT 'TRY',
  expires_at          timestamptz NOT NULL,
  used_at             timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (start_at < end_at),
  CHECK (commission_minor + walker_amount_minor = amount_minor)
);
CREATE INDEX quotes_owner_idx ON quotes (owner_id);

CREATE TABLE bookings (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id            uuid NOT NULL REFERENCES users (id),
  dog_id              uuid NOT NULL REFERENCES dogs (id),
  -- Planlı talepte davet edilen gezdirici teklifte bellidir, atama kabul anında yapılır.
  walker_id           uuid REFERENCES walkers (id),
  quote_id            uuid NOT NULL UNIQUE REFERENCES quotes (id),
  mode                text NOT NULL CHECK (mode IN ('scheduled', 'instant')),
  status              text NOT NULL CHECK (status IN (
                        'Pending', 'Accepted', 'Rejected', 'Expired', 'Cancelled',
                        'NoShow', 'InProgress', 'Completed', 'Interrupted')),
  start_at            timestamptz NOT NULL,
  end_at              timestamptz NOT NULL,
  meeting_point       geography(Point, 4326) NOT NULL,
  meeting_address     text NOT NULL,
  amount_minor        integer NOT NULL,
  commission_bps      integer NOT NULL,
  commission_minor    integer NOT NULL,
  walker_amount_minor integer NOT NULL,
  currency            text NOT NULL DEFAULT 'TRY',
  cancel_reason       text,
  cancelled_by        uuid REFERENCES users (id),
  accepted_at         timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (start_at < end_at),
  CHECK (status IN ('Pending', 'Rejected', 'Expired', 'Cancelled') OR walker_id IS NOT NULL),
  -- Kabul edilmiş ve süren işler aynı gezdirici veya aynı köpek için çakışamaz.
  CONSTRAINT bookings_walker_no_overlap EXCLUDE USING gist (
    walker_id WITH =, tstzrange(start_at, end_at, '[)') WITH &&
  ) WHERE (status IN ('Accepted', 'InProgress')),
  CONSTRAINT bookings_dog_no_overlap EXCLUDE USING gist (
    dog_id WITH =, tstzrange(start_at, end_at, '[)') WITH &&
  ) WHERE (status IN ('Accepted', 'InProgress'))
);
CREATE INDEX bookings_owner_idx ON bookings (owner_id, start_at DESC);
CREATE INDEX bookings_walker_idx ON bookings (walker_id, start_at DESC);

CREATE TABLE invitations (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id   uuid NOT NULL REFERENCES bookings (id) ON DELETE CASCADE,
  walker_id    uuid NOT NULL REFERENCES walkers (id),
  status       text NOT NULL DEFAULT 'open'
                 CHECK (status IN ('open', 'accepted', 'rejected', 'expired', 'closed')),
  expires_at   timestamptz NOT NULL,
  responded_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, walker_id)
);
CREATE INDEX invitations_walker_open_idx ON invitations (walker_id) WHERE status = 'open';
CREATE INDEX invitations_expiry_idx ON invitations (expires_at) WHERE status = 'open';

-- Her durum değişikliği kimin yaptığı ve gerekçesiyle saklanır.
CREATE TABLE booking_transitions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id  uuid NOT NULL REFERENCES bookings (id) ON DELETE CASCADE,
  from_status text,
  to_status   text NOT NULL,
  actor_id    uuid REFERENCES users (id),
  reason      text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX booking_transitions_booking_idx ON booking_transitions (booking_id, created_at);

-- Ödeme işlemleri. Aşama 5'e kadar sağlayıcı 'simulated' olur.
CREATE TABLE payments (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id    uuid REFERENCES bookings (id),
  quote_id      uuid NOT NULL REFERENCES quotes (id),
  provider      text NOT NULL,
  provider_ref  text NOT NULL,
  kind          text NOT NULL CHECK (kind IN ('authorization')),
  status        text NOT NULL CHECK (status IN ('authorized', 'failed', 'voided', 'void_failed', 'captured')),
  amount_minor  integer NOT NULL,
  currency      text NOT NULL DEFAULT 'TRY',
  failure_code  text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_ref)
);
CREATE INDEX payments_booking_idx ON payments (booking_id);

-- Idempotency-Key: aynı anahtar ve içerikle tekrar gelen istek önceki yanıtı alır.
CREATE TABLE idempotency_keys (
  user_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  key             text NOT NULL,
  request_hash    text NOT NULL,
  response_status integer,
  response_body   jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);
