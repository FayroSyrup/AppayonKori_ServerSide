import test from "node:test";
import assert from "node:assert/strict";
import { ObjectId } from "mongodb";
import { amount, fail, oid, safe, text } from "./utils.js";

test("text trims valid strings", () => {
  assert.equal(text("  AppayonKori  ", "Name"), "AppayonKori");
});

test("text rejects blank values with a client error", () => {
  assert.throws(() => text("  ", "Name"), (error) => error.status === 400);
});

test("oid converts valid MongoDB ids", () => {
  const id = "507f1f77bcf86cd799439011";
  assert.ok(oid(id) instanceof ObjectId);
  assert.equal(oid(id).toHexString(), id);
});

test("oid rejects malformed ids", () => {
  assert.throws(() => oid("not-an-object-id"), (error) => error.status === 400);
});

test("safe escapes regular-expression metacharacters", () => {
  assert.equal(safe("a.b[c]"), "a\\.b\\[c\\]");
});

test("fail preserves the requested HTTP status", () => {
  assert.throws(() => fail(403, "Forbidden"), (error) => error.status === 403 && error.message === "Forbidden");
});

test("amount normalizes valid values to two decimal places", () => {
  assert.equal(amount("500.129"), 500.13);
});

test("amount rejects zero, negative, infinite and non-numeric values", () => {
  for (const value of [0, -1, "Infinity", "not-money"]) {
    assert.throws(() => amount(value), (error) => error.status === 400);
  }
});
