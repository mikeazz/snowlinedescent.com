import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { readDailyCup, challengeTime } from "../daily-cup.mjs";

const encode = text => "?cup=" + Buffer.from(text).toString("base64url");
const golden = "1:20261225:1:1:1,9,5:1834,2013,3802:3,0,4";
test("archived fixture matches the app lineup and exact stage sum", () => {
  const cup = readDailyCup(encode(golden));
  assert.deepEqual(cup, { date: "2026-12-25", ids: [1, 9, 5], times: [1834, 2013, 3802],
    continues: [3, 0, 4], total: 7649 });
  assert.equal(challengeTime(cup.total), "1:16.49");
  assert.deepEqual(readDailyCup(encode("1:20261226:1:1:5,3,9:1,2,3:0,0,0")).ids, [5, 3, 9]);
});

test("rejects malformed, impossible, mixed, and unsupported Cup payloads", () => {
  for (const invalid of [golden.replace("1:2026", "2:2026"), golden.replace("25:1:1", "25:2:1"),
    golden.replace("25:1:1", "25:1:2"), golden.replace("20261225", "20260230"),
    golden.replace("1,9,5", "1,1,5"), golden.replace("1,9,5", "1,5,9"),
    golden.replace("1,9,5", "1,9,10"), golden.replace("1834", "0"), golden.replace("1834", "600"),
    golden.replace("1834", "8640001"), golden.replace("3,0,4", "3,0"), golden.replace("3,0,4", "-3,0,4")])
    assert.equal(readDailyCup(encode(invalid)), null, invalid);
  for (const invalid of ["?cup", "?cup=bad!", "?cup=a", "?cup=" + "A".repeat(129),
    encode(golden) + "&cup=x", encode(golden) + "&run=x"])
    assert.equal(readDailyCup(invalid), null, invalid);
});

test("existing associated paths and single-run formats still render", async () => {
  const layout = readFileSync(new URL("../_layouts/run-challenge.html", import.meta.url), "utf8");
  const association = JSON.parse(readFileSync(new URL("../.well-known/apple-app-site-association", import.meta.url), "utf8"));
  assert.match(JSON.stringify(association), /\/challenge\//);
  assert.match(JSON.stringify(association), /\/qa-challenge\//);
  assert.match(layout, /https:\/\/apps.apple.com\/app\/snowline-descent\/id6844191271/);
  const script = layout.split('<script type="module">')[1].split("</script>")[0].replace(/^.*import .*$/m, "");
  function render(search) {
    const nodes = new Map();
    const element = () => ({ hidden: true, append() {} });
    const document = { createElement: element, querySelector(id) {
      if (!nodes.has(id)) nodes.set(id, element());
      return nodes.get(id);
    } };
    new Function("document", "location", "readDailyCup", "challengeTime", script)(document, { search }, readDailyCup, challengeTime);
    return nodes;
  }
  for (const search of ["?course=course_1&mode=normal&t=1234", "?run=" + Buffer.from("1:course_1:normal:1234").toString("base64url")]) {
    assert.equal(render(search).get("#time").textContent, "0:12.34");
    assert.equal(readDailyCup(search), undefined);
  }
  assert.equal(render(encode(golden)).get("#cup-total").textContent, "1:16.49");
  assert.equal(render("?cup=invalid!").get("#cup-invalid").hidden, false);
});
