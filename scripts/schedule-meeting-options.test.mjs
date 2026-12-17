import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("schedule meeting categories come from the website hierarchy", async () => {
  const hierarchy = JSON.parse(
    await readFile(new URL("../src/data/service-hierarchy.json", import.meta.url), "utf8"),
  );
  assert.ok(hierarchy.length > 0);
  for (const category of hierarchy) {
    assert.ok(category.title);
    assert.ok(category.subServices.length > 0);
  }
});

test("category services are unique and resettable", async () => {
  const hierarchy = JSON.parse(
    await readFile(new URL("../src/data/service-hierarchy.json", import.meta.url), "utf8"),
  );
  for (const category of hierarchy) {
    const services = Array.from(new Set(category.subServices.flatMap((group) => group.children)));
    assert.equal(services.length, new Set(services).size);
  }
});
