-- Benutzername fürs Profil und Tageszähler für die kostenlosen Versuche.
-- free_used zählt ab jetzt die Versuche am Tag free_day (Datum in Europe/Berlin, JJJJ-MM-TT).

ALTER TABLE users ADD COLUMN username TEXT;
ALTER TABLE users ADD COLUMN free_day TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(lower(username));
