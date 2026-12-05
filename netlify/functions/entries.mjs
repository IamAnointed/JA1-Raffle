import { getStore } from "@netlify/blobs";

// Each registration is its own key: "<time>_<base64url(name)>" -> no read-modify-write races,
// and listing needs only ONE call (names live in the keys). Winner flags live in one small state blob.
const reg = () => getStore({ name: "raffle-reg", consistency: "strong" });
const stt = () => getStore({ name: "raffle-state", consistency: "strong" });

const json = (d, s = 200) =>
  new Response(JSON.stringify(d), {
    status: s,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

const enc = (n) => Buffer.from(n, "utf8").toString("base64url");
const dec = (e) => Buffer.from(e, "base64url").toString("utf8");
const emptyState = () => ({ won: {}, lastWin: {} });

async function keys(store) {
  const { blobs } = await store.list();
  return blobs.map((b) => b.key).filter((k) => k.includes("_"));
}

async function all() {
  const [ks, st] = await Promise.all([keys(reg()), stt().get("s", { type: "json" })]);
  const s = st || emptyState();
  return ks
    .map((k) => {
      const i = k.indexOf("_");
      return { id: k, name: dec(k.slice(i + 1)), t: Number(k.slice(0, i)), won: !!s.won[k], lastWin: s.lastWin[k] || 0 };
    })
    .sort((a, b) => a.t - b.t);
}

export default async (req) => {
  if (req.method === "GET") return json({ entries: await all() });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const b = await req.json().catch(() => ({}));

  // Public: anyone with the QR can register
  if (b.action === "add") {
    const names = (Array.isArray(b.names) ? b.names : [b.name])
      .map((n) => String(n || "").trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 200);
    if (!names.length) return json({ error: "empty" }, 400);
    const existing = (await keys(reg())).map((k) => dec(k.slice(k.indexOf("_") + 1)).toLowerCase());
    const seen = new Set(existing);
    const fresh = [], dups = [];
    for (const n of names) {
      const k = n.toLowerCase();
      if (seen.has(k)) dups.push(n);
      else { seen.add(k); fresh.push(n); }
    }
    if (existing.length + fresh.length > 1000) return json({ error: "full" }, 429);
    const now = Date.now();
    await Promise.all(
      fresh.map((n, i) => reg().set(String(now + i).padStart(13, "0") + "_" + enc(n), "1"))
    );
    return json({ ok: true, added: fresh.length, dups });
  }

  // Admin only
  const pin = process.env.ADMIN_PIN;
  if (!pin || req.headers.get("x-admin-pin") !== pin) return json({ error: "unauthorized" }, 401);

  if (b.action === "patch") {
    const id = String(b.id), d = b.data || {};
    const s = (await stt().get("s", { type: "json" })) || emptyState();
    if (typeof d.won === "boolean") { if (d.won) s.won[id] = true; else delete s.won[id]; }
    if (typeof d.lastWin === "number") { if (d.lastWin) s.lastWin[id] = d.lastWin; else delete s.lastWin[id]; }
    await stt().setJSON("s", s);
    return json({ ok: true });
  }
  if (b.action === "remove") {
    await reg().delete(String(b.id));
    return json({ ok: true });
  }
  if (b.action === "restore") {
    await stt().setJSON("s", emptyState());
    return json({ ok: true });
  }
  if (b.action === "clear") {
    const ks = await keys(reg());
    await Promise.all(ks.map((k) => reg().delete(k)));
    await stt().setJSON("s", emptyState());
    return json({ ok: true });
  }
  return json({ error: "bad action" }, 400);
};

export const config = { path: "/api/entries" };
