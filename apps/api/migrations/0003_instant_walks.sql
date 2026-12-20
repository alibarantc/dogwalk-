-- Aşama 3: Hemen Gezdir. Gezdiricinin çevrimiçi durumu ve gezdiricisi önceden belli olmayan anlık teklif.

-- Çevrimiçi durum süreli tutulur. İstemci açık kaldıkça yeniler, süre dolunca gezdirici çevrimdışı sayılır.
ALTER TABLE walkers ADD COLUMN online_until timestamptz;
CREATE INDEX walkers_online_idx ON walkers (online_until) WHERE status = 'approved';

-- Anlık teklifte gezdirici kabul anında belli olur. hourly_rate_minor sahibin onayladığı ortak saatlik ücrettir.
ALTER TABLE quotes ALTER COLUMN walker_id DROP NOT NULL;
ALTER TABLE quotes DROP CONSTRAINT quotes_mode_check;
ALTER TABLE quotes ADD CONSTRAINT quotes_mode_check CHECK (mode IN ('scheduled', 'instant'));
ALTER TABLE quotes ADD CONSTRAINT quotes_scheduled_walker_check CHECK (mode = 'instant' OR walker_id IS NOT NULL);
