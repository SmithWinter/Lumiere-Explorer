import assert from "node:assert/strict";
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { test } from "node:test";

import { HtmlHeadInjector, type HtmlHeadInjectorOptions } from "./html-head-injector";

const MARKUP = "<style data-lumiere-flow-player-controls>.x{}</style>";

async function run(chunks: (string | Buffer)[], options: HtmlHeadInjectorOptions = {}) {
  const output: Buffer[] = [];
  await pipeline(
    Readable.from(chunks.map((chunk) => Buffer.from(chunk)), { objectMode: false }),
    new HtmlHeadInjector({ markup: MARKUP, ...options }),
    new Writable({
      write(chunk: Buffer, _encoding, callback) {
        output.push(chunk);
        callback();
      },
    }),
  );
  return Buffer.concat(output).toString("utf8");
}

test("inserts the markup right before the first closing head tag", async () => {
  const html = await run(["<html><head><title>a</title></head><body></head></body></html>"]);
  assert.equal(html, `<html><head><title>a</title>${MARKUP}</head><body></head></body></html>`);
});

test("finds a closing head tag split across chunks at every boundary", async () => {
  const source = "<html><head><title>x</title></head><body>y</body></html>";
  const expected = `<html><head><title>x</title>${MARKUP}</head><body>y</body></html>`;
  for (let split = 1; split < source.length; split += 1) {
    assert.equal(await run([source.slice(0, split), source.slice(split)]), expected, `split at ${split}`);
  }
  assert.equal(await run(source.split("")), expected);
});

test("matches an upper-case closing head tag", async () => {
  assert.equal(await run(["<HTML><HEAD></HEAD><BODY></BODY></HTML>"]), `<HTML><HEAD>${MARKUP}</HEAD><BODY></BODY></HTML>`);
});

test("keeps multi-byte characters intact around the insertion point", async () => {
  const source = Buffer.from("<head><title>Sơ đồ quy trình</title></head>", "utf8");
  const middle = source.indexOf(Buffer.from("đ"));
  const html = await run([source.subarray(0, middle + 1), source.subarray(middle + 1)]);
  assert.equal(html, `<head><title>Sơ đồ quy trình</title>${MARKUP}</head>`);
});

test("leaves the document untouched when the markup marker is already present", async () => {
  const source = `<head>${MARKUP}</head><body></body>`;
  assert.equal(await run([source]), source);
  const split = source.indexOf("lumiere") + 3;
  assert.equal(await run([source.slice(0, split), source.slice(split)]), source);
});

test("passes data through when no closing head tag exists", async () => {
  const source = "<html><body>no head here</body></html>";
  assert.equal(await run([source.slice(0, 10), source.slice(10)]), source);
});

test("stops scanning after the limit so later head tags are not modified", async () => {
  const filler = "a".repeat(64);
  const source = `<html>${filler}${filler}</head>`;
  assert.equal(await run([source.slice(0, 40), source.slice(40, 80), source.slice(80)], { maxScanBytes: 64 }), source);
});
