import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import type { DatabaseService } from "../database/database.service";
import { HealthService } from "./health.service";

function fakeDatabase(result: unknown, shouldThrow = false) {
  return {
    db: {
      prepare: () => ({
        get: () => {
          if (shouldThrow) {
            throw new Error("database unavailable");
          }
          return result;
        },
      }),
    },
  } as unknown as DatabaseService;
}

function withDataDirectory<T>(directory: string, callback: () => T) {
  const environment = process["env"];
  const previous = environment.WIKIEXPLORER_DATA_DIR;
  environment.WIKIEXPLORER_DATA_DIR = directory;
  try {
    return callback();
  } finally {
    if (previous === undefined) {
      delete environment.WIKIEXPLORER_DATA_DIR;
    } else {
      environment.WIKIEXPLORER_DATA_DIR = previous;
    }
  }
}

test("reports healthy readiness when SQLite and flow storage are available", () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "lumiere-health-"));
  mkdirSync(path.join(directory, "flows"));
  try {
    const service = new HealthService(fakeDatabase({ ok: 1 }));
    const result = withDataDirectory(directory, () => service.readiness());
    assert.deepEqual(result, {
      status: "ok",
      checks: { database: "ok", storage: "ok" },
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("reports unavailable readiness without exposing filesystem details", () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "lumiere-health-"));
  try {
    const service = new HealthService(fakeDatabase(null, true));
    const result = withDataDirectory(path.join(directory, "missing"), () => service.readiness());
    assert.deepEqual(result, {
      status: "unavailable",
      checks: { database: "failed", storage: "failed" },
    });
    assert.equal(JSON.stringify(result).includes(directory), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("liveness is independent from database and storage state", () => {
  const service = new HealthService(fakeDatabase(null, true));
  assert.deepEqual(service.liveness(), { status: "ok" });
});
