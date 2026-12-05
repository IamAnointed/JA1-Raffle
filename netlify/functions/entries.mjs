import { getStore } from "@netlify/blobs";

const json = (d, s = 200) =>
  new Response(JSON.stringify(d), {
    status: s,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

async function all(store) {
  const { blobs } = await store.list();
  const rows = await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })));
  return rows.filter(Boolean).sort((a, b) => a.t - b.t);
}

export default async (req) => {
  const store = getStore("raffle");
  if (req.method === "GET") return json({ entries: await all(store) });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const b = await req.json().catch(() => ({}));

  // Public: anyone with the QR can register
  if (b.action === "add") {
    const name = String(b.name || "").trim().slice(0, 40);
    if (!name) return json({ error: "empty" }, 400);
    const list = await all(store);
    if (list.length >= 1000) return json({ error: "full" }, 429);
    if (list.some((e) => e.name.toLowerCase() === name.toLowerCase())) return json({ error: "dup" }, 409);
    const id = crypto.randomUUID();
    await store.setJSON(id, { id, name, won: false, t: Date.now() });
    return json({ ok: true });
  }

  // Admin only
  const pin = process.env.ADMIN_PIN;
  if (!pin || req.headers.get("x-admin-pin") !== pin) return json({ error: "unauthorized" }, 401);

  if (b.action === "patch") {
    const cur = await store.get(String(b.id), { type: "json" });
    if (!cur) return json({ error: "not found" }, 404);
    const d = b.data || {};
    const next = { ...cur };
    if (typeof d.won === "boolean") next.won = d.won;
    if (typeof d.lastWin === "number") next.lastWin = d.lastWin;
    await store.setJSON(cur.id, next);
    return json({ ok: true });
  }
  if (b.action === "remove") {
    await store.delete(String(b.id));
    return json({ ok: true });
  }
  return json({ error: "bad action" }, 400);
};

export const config = { path: "/api/entries" };
