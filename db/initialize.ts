import type { D1DatabaseBinding } from "./index";

const schemaStatements = [
  `CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY NOT NULL,
    public_slug TEXT NOT NULL,
    management_token_hash TEXT NOT NULL,
    response_revision INTEGER NOT NULL DEFAULT 0,
    title TEXT NOT NULL,
    emoji TEXT NOT NULL,
    description TEXT,
    location TEXT,
    timezone TEXT NOT NULL,
    candidate_dates_json TEXT NOT NULL,
    daily_start_hour INTEGER NOT NULL,
    daily_end_hour INTEGER NOT NULL,
    duration_hours INTEGER NOT NULL,
    quorum INTEGER NOT NULL,
    host_email TEXT,
    status TEXT NOT NULL CHECK (status IN ('collecting', 'locked')),
    locked_start_at TEXT,
    locked_end_at TEXT,
    eventgo_event_id TEXT,
    converted_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS responses (
    id TEXT PRIMARY KEY NOT NULL,
    event_id TEXT NOT NULL,
    guest_identity_hash TEXT NOT NULL,
    display_name TEXT NOT NULL,
    rsvp TEXT NOT NULL CHECK (rsvp IN ('in', 'maybe', 'out')),
    available_slot_starts_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS invitations (
    id TEXT PRIMARY KEY NOT NULL,
    event_id TEXT NOT NULL,
    token_hash TEXT NOT NULL,
    guest_identity_hash TEXT NOT NULL,
    suggested_name TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS rate_limit_windows (
    bucket TEXT NOT NULL,
    key_hash TEXT NOT NULL,
    window_start TEXT NOT NULL,
    window_end TEXT NOT NULL,
    count INTEGER NOT NULL
  )`,
  "CREATE UNIQUE INDEX IF NOT EXISTS events_public_slug_unique ON events(public_slug)",
  "CREATE UNIQUE INDEX IF NOT EXISTS events_management_token_unique ON events(management_token_hash)",
  "CREATE UNIQUE INDEX IF NOT EXISTS responses_event_guest_unique ON responses(event_id, guest_identity_hash)",
  "CREATE UNIQUE INDEX IF NOT EXISTS invitations_token_unique ON invitations(token_hash)",
  "CREATE UNIQUE INDEX IF NOT EXISTS rate_limit_windows_bucket_key_window_unique ON rate_limit_windows(bucket, key_hash, window_start)",
] as const;

export function createDatabaseInitializer() {
  const initialized = new WeakMap<object, Promise<void>>();

  return async function initialize(database: D1DatabaseBinding): Promise<void> {
    const existing = initialized.get(database);
    if (existing) return existing;
    const initializing = database.batch(schemaStatements.map((statement) => database.prepare(statement))).then(() => undefined);
    initialized.set(database, initializing);
    try {
      await initializing;
    } catch (error) {
      initialized.delete(database);
      throw error;
    }
  };
}

const initializeDatabase = createDatabaseInitializer();

export function ensureDatabase(database: D1DatabaseBinding): Promise<void> {
  return initializeDatabase(database);
}
