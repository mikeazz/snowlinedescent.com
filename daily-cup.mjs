const poolV1 = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const poolV2 = [...poolV1, 10];
const dayMilliseconds = 86_400_000;
const maxStageTime = 8_640_000;

export function readDailyCup(search) {
  const values = search.replace(/^\?/, "").split("&").map(part => {
    const separator = part.indexOf("=");
    return separator < 0 ? [part, ""] : [part.slice(0, separator), part.slice(separator + 1)];
  });
  const payloads = values.filter(([key]) => key === "cup");
  if (payloads.length === 0) return undefined;
  if (payloads.length !== 1 || values.some(([key]) => ["run", "course", "mode", "t"].includes(key))) return null;
  const encoded = payloads[0][1];
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(encoded) || encoded.length % 4 === 1) return null;
  const fields = atob(encoded.replace(/-/g, "+").replace(/_/g, "/")).split(":");
  if (fields.length !== 7) return null;
  const [format, , selection, rules] = fields;
  if (!["1", "2"].includes(format) || !/^[1-9][0-9]{0,6}$/.test(selection) || !["1", "2"].includes(rules))
    return null;
  const day = fields[1];
  if (!/^[0-9]{8}$/.test(day) || day.startsWith("0000")) return null;
  const iso = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`;
  const date = new Date(iso + "T00:00:00Z");
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== iso) return null;

  const ids = triplet(fields[4]);
  if (!ids || ids.some(id => id <= 0) || new Set(ids).size !== 3 || fields[4] !== ids.join(",")) return null;

  if (format === "1") {
    const pool = selection === "1" ? poolV1 : selection === "2" && rules === "2" ? poolV2 : null;
    if (!pool) return null;
    // The original links use the same date ordinal and three draws as the app.
    let state = +date / dayMilliseconds + 719163;
    const roster = [...pool];
    for (let i = 0; i < 3; i++) {
      state = state * 48271 % 2147483647;
      const pick = i + state % (roster.length - i);
      [roster[i], roster[pick]] = [roster[pick], roster[i]];
    }
    if (fields[4] !== roster.slice(0, 3).join(",")) return null;
  }
  const times = triplet(fields[5]);
  const continues = triplet(fields[6]);
  if (!times || !continues || times.some((time, i) => time > maxStageTime || time <= continues[i] * 200)) return null;
  return { date: iso, rules: Number(fields[3]), ids, times, continues, total: times.reduce((a, b) => a + b, 0) };
}

export function cupLinkAvailability(date, now = Date.now()) {
  const start = Date.parse(date + "T00:00:00Z");
  const deadline = start + 2 * dayMilliseconds;
  const status = now < start ? "upcoming" : now >= deadline ? "expired" : "open";
  return { status, deadline };
}

function triplet(value) {
  const fields = value.split(",");
  return fields.length === 3 && fields.every(field => /^[0-9]{1,7}$/.test(field)) ? fields.map(Number) : null;
}

export function challengeTime(cs) {
  return `${Math.floor(cs / 6000)}:${String(Math.floor(cs / 100) % 60).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
}
