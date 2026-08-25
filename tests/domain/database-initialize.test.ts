import assert from "node:assert/strict";
import test from "node:test";
import { createDatabaseInitializer } from "../../db/initialize";

test("initializes private invitation storage once with explicit constraints", async () => {
  const sql: string[] = [];
  let batches = 0;
  const binding = {
    prepare(statement: string) {
      sql.push(statement);
      return { statement };
    },
    async batch(statements: unknown[]) {
      batches += 1;
      assert.equal(statements.length, 9);
      return [];
    },
  };
  const initialize = createDatabaseInitializer();

  await initialize(binding);
  await initialize(binding);

  assert.equal(batches, 1);
  const schema = sql.join("\n");
  for (const table of ["events", "responses", "invitations", "rate_limit_windows"]) {
    assert.match(schema, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`, "i"));
  }
  assert.match(schema, /events_public_slug_unique/i);
  assert.match(schema, /events_management_token_unique/i);
  assert.match(schema, /response_revision INTEGER NOT NULL DEFAULT 0/i);
  assert.match(schema, /invitations_token_unique/i);
  assert.match(schema, /responses_event_guest_unique/i);
  assert.match(schema, /FOREIGN KEY \(event_id\) REFERENCES events\(id\) ON DELETE CASCADE/i);
});

test("shares one in-flight initialization for a D1 binding", async () => {
  let batches = 0;
  let releaseBatch: (() => void) | undefined;
  const binding = {
    prepare(statement: string) {
      return { statement };
    },
    async batch() {
      batches += 1;
      await new Promise<void>((resolve) => {
        releaseBatch = resolve;
      });
      return [];
    },
  };
  const initialize = createDatabaseInitializer();
  const first = initialize(binding);
  const second = initialize(binding);

  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(batches, 1);
  releaseBatch?.();
  await Promise.all([first, second]);
});
