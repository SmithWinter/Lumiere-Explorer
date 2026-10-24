import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";

import { UploadAdmissionException } from "./upload-admission.service";
import { UPLOAD_ACTIVE_WINDOW_MS } from "./upload-policy";
import { createUploadServices, GIB, testAdmin } from "./testing/upload-test-fixture";

const MIB = 1024 * 1024;
const alice = testAdmin("alice");
const bob = testAdmin("bob");

function request(ownerId: string, key: string, sizeBytes: number, overrides: Record<string, unknown> = {}) {
  return { key, ownerId, kind: "archify" as const, fileName: "flow.archify", sizeBytes, ...overrides };
}

async function rejection(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof UploadAdmissionException, "expected an admission rejection");
    return error;
  }
  assert.fail("expected the admission to be rejected");
}

test("rejects files over the limit of their kind with 413", async () => {
  const { admission } = createUploadServices();

  assert.equal((await rejection(admission.admit(request(alice.id, "a", 512 * MIB + 1)))).getStatus(), 413);
  assert.equal((await rejection(admission.admit(request(alice.id, "b", 2 * MIB + 1, { kind: "document", fileName: "notes.md" })))).getStatus(), 413);
  assert.equal((await rejection(admission.admit(request(alice.id, "c", 512 * MIB + 1, { kind: "backup", fileName: "backup.tar.gz" })))).getStatus(), 413);

  await admission.admit(request(alice.id, "d", 2 * MIB, { kind: "document", fileName: "notes.md" }));
  await admission.admit(request(alice.id, "e", 512 * MIB, { kind: "document", fileName: "guide.pdf" }));
});

test("tolerates multipart framing above the limit only when the overhead is declared", async () => {
  const { admission } = createUploadServices();

  await admission.admit(request(alice.id, "a", 512 * MIB + 1000, { overheadBytes: MIB }));
  assert.equal((await rejection(admission.admit(request(bob.id, "b", 512 * MIB + 1000)))).getStatus(), 413);
});

test("rejects with 507 when free space minus reservations cannot hold the file plus headroom", async () => {
  // Headroom is 200 MB for extraction plus 512 MB of margin.
  const { admission } = createUploadServices(1000 * MIB);

  await admission.admit(request(alice.id, "first", 200 * MIB));
  assert.equal(admission.reservedBytes(), 200 * MIB);
  const rejected = await rejection(admission.admit(request(bob.id, "second", 100 * MIB)));
  assert.equal(rejected.getStatus(), 507);

  admission.release("first");
  await admission.admit(request(bob.id, "second", 100 * MIB));
});

test("back-to-back creates cannot both claim the last slot or the same free space", async () => {
  const { admission } = createUploadServices(1000 * MIB);
  admission.freeBytes = async () => {
    await delay(5);
    return 1000 * MIB;
  };

  const sameDisk = await Promise.allSettled([
    admission.admit(request(alice.id, "x", 200 * MIB)),
    admission.admit(request(bob.id, "y", 200 * MIB)),
  ]);
  assert.deepEqual(sameDisk.map((result) => result.status), ["fulfilled", "rejected"]);
  assert.equal(((sameDisk[1] as PromiseRejectedResult).reason as UploadAdmissionException).getStatus(), 507);

  const roomy = createUploadServices(1024 * GIB);
  roomy.admission.freeBytes = async () => {
    await delay(5);
    return 1024 * GIB;
  };
  const sameAdmin = await Promise.allSettled([1, 2, 3, 4].map((index) => roomy.admission.admit(request(alice.id, `k${index}`, MIB))));
  assert.equal(sameAdmin.filter((result) => result.status === "fulfilled").length, 2);
  const busy = (sameAdmin.find((result) => result.status === "rejected") as PromiseRejectedResult).reason as UploadAdmissionException;
  assert.equal(busy.getStatus(), 503);
});

test("limits running uploads to two per admin and three on the server, with Retry-After", async () => {
  const { admission } = createUploadServices();
  await admission.admit(request(alice.id, "a1", MIB));
  await admission.admit(request(alice.id, "a2", MIB));

  const perAdmin = await rejection(admission.admit(request(alice.id, "a3", MIB)));
  assert.equal(perAdmin.getStatus(), 503);
  const headers = new Map<string, string>();
  perAdmin.applyHeaders({ setHeader: (name: string, value: string) => void headers.set(name, value) } as never);
  assert.equal(headers.get("Retry-After"), "30");

  await admission.admit(request(bob.id, "b1", MIB));
  const global = await rejection(admission.admit(request("carol", "c1", MIB)));
  assert.equal(global.getStatus(), 503);
  assert.equal(admission.activeCount(), 3);
});

test("an idle upload gives its slot and reserved space back after ten minutes", async () => {
  const { admission, clock } = createUploadServices(1000 * MIB);
  await admission.admit(request(alice.id, "idle", 200 * MIB));
  await admission.admit(request(alice.id, "busy", 10 * MIB));

  clock.current += UPLOAD_ACTIVE_WINDOW_MS - 1_000;
  admission.touch("busy", MIB);
  assert.equal((await rejection(admission.admit(request(alice.id, "third", MIB)))).getStatus(), 503);

  clock.current += 2_000;
  assert.equal(admission.activeCount(alice.id), 1);
  assert.equal(admission.reservedBytes(), 9 * MIB);
  await admission.admit(request(alice.id, "third", MIB));
});

test("completed, released and resumed uploads adjust the reservations", async () => {
  const { admission, clock } = createUploadServices(1000 * MIB);
  await admission.admit(request(alice.id, "upload", 100 * MIB));
  admission.touch("upload", 40 * MIB);
  assert.equal(admission.reservedBytes(), 60 * MIB);
  admission.release("upload");
  assert.equal(admission.activeCount(), 0);

  await admission.admit(request(alice.id, "stale", 100 * MIB));
  clock.current += UPLOAD_ACTIVE_WINDOW_MS + 1;
  await admission.readmit("stale", alice.id, 60 * MIB, "archify");
  assert.equal(admission.reservedBytes(), 60 * MIB);
  assert.equal(admission.activeCount(alice.id), 1);
});

test("keeps multipart uploads pinned until released and audits rejections without failing on audit errors", async () => {
  const { admission, clock, auditEvents } = createUploadServices();
  const ticket = await admission.admit(request(alice.id, "multipart", MIB, { pinned: true }));
  clock.current += 3 * UPLOAD_ACTIVE_WINDOW_MS;
  assert.equal(admission.activeCount(alice.id), 1);
  ticket.release();
  assert.equal(admission.activeCount(alice.id), 0);

  await rejection(admission.admit(request(alice.id, "big", 513 * MIB)));
  assert.deepEqual(auditEvents.map((event) => [event.action, event.entityKind, event.metadata?.reason]), [["upload.rejected", "upload", "too_large"]]);

  const failing = createUploadServices();
  (failing.audit as unknown as { record: () => never }).record = () => {
    throw new Error("audit unavailable");
  };
  assert.equal((await rejection(failing.admission.admit(request(alice.id, "big", 513 * MIB)))).getStatus(), 413);
});
