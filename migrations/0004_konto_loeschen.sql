-- Konto löschen: Nutzer beantragen die Löschung, nach 24 Stunden entfernt der Worker das Konto.
-- delete_at: Unix-Sekunden, ab wann das Konto gelöscht wird. NULL = keine Löschung beantragt.
ALTER TABLE users ADD COLUMN delete_at INTEGER;
CREATE INDEX IF NOT EXISTS idx_users_delete_at ON users(delete_at);
