import type { D1DatabaseBinding } from "../../../db";
import { ensureDatabase } from "../../../db/initialize";
import { createD1EventsRepository } from "../events/repository";
import type { EventsRepository } from "../events/repository";

const retentionWindowMilliseconds = 90 * 24 * 60 * 60 * 1_000;

export function runRetention(repository: Pick<EventsRepository, "deleteEligibleEvents">, nowIso: string): Promise<number> {
  const cutoffIso = new Date(Date.parse(nowIso) - retentionWindowMilliseconds).toISOString();
  return repository.deleteEligibleEvents(cutoffIso);
}

export async function runScheduledRetention(
  database: D1DatabaseBinding,
  nowIso: string,
  log: (...values: unknown[]) => void = console.info,
): Promise<number> {
  await ensureDatabase(database);
  const deletedCount = await runRetention(createD1EventsRepository(database), nowIso);
  log({ deletedCount });
  return deletedCount;
}
