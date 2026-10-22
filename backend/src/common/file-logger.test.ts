import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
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
