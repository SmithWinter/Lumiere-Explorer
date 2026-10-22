import assert from "node:assert/strict";
import { test } from "node:test";

import {
  assertProductionDevOtpDisabled,
  parseTrustedProxyHops,
} from "./proxy-settings";

test("uses no trusted proxy when the setting is missing or invalid", () => {
  assert.equal(parseTrustedProxyHops(undefined), 0);
  assert.equal(parseTrustedProxyHops(""), 0);
  assert.equal(parseTrustedProxyHops("-1"), 0);
  assert.equal(parseTrustedProxyHops("1 hop"), 0);
  assert.equal(parseTrustedProxyHops("9007199254740992"), 0);
});

test("accepts a non-negative safe integer for trusted proxy hops", () => {
  assert.equal(parseTrustedProxyHops("0"), 0);
  assert.equal(parseTrustedProxyHops("1"), 1);
  assert.equal(parseTrustedProxyHops(" 2 "), 2);
});

test("rejects development OTP exposure in production", () => {
  assert.throws(
    () => assertProductionDevOtpDisabled("production", "true"),
    /WIKIEXPLORER_EXPOSE_DEV_OTP must be false or unset in production/,
  );
  assert.doesNotThrow(() => assertProductionDevOtpDisabled("production", "false"));
  assert.doesNotThrow(() => assertProductionDevOtpDisabled("development", "true"));
});
