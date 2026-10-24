import { HttpException, HttpStatus } from "@nestjs/common";

import { appConfig } from "../config/app-config";

export type OtpRateLimitSettings = {
  windowMs: number;
  requestEmailLimit: number;
  requestAddressLimit: number;
  verifyAddressEmailLimit: number;
  maxBuckets: number;
};

type RateLimitBucket = {
  timestamps: number[];
  lastTouchedAt: number;
};

export function otpRateLimitSettings(env?: NodeJS.ProcessEnv): OtpRateLimitSettings {
  return appConfig(env).otp;
}

export class OtpRateLimitException extends HttpException {
  constructor(public readonly retryAfterSeconds: number) {
    super("Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau.", HttpStatus.TOO_MANY_REQUESTS);
  }
}

export class OtpRateLimiter {
  private readonly buckets = new Map<string, RateLimitBucket>();

  constructor(
    private readonly settings: OtpRateLimitSettings = otpRateLimitSettings(),
    private readonly now: () => number = () => Date.now(),
  ) {}

  consumeRequest(email: string, address: string) {
    this.consumeMany([
      { key: `request:email:${email}`, limit: this.settings.requestEmailLimit },
      { key: `request:ip:${this.normalizeAddress(address)}`, limit: this.settings.requestAddressLimit },
    ]);
  }

  consumeVerification(email: string, address: string) {
    this.consumeMany([
      { key: `verify:ip-email:${this.normalizeAddress(address)}:${email}`, limit: this.settings.verifyAddressEmailLimit },
    ]);
  }

  bucketCount() {
    return this.buckets.size;
  }

  private normalizeAddress(address: string) {
    const normalized = address.trim().toLowerCase();
    return normalized || "unknown";
  }

  private consumeMany(entries: Array<{ key: string; limit: number }>) {
    const now = this.now();
    this.prune(now);

    const decisions = entries.map((entry) => {
      const bucket = this.buckets.get(entry.key);
      const timestamps = (bucket?.timestamps ?? []).filter((timestamp) => now - timestamp < this.settings.windowMs);
      const oldestTimestamp = timestamps[0];
      return {
        ...entry,
        timestamps,
        retryAfterSeconds: oldestTimestamp === undefined
          ? 0
          : Math.max(1, Math.ceil((oldestTimestamp + this.settings.windowMs - now) / 1000)),
      };
    });

    const blocked = decisions.find((decision) => decision.timestamps.length >= decision.limit);
    if (blocked) {
      throw new OtpRateLimitException(blocked.retryAfterSeconds);
    }

    for (const decision of decisions) {
      this.buckets.set(decision.key, {
        timestamps: [...decision.timestamps, now],
        lastTouchedAt: now,
      });
    }
    this.trimToMaxBuckets();
  }

  private prune(now: number) {
    for (const [key, bucket] of this.buckets) {
      const timestamps = bucket.timestamps.filter((timestamp) => now - timestamp < this.settings.windowMs);
      if (timestamps.length === 0 && now - bucket.lastTouchedAt >= this.settings.windowMs) {
        this.buckets.delete(key);
        continue;
      }
      if (timestamps.length !== bucket.timestamps.length) {
        this.buckets.set(key, { timestamps, lastTouchedAt: now });
      }
    }
  }

  private trimToMaxBuckets() {
    while (this.buckets.size > this.settings.maxBuckets) {
      let oldestKey: string | undefined;
      let oldestTimestamp = Number.POSITIVE_INFINITY;
      for (const [key, bucket] of this.buckets) {
        if (bucket.lastTouchedAt < oldestTimestamp) {
          oldestKey = key;
          oldestTimestamp = bucket.lastTouchedAt;
        }
      }
      if (!oldestKey) {
        return;
      }
      this.buckets.delete(oldestKey);
    }
  }
}
