import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

export interface D1DatabaseBinding {
  prepare(query: string): unknown;
  batch(statements: unknown[]): Promise<unknown[]>;
}

export function getDb(database: D1DatabaseBinding) {
  return drizzle(database as never, { schema });
}
