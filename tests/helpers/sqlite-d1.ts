import { DatabaseSync, type SQLInputValue } from "node:sqlite";

type Result = {
  meta: { changes: number };
  results?: Record<string, unknown>[];
};

class SqliteD1Statement {
  private bindings: SQLInputValue[] = [];

  constructor(
    private readonly database: DatabaseSync,
    private readonly sql: string,
  ) {}

  bind(...values: unknown[]): SqliteD1Statement {
    this.bindings = values as SQLInputValue[];
    return this;
  }

  async first<T>(): Promise<T | null> {
    return (this.database.prepare(this.sql).get(...this.bindings) as T | undefined) ?? null;
  }

  async all<T>(): Promise<{ results: T[] }> {
    return { results: this.database.prepare(this.sql).all(...this.bindings) as T[] };
  }

  async run(): Promise<Result> {
    return this.execute();
  }

  execute(): Result {
    if (/^\s*(SELECT|PRAGMA|WITH)\b/i.test(this.sql)) {
      return {
        meta: { changes: 0 },
        results: this.database.prepare(this.sql).all(...this.bindings) as Record<string, unknown>[],
      };
    }
    const result = this.database.prepare(this.sql).run(...this.bindings);
    return { meta: { changes: Number(result.changes) } };
  }
}

export class SqliteD1Binding {
  private readonly database = new DatabaseSync(":memory:");

  prepare(sql: string): SqliteD1Statement {
    return new SqliteD1Statement(this.database, sql);
  }

  async batch(statements: unknown[]): Promise<Result[]> {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const results = statements.map((statement) => (statement as SqliteD1Statement).execute());
      this.database.exec("COMMIT");
      return results;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }
}
