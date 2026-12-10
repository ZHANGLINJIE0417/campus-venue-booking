import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const DEFAULT_SETTINGS = {
  min_advance_hours: '24',
  max_advance_days: '14',
  max_active_reservations_per_user: '3',
  pending_ttl_hours: '24',
  cancel_cutoff_hours: '2',
  checkin_before_minutes: '15',
  checkin_after_minutes: '15'
};

export function toSqlVal(v) {
  if (v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v;
}

export function openDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    fs.mkdirSync(dir, { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 10000;
    PRAGMA synchronous = NORMAL;
  `);
  initSchema(db);
  return db;
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      roles_json TEXT NOT NULL,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      failed_login_count INTEGER NOT NULL DEFAULT 0,
      locked_until_ts INTEGER,
      created_ts INTEGER NOT NULL,
      updated_ts INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      created_ts INTEGER NOT NULL,
      last_active_ts INTEGER NOT NULL,
      expires_ts INTEGER NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS venues (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      location TEXT NOT NULL,
      capacity INTEGER NOT NULL CHECK (capacity > 0),
      equipment_json TEXT NOT NULL DEFAULT '[]',
      description TEXT NOT NULL DEFAULT '',
      is_enabled INTEGER NOT NULL DEFAULT 1,
      created_ts INTEGER NOT NULL,
      updated_ts INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS venue_admins (
      user_id INTEGER NOT NULL,
      venue_id INTEGER NOT NULL,
      created_ts INTEGER NOT NULL,
      PRIMARY KEY (user_id, venue_id),
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (venue_id) REFERENCES venues(id)
    );

    CREATE TABLE IF NOT EXISTS open_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      venue_id INTEGER NOT NULL,
      rule_type TEXT NOT NULL CHECK (rule_type IN ('WEEKLY', 'DATE')),
      day_of_week INTEGER,
      specific_date TEXT,
      start_minute INTEGER NOT NULL,
      end_minute INTEGER NOT NULL,
      is_closed INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (venue_id) REFERENCES venues(id)
    );
    CREATE INDEX IF NOT EXISTS idx_open_rules_venue ON open_rules(venue_id, rule_type, day_of_week, specific_date);

    CREATE TABLE IF NOT EXISTS reservations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reservation_no TEXT NOT NULL UNIQUE,
      applicant_id INTEGER NOT NULL,
      venue_id INTEGER NOT NULL,
      applicant_name_snapshot TEXT NOT NULL,
      venue_name_snapshot TEXT NOT NULL,
      venue_code_snapshot TEXT NOT NULL,
      venue_location_snapshot TEXT NOT NULL,
      club_name TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      attendee_count INTEGER NOT NULL CHECK (attendee_count > 0),
      required_equipment_json TEXT NOT NULL DEFAULT '[]',
      start_ts INTEGER NOT NULL,
      end_ts INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('PENDING','APPROVED','REJECTED','CANCELLED','EXPIRED','CHECKED_IN','COMPLETED','NO_SHOW')),
      approval_deadline_ts INTEGER NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      idempotency_key TEXT NOT NULL,
      decision_reason TEXT,
      created_ts INTEGER NOT NULL,
      updated_ts INTEGER NOT NULL,
      CHECK (end_ts > start_ts),
      UNIQUE (applicant_id, idempotency_key),
      FOREIGN KEY (applicant_id) REFERENCES users(id),
      FOREIGN KEY (venue_id) REFERENCES venues(id)
    );
    CREATE INDEX IF NOT EXISTS idx_res_applicant ON reservations(applicant_id, status);
    CREATE INDEX IF NOT EXISTS idx_res_venue_time ON reservations(venue_id, start_ts, end_ts);
    CREATE INDEX IF NOT EXISTS idx_res_status_deadline ON reservations(status, approval_deadline_ts, start_ts, end_ts);

    CREATE TABLE IF NOT EXISTS closures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      venue_id INTEGER NOT NULL,
      start_ts INTEGER NOT NULL,
      end_ts INTEGER NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'RELEASED')),
      created_by INTEGER NOT NULL,
      created_ts INTEGER NOT NULL,
      released_by INTEGER,
      released_ts INTEGER,
      CHECK (end_ts > start_ts),
      FOREIGN KEY (venue_id) REFERENCES venues(id),
      FOREIGN KEY (created_by) REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_closures_venue ON closures(venue_id, status, start_ts, end_ts);

    CREATE TABLE IF NOT EXISTS occupancies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      venue_id INTEGER NOT NULL,
      start_ts INTEGER NOT NULL,
      end_ts INTEGER NOT NULL,
      source_type TEXT NOT NULL CHECK (source_type IN ('RESERVATION', 'CLOSURE')),
      source_id INTEGER NOT NULL,
      created_ts INTEGER NOT NULL,
      CHECK (end_ts > start_ts),
      UNIQUE (source_type, source_id),
      FOREIGN KEY (venue_id) REFERENCES venues(id)
    );
    CREATE INDEX IF NOT EXISTS idx_occupancies_venue_range ON occupancies(venue_id, start_ts, end_ts);

    CREATE TABLE IF NOT EXISTS reservation_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reservation_id INTEGER NOT NULL,
      from_status TEXT,
      to_status TEXT NOT NULL,
      actor_id INTEGER,
      actor_name TEXT NOT NULL,
      actor_type TEXT NOT NULL CHECK (actor_type IN ('USER', 'SYSTEM')),
      reason TEXT,
      created_ts INTEGER NOT NULL,
      FOREIGN KEY (reservation_id) REFERENCES reservations(id)
    );
    CREATE INDEX IF NOT EXISTS idx_history_res ON reservation_history(reservation_id, created_ts);

    CREATE TABLE IF NOT EXISTS checkins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reservation_id INTEGER NOT NULL UNIQUE,
      verifier_id INTEGER NOT NULL,
      verifier_name TEXT NOT NULL,
      checked_in_ts INTEGER NOT NULL,
      FOREIGN KEY (reservation_id) REFERENCES reservations(id),
      FOREIGN KEY (verifier_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_key TEXT NOT NULL,
      recipient_id INTEGER NOT NULL,
      reservation_id INTEGER,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      delivery_status TEXT NOT NULL CHECK (delivery_status IN ('PENDING', 'SENT', 'FAILED')),
      retry_count INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      created_ts INTEGER NOT NULL,
      sent_ts INTEGER,
      read_ts INTEGER,
      UNIQUE (event_key, recipient_id),
      FOREIGN KEY (recipient_id) REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_notif_recipient ON notifications(recipient_id, created_ts);
    CREATE INDEX IF NOT EXISTS idx_notif_delivery ON notifications(delivery_status, retry_count);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id TEXT NOT NULL,
      actor_id INTEGER,
      actor_name TEXT,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT,
      result TEXT NOT NULL,
      detail_json TEXT,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      created_ts INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_ts);

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_by INTEGER,
      updated_ts INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS task_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_type TEXT NOT NULL,
      status TEXT NOT NULL,
      summary TEXT NOT NULL,
      error_message TEXT,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      created_ts INTEGER NOT NULL
    );

    CREATE TRIGGER IF NOT EXISTS trg_occupancies_no_overlap_insert
    BEFORE INSERT ON occupancies
    BEGIN
      SELECT CASE
        WHEN EXISTS (
          SELECT 1 FROM occupancies
          WHERE venue_id = NEW.venue_id
            AND start_ts < NEW.end_ts
            AND NEW.start_ts < end_ts
        )
        THEN RAISE(ABORT, 'OCCUPANCY_OVERLAP')
      END;
    END;

    CREATE TRIGGER IF NOT EXISTS trg_occupancies_no_overlap_update
    BEFORE UPDATE ON occupancies
    BEGIN
      SELECT CASE
        WHEN EXISTS (
          SELECT 1 FROM occupancies
          WHERE venue_id = NEW.venue_id
            AND id != OLD.id
            AND start_ts < NEW.end_ts
            AND NEW.start_ts < end_ts
        )
        THEN RAISE(ABORT, 'OCCUPANCY_OVERLAP')
      END;
    END;

    CREATE TRIGGER IF NOT EXISTS trg_history_no_update
    BEFORE UPDATE ON reservation_history
    BEGIN
      SELECT RAISE(ABORT, 'RESERVATION_HISTORY_IMMUTABLE');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_history_no_delete
    BEFORE DELETE ON reservation_history
    BEGIN
      SELECT RAISE(ABORT, 'RESERVATION_HISTORY_IMMUTABLE');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_audit_no_update
    BEFORE UPDATE ON audit_logs
    BEGIN
      SELECT RAISE(ABORT, 'AUDIT_LOG_IMMUTABLE');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_audit_no_delete
    BEFORE DELETE ON audit_logs
    BEGIN
      SELECT RAISE(ABORT, 'AUDIT_LOG_IMMUTABLE');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_venues_no_delete_referenced
    BEFORE DELETE ON venues
    BEGIN
      SELECT CASE
        WHEN EXISTS (SELECT 1 FROM reservations WHERE venue_id = OLD.id)
          OR EXISTS (SELECT 1 FROM closures WHERE venue_id = OLD.id)
        THEN RAISE(ABORT, 'VENUE_HAS_HISTORY_RECORDS')
      END;
    END;
  `);

  const nowMs = Date.now();
  const upsertSetting = db.prepare(`
    INSERT OR IGNORE INTO system_settings (key, value, updated_by, updated_ts)
    VALUES (?, ?, NULL, ?)
  `);
  for (const [key, val] of Object.entries(DEFAULT_SETTINGS)) {
    upsertSetting.run(key, String(val), nowMs);
  }
}

export function getSettings(db) {
  const rows = db.prepare('SELECT key, value FROM system_settings').all();
  const map = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return {
    min_advance_hours: Number(map.min_advance_hours),
    max_advance_days: Number(map.max_advance_days),
    max_active_reservations_per_user: Number(map.max_active_reservations_per_user),
    pending_ttl_hours: Number(map.pending_ttl_hours),
    cancel_cutoff_hours: Number(map.cancel_cutoff_hours),
    checkin_before_minutes: Number(map.checkin_before_minutes),
    checkin_after_minutes: Number(map.checkin_after_minutes)
  };
}

export function withTransaction(db, fn) {
  const maxBusyRetries = 5;
  for (let attempt = 0; attempt <= maxBusyRetries; attempt++) {
    try {
      db.exec('BEGIN IMMEDIATE');
      break;
    } catch (err) {
      const msg = String(err && err.message ? err.message : err);
      if (msg.includes('SQLITE_BUSY') && attempt < maxBusyRetries) {
        continue;
      }
      throw err;
    }
  }
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}
