import type { EventsRepository } from "../events/repository";

export type RateLimitRequest = {
  bucket: string;
  keyHash: string;
  limit: number;
  windowSeconds: number;
};

export class RateLimiter {
  constructor(
    private readonly repository: Pick<EventsRepository, "consumeRateLimit">,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async consume(input: RateLimitRequest): Promise<boolean> {
    if (input.bucket.trim() === "") throw new Error("Rate-limit bucket is required.");
    if (input.keyHash.trim() === "") throw new Error("Rate-limit key hash is required.");
    if (!Number.isSafeInteger(input.limit) || input.limit < 1) throw new Error("Rate-limit limit must be a positive integer.");
    if (!Number.isSafeInteger(input.windowSeconds) || input.windowSeconds < 1) {
      throw new Error("Rate-limit window must be a positive number of seconds.");
    }

    const now = this.now().getTime();
    if (!Number.isFinite(now)) throw new Error("Rate-limit clock returned an invalid date.");
    const windowMs = input.windowSeconds * 1_000;
    const startMs = Math.floor(now / windowMs) * windowMs;

    return this.repository.consumeRateLimit(
      input.bucket,
      input.keyHash,
      new Date(startMs).toISOString(),
      new Date(startMs + windowMs).toISOString(),
      input.limit,
    );
  }
}
