import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { FileLoggerService, formatFileLogLine } from "./file-logger.service";

test("formats one safe plain-text line and filters sensitive fields", () => {
  const line = formatFileLogLine(
    "error",
    "HTTP\nContext",
    "request\nfailed",
    {
      message: "OTP 123456\nwith a newline",
      password: "should not be written",
      status: 401,
    },
    new Date("2026-10-11T00:00:00.000Z"),
  );

  assert.match(line, /^timestamp=2026-10-11T00:00:00\.000Z level=error context=HTTP_Context event=request_failed/);
  assert.match(line, /message="OTP \[REDACTED\] with a newline"/);
  assert.match(line, /status="401"/);
  assert.doesNotMatch(line, /password|should not be written|123456/);
  assert.equal(line.endsWith("\n"), true);
  assert.equal(line.slice(0, -1).includes("\n"), false);
});

test("creates the TXT log file and serializes concurrent appends", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "lumiere-file-logger-test-"));
  const logPath = path.join(directory, "logs", "lumiere-explorer.log.txt");
  const logger = FileLoggerService.forTesting(logPath);

  try {
    await logger.initialize();
    await access(logPath);

    for (let index = 0; index < 40; index += 1) {
      logger.logEvent("concurrent_write", { operation: `write-${index}` }, "Test");
    }
    await logger.flush();

    const lines = (await readFile(logPath, "utf8")).trim().split("\n");
    assert.equal(lines.length, 40);
    assert.equal(lines.every((line) => line.startsWith("timestamp=") && line.endsWith('"')), true);
    for (let index = 0; index < 40; index += 1) {
      assert.match(lines[index], new RegExp(`operation=\\"write-${index}\\"`));
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("rotates the log when it would exceed the size limit and keeps a bounded number of files", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "lumiere-log-rotation-"));
  try {
    const logPath = path.join(directory, "app.log.txt");
    const logger = FileLoggerService.forTesting(logPath, { maxFileBytes: 400, maxRotatedFiles: 2 });
    await logger.initialize();
    for (let index = 0; index < 30; index += 1) {
      logger.logEvent("rotation_check", { count: index });
    }
    await logger.flush();

    for (const file of [logPath, `${logPath}.1`, `${logPath}.2`]) {
      assert.ok((await stat(file)).size <= 400, `${file} stays within the limit`);
    }
    await assert.rejects(access(`${logPath}.3`), { code: "ENOENT" });
    const newest = await readFile(logPath, "utf8");
    assert.match(newest, /count="29"/, "the newest event is in the active file");
    const kept = [newest, await readFile(`${logPath}.1`, "utf8"), await readFile(`${logPath}.2`, "utf8")].join("");
    assert.doesNotMatch(kept, /count="0"/, "the oldest events were dropped with the oldest file");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
