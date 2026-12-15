const FIELDS = [
  ["kind", "Type of project"], ["project", "Project"], ["county", "County"], ["size", "Rough size"], ["budget", "Rough budget"],
  ["timeline", "Hopes to start"], ["survey", "Has a survey"], ["name", "Name"], ["email", "Email"],
  ["phone", "Phone"], ["reach", "Best way and time"], ["heard", "Heard about JKA from"], ["ai_ask", "What they asked the AI"], ["notes", "Anything else"],
];
const clean = (v, n = 3000) => String(v || "").replace(/[\r\0]/g, "").trim().slice(0, n);
const oneLine = (v) => clean(v, 200).replace(/\n/g, " ");

// Where the visitor first came from (js/src.js on every page, 14 Dec 2026), read into a Pipeline channel:
// website, listing (Google Business Profile), ai (an AI assistant), referral, outreach. The form's own "heard" answer wins.
const AI = /(^|\.)(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|copilot\.microsoft\.com|gemini\.google\.com|you\.com|meta\.ai)$/;
function channelOf(ref, utm, heard) {
  const h = heard.toLowerCase(), u = utm.toLowerCase(), r = ref.toLowerCase();
  if (h.includes("ai assistant")) return "ai";
  if (h.includes("google maps")) return "listing";
  if (h.includes("builder") || h.includes("friend") || h.includes("past client")) return "referral";
  if (/chatgpt|openai|perplexity|claude|copilot|gemini/.test(u) || AI.test(r)) return "ai";
  if (/gbp|google.?business|maps|listing/.test(u) || /^maps\.google\./.test(r)) return "listing";
  if (/outreach|email/.test(u)) return "outreach";
  if (r && !/(^|\.)google\.|(^|\.)bing\.com$|duckduckgo\.com$|yahoo\.com$/.test(r)) return "referral";
  return "website";
}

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

    const ref = oneLine(form.get("src_ref")), utm = oneLine(form.get("src_utm"));
    const found = [
      `Channel: ${channelOf(ref, utm, oneLine(form.get("heard")))}`,
      `First page seen: ${oneLine(form.get("src_page")) || "-"}${oneLine(form.get("src_date")) ? " on " + oneLine(form.get("src_date")) : ""}`,
      `Came from: ${ref || "typed the address, a bookmark or an app (no referrer)"}`,
    ].concat(utm ? [`Link tag: ${utm}`] : []).join("\n");
    const body = FIELDS.map(([k, label]) => `${label}: ${clean(form.get(k)) || "-"}`).join("\n\n")
      + `\n\n--\nHow they found JKA (for the Pipeline)\n${found}`
      + `\n\n--\nSent from the inquiry form at jameskehlarchitects.com on ${new Date().toISOString()}.`;
    const subject = `New inquiry: ${oneLine(form.get("kind")) ? oneLine(form.get("kind")) + ", " : ""}${oneLine(form.get("county")) || "Ohio"}, ${oneLine(form.get("name"))}`;
    try { if (await overLimit(request)) return done(false, 429); } catch (e) { console.log("rate check failed", e && e.message); }
    try {
      // Relay to the Apps Script web app in James's Google account, which emails the inquiry to him.
      const r = await fetch(env.SCRIPT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: env.RELAY_TOKEN, subject, body, replyTo: email }),
        redirect: "manual",
      });
      // Apps Script answers a POST with a 302 to script.googleusercontent.com, which must be read with a GET; following it
      // as a POST lands on "Page Not Found", which is why every inquiry failed until 15 Dec 2026.
      const loc = r.status >= 300 && r.status < 400 ? r.headers.get("Location") : null;
      const out = loc ? await fetch(loc, { redirect: "follow" }) : r;
      const res = await out.json().catch(() => ({}));
      if (!res.ok) throw new Error("relay said " + JSON.stringify(res));
      return done(true);
    } catch (e) {
      console.log("relay failed", e && e.message);
      return done(false, 502);
    }
  },
};
