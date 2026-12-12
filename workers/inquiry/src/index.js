const FIELDS = [
  ["kind", "Type of project"], ["project", "Project"], ["county", "County"], ["size", "Rough size"], ["budget", "Rough budget"],
  ["timeline", "Hopes to start"], ["survey", "Has a survey"], ["name", "Name"], ["email", "Email"],
  ["phone", "Phone"], ["reach", "Best way and time"], ["heard", "Heard about JKA from"], ["notes", "Anything else"],
];
const clean = (v, n = 3000) => String(v || "").replace(/[\r\0]/g, "").trim().slice(0, n);
const oneLine = (v) => clean(v, 200).replace(/\n/g, " ");

// Per-address rate limit (security review 12 Dec 2026, S32): at most LIMIT inquiries an hour from one address, counted in the
// Cache API of the data centre that takes the request (no KV or binding needed; best effort, not a global count). The address is
// kept only as a hash in the cache key.
const LIMIT = 5, WINDOW_S = 3600;
async function overLimit(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "";
  if (!ip || typeof caches === "undefined") return false;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("jka-inquiry:" + ip));
  const id = [...new Uint8Array(digest)].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
  const hour = Math.floor(Date.now() / 1000 / WINDOW_S);
  const key = new Request(`https://jameskehlarchitects.com/__inquiry_rate/${id}/${hour}`);
  const cache = caches.default;
  const hit = await cache.match(key);
  const n = hit ? parseInt(await hit.text(), 10) || 0 : 0;
  if (n >= LIMIT) return true;
  await cache.put(key, new Response(String(n + 1), { headers: { "Cache-Control": `max-age=${WINDOW_S}` } }));
  return false;
}

export default {
  async fetch(request, env) {
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
    const wantsJson = (request.headers.get("Accept") || "").includes("application/json");
    const done = (ok, status = 200) => wantsJson
      ? Response.json({ ok }, { status })
      : ok ? Response.redirect(new URL("/inquiry/thanks/", request.url).toString(), 303)
           : new Response("Sorry, that did not go through. Please email james@jameskehlarchitects.com or call 740-258-7575.", { status });

    let form;
    try { form = await request.formData(); } catch { return done(false, 400); }
    if (clean(form.get("website"))) return done(true);               // honeypot: quietly accept bots
    const email = oneLine(form.get("email"));
    if (!clean(form.get("project")) || !oneLine(form.get("name")) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return done(false, 400);

    const body = FIELDS.map(([k, label]) => `${label}: ${clean(form.get(k)) || "-"}`).join("\n\n")
      + `\n\n--\nSent from the inquiry form at jameskehlarchitects.com on ${new Date().toISOString()}.`;
    const subject = `New inquiry: ${oneLine(form.get("kind")) ? oneLine(form.get("kind")) + ", " : ""}${oneLine(form.get("county")) || "Ohio"}, ${oneLine(form.get("name"))}`;
    try { if (await overLimit(request)) return done(false, 429); } catch (e) { console.log("rate check failed", e && e.message); }
    try {
      // Relay to the Apps Script web app in James's Google account, which emails the inquiry to him.
      const r = await fetch(env.SCRIPT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: env.RELAY_TOKEN, subject, body, replyTo: email }),
        redirect: "follow",
      });
      const res = await r.json().catch(() => ({}));
      if (!res.ok) throw new Error("relay said " + JSON.stringify(res));
      return done(true);
    } catch (e) {
      console.log("relay failed", e && e.message);
      return done(false, 502);
    }
  },
};
