import assert from "node:assert/strict";
import { test } from "node:test";
import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { SearchIndexQueryDto } from "./search-index.dto";

test("search query contract accepts bounded filters", async () => {
  const query = Object.assign(new SearchIndexQueryDto(), {
    q: "rollback guide",
    kind: "document",
    categoryId: "category-1",
    page: 2,
    limit: 20,
  });

  assert.deepEqual(await validate(query), []);
});

test("search query contract transforms pagination query strings to numbers", async () => {
  const query = plainToInstance(SearchIndexQueryDto, {
    q: "lumiere",
    page: "2",
    limit: "20",
  });

  assert.equal(query.page, 2);
  assert.equal(query.limit, 20);
  assert.deepEqual(await validate(query), []);
});

test("search query contract rejects unsupported or oversized values", async () => {
  const query = Object.assign(new SearchIndexQueryDto(), {
    q: "x".repeat(121),
    kind: "unsupported",
    page: 0,
    limit: 51,
  });

  assert.ok((await validate(query)).length > 0);
});
