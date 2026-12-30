import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { readDailyCup, challengeTime, cupLinkAvailability } from "../daily-cup.mjs";

const encode = text => "?cup=" + Buffer.from(text).toString("base64url");
const mirror = "1:20270113:2:2:3,10,4:1000,2000,3000:0,0,0";
const golden = "1:20261225:1:1:1,9,5:1834,2013,3802:3,0,4";
test("archived fixture matches the app lineup and exact stage sum", () => {
  const cup = readDailyCup(encode(golden));
  assert.deepEqual(cup, { date: "2026-12-25", rules: 1, ids: [1, 9, 5], times: [1834, 2013, 3802],
    continues: [3, 0, 4], total: 7649 });
  assert.equal(challengeTime(cup.total), "1:16.49");
  assert.deepEqual(readDailyCup(encode("1:20261226:1:1:5,3,9:1,2,3:0,0,0")).ids, [5, 3, 9]);
});

test("can preview new pool links while the initial schedule keeps the baseline active", () => {
  assert.deepEqual(readDailyCup(encode(mirror)).ids, [3, 10, 4]);
  assert.equal(readDailyCup(encode(mirror.replace(":2:2:", ":2:1:"))), null);
  const schedule = JSON.parse(readFileSync(new URL("../daily-cup-schedule.json", import.meta.url), "utf8"));
  assert.equal(schedule.schema, 1);
  assert.ok(Array.isArray(schedule.pools));
});

test("embedded links use the sender’s ordered lineup across app versions", () => {
  const future = "2:20270113:3:2:9,1,5:1000,2000,3000:0,0,0";
  assert.deepEqual(readDailyCup(encode(future)).ids, [9, 1, 5]);
  assert.deepEqual(readDailyCup(encode(future.replace("9,1,5", "9,1,11"))).ids, [9, 1, 11]);
  assert.equal(readDailyCup(encode(future.replace("9,1,5", "9,1,9"))), null);
  assert.equal(readDailyCup(encode(future.replace(":3:2:", ":3:3:"))), null);
});

test("the link stays open through the next UTC day regardless of timezone", () => {
  const cup = readDailyCup(encode(golden));
  for (const instant of ["2026-12-25T23:59:00Z", "2026-12-26T00:00:00Z", "2026-12-26T15:59:59.999-08:00"])
    assert.equal(cupLinkAvailability(cup.date, Date.parse(instant)).status, "open");
  assert.equal(cupLinkAvailability(cup.date, Date.parse("2026-12-27T10:00:00+10:00")).status, "expired");
  assert.equal(cupLinkAvailability(cup.date, Date.parse("2026-12-24T23:59:59Z")).status, "upcoming");
});

test("rejects malformed, impossible, mixed, and unsupported Cup payloads", () => {
  for (const invalid of [golden.replace("1:2026", "3:2026"), golden.replace("25:1:1", "25:2:1"),
    golden.replace("25:1:1", "25:1:3"), golden.replace("20261225", "20260230"),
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
  const store = new URL(layout.match(/<a class="download" href="([^"]+)"/)[1].replaceAll("&amp;", "&"));
  assert.equal(store.origin, "https://apps.apple.com");
  assert.equal(store.pathname, "/app/apple-store/id6844191271");
  assert.equal(store.searchParams.get("pt"), "129650247");
  assert.equal(store.searchParams.get("ct"), "web-challenge");
  assert.equal(store.searchParams.get("mt"), "8");
  const script = layout.split('<script type="module">')[1].split("</script>")[0].replace(/^.*import .*$/m, "");
  function render(search, now = Date.parse("2026-12-26T12:00:00Z")) {
    const nodes = new Map();
    const element = () => ({ hidden: true, children: [], append(child) { this.children.push(child); } });
    const document = { createElement: element, querySelector(id) {
      if (!nodes.has(id)) nodes.set(id, element());
      return nodes.get(id);
    } };
    new Function("document", "location", "readDailyCup", "challengeTime", "cupLinkAvailability", script)
      (document, { search }, readDailyCup, challengeTime, date => cupLinkAvailability(date, now));
    return nodes;
  }
  for (const search of ["?course=course_1&mode=normal&t=1234", "?run=" + Buffer.from("1:course_1:normal:1234").toString("base64url")]) {
    assert.equal(render(search).get("#time").textContent, "0:12.34");
    assert.equal(readDailyCup(search), undefined);
  }
  assert.equal(render(encode(golden)).get("#cup-total").textContent, "1:16.49");
  assert.match(render(encode(golden)).get("#cup-rules").textContent, /Gear is cosmetic/);
  const equipped = encode(golden.replace("25:1:1", "25:1:2"));
  assert.equal(readDailyCup(equipped).rules, 2);
  assert.equal(readDailyCup(equipped).total, 7649);
  assert.match(render(equipped).get("#cup-rules").textContent, /Equipped gear effects apply/);
  assert.equal(render(encode(mirror), Date.parse("2027-01-13T12:00:00Z")).get("#cup-total").textContent, "1:00.00");
  const embedded = render(encode("2:20270113:3:2:9,1,5:1000,2000,3000:0,0,0"), Date.parse("2027-01-13T12:00:00Z"));
  assert.equal(embedded.get("#daily-cup").hidden, false);
  assert.equal(embedded.get("#cup-total").textContent, "1:00.00");
  assert.equal(render("?cup=invalid!").get("#cup-invalid").hidden, false);
  const expired = render(encode(golden), Date.parse("2026-12-27T00:00:00Z"));
  assert.equal(expired.get("h1").textContent, "Past Daily Cup");
  assert.equal(expired.get("#daily-cup").hidden, false);
  assert.equal(expired.get("#cup-total").textContent, "1:16.49");
  assert.equal(expired.get("#cup-total-label").textContent, "total time");
  assert.equal(expired.get("#cup-splits").children.length, 3);
});
