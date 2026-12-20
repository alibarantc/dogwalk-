-- Aşama 4: yürüyüş. Başlatma ve teslim, canlı olaylar, sohbet, fotoğraf, olay kayıtları (SOS),
-- bildirim kuyruğu ve cihaz anahtarları.

ALTER TABLE bookings
  ADD COLUMN started_at   timestamptz,
  ADD COLUMN completed_at timestamptz,
  -- Interrupted veya NoShow gerekçesi.
  ADD COLUMN ended_reason text,
  ADD COLUMN ended_by     uuid REFERENCES users (id),
  ADD CONSTRAINT bookings_started_check CHECK (
    status NOT IN ('InProgress', 'Completed', 'Interrupted') OR started_at IS NOT NULL),
  ADD CONSTRAINT bookings_completed_check CHECK (status <> 'Completed' OR completed_at IS NOT NULL);

-- Bir gezdiricinin ve bir köpeğin aynı anda yalnız bir süren yürüyüşü olabilir.
-- Geciken teslim, planlanan bitiş geçmiş olsa bile yeni yürüyüşün başlamasını engeller.
CREATE UNIQUE INDEX bookings_one_active_walk_per_walker ON bookings (walker_id) WHERE status = 'InProgress';
CREATE UNIQUE INDEX bookings_one_active_walk_per_dog ON bookings (dog_id) WHERE status = 'InProgress';
CREATE INDEX bookings_accepted_start_idx ON bookings (start_at) WHERE status = 'Accepted';

-- Özel dosyalar. İçerik depolama arayüzünde tutulur, erişim süreli imzalı bağlantıyla verilir.
CREATE TABLE files (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id   uuid NOT NULL REFERENCES bookings (id) ON DELETE CASCADE,
  uploader_id  uuid NOT NULL REFERENCES users (id),
  content_type text NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes   integer NOT NULL CHECK (size_bytes > 0),
  storage_key  text NOT NULL UNIQUE,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- Yürüyüş olayları: konum, su, tuvalet, oyun, not ve fotoğraf.
-- Sıra numarasını sunucu verir. İstemcinin olay kimliği rezervasyon içinde tekildir,
-- böylece tekrar gönderilen olay ikinci kez yazılmaz.
CREATE TABLE booking_events (
  seq             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id      uuid NOT NULL REFERENCES bookings (id) ON DELETE CASCADE,
  client_event_id text NOT NULL CHECK (length(client_event_id) BETWEEN 8 AND 100),
  author_id       uuid NOT NULL REFERENCES users (id),
  type            text NOT NULL CHECK (type IN ('location', 'water', 'toilet', 'play', 'note', 'photo')),
  location        geography(Point, 4326),
  accuracy_m      real,
  note            text CHECK (length(note) <= 500),
  file_id         uuid REFERENCES files (id),
  recorded_at     timestamptz NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, client_event_id),
  CHECK (type <> 'location' OR location IS NOT NULL),
  CHECK (type <> 'photo' OR file_id IS NOT NULL)
);
CREATE INDEX booking_events_booking_seq_idx ON booking_events (booking_id, seq);

-- Rezervasyona bağlı sohbet.
CREATE TABLE messages (
  seq               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id        uuid NOT NULL REFERENCES bookings (id) ON DELETE CASCADE,
  sender_id         uuid NOT NULL REFERENCES users (id),
  client_message_id text NOT NULL CHECK (length(client_message_id) BETWEEN 8 AND 100),
  body              text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, sender_id, client_message_id)
);
CREATE INDEX messages_booking_seq_idx ON messages (booking_id, seq);

-- Olay kayıtları. SOS taraflarca açılır, `incident` yürüyüş sonlandırılınca otomatik açılır.
CREATE TABLE cases (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number               bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  booking_id           uuid NOT NULL REFERENCES bookings (id),
  kind                 text NOT NULL CHECK (kind IN ('sos', 'incident')),
  status               text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved')),
  reporter_id          uuid REFERENCES users (id),
  description          text CHECK (length(description) <= 1000),
  location             geography(Point, 4326),
  location_recorded_at timestamptz,
  assignee_id          uuid REFERENCES users (id),
  resolution           text CHECK (length(resolution) <= 2000),
  created_at           timestamptz NOT NULL DEFAULT now(),
  acknowledged_at      timestamptz,
  resolved_at          timestamptz,
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'resolved' OR resolution IS NOT NULL)
);
CREATE INDEX cases_open_idx ON cases (created_at) WHERE status <> 'resolved';
CREATE INDEX cases_booking_idx ON cases (booking_id);

-- Mobil bildirim anahtarları. Bir anahtar tek hesaba bağlıdır, başka hesapla kaydedilirse taşınır.
CREATE TABLE push_tokens (
  token        text PRIMARY KEY CHECK (length(token) BETWEEN 10 AND 300),
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  platform     text NOT NULL CHECK (platform IN ('ios', 'android', 'web')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_tokens_user_idx ON push_tokens (user_id);

-- Bildirim kuyruğu (outbox). Durum değişikliğiyle aynı veritabanı işleminde yazılır,
-- gönderim arka plan işinde yapılır. İçerikte adres, sağlık notu ve belge bilgisi bulunmaz.
CREATE TABLE notifications (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  booking_id uuid REFERENCES bookings (id) ON DELETE CASCADE,
  type       text NOT NULL,
  title      text NOT NULL,
  body       text NOT NULL,
  status     text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
  attempts   integer NOT NULL DEFAULT 0,
  last_error text,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at    timestamptz
);
CREATE INDEX notifications_pending_idx ON notifications (next_attempt_at) WHERE status = 'pending';
