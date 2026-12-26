const FIELDS = [
  ["kind", "Type of project"], ["project", "Project"], ["county", "County"], ["size", "Rough size"], ["budget", "Rough budget"],
  ["timeline", "Hopes to start"], ["survey", "Has a survey"], ["name", "Name"], ["email", "Email"],
  ["phone", "Phone"], ["reach", "Best way and time"], ["heard", "Heard about JKA from"], ["notes", "Anything else"],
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

// Relay to the Apps Script web app in James's Google account, which emails the message to him.
async function relay(env, message) {
  const r = await fetch(env.SCRIPT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: env.RELAY_TOKEN, ...message }),
    redirect: "manual",
  });
  // Apps Script answers a POST with a 302 to script.googleusercontent.com, which must be read with a GET; following it
  // as a POST lands on "Page Not Found", which is why every inquiry failed until 15 Dec 2026.
  const loc = r.status >= 300 && r.status < 400 ? r.headers.get("Location") : null;
  const out = loc ? await fetch(loc, { redirect: "follow" }) : r;
  const res = await out.json().catch(() => ({}));
  if (!res.ok) throw new Error("relay said " + JSON.stringify(res));
}

// Plan Shop sign-ups (/plan-shop/ and each plan's page): an email address and nothing else, emailed to James with the subject
// "Plan Shop sign-up" so they can be found together when the plans go on sale. Not an inquiry, so it stays out of the Pipeline.
async function planShop(request, env, form, email, wantsJson) {
  const say = (ok, status, text) => wantsJson ? Response.json({ ok }, { status }) : new Response(text, { status });
  const sorry = "Sorry, that did not go through. Please email james@jameskehlarchitects.com.";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return say(false, 400, "Please go back and check the email address.");
  try { if (await overLimit(request)) return say(false, 429, sorry); } catch (e) { console.log("rate check failed", e && e.message); }
  const plan = oneLine(form.get("plan")) || "any plan";
  const body = [`Email: ${email}`, `Plan: ${plan}`, `First page seen: ${oneLine(form.get("src_page")) || "-"}`, `Came from: ${oneLine(form.get("src_ref")) || "-"}`,
    "", "They asked for one email when the plans go on sale. Nothing to do until then.", `Sent from the Plan Shop at jameskehlarchitects.com on ${new Date().toISOString()}.`].join("\n");
  try {
    await relay(env, { subject: `Plan Shop sign-up: ${plan}, ${email}`, body, replyTo: email });
    return say(true, 200, "Thank you. You will get one email when the plans go on sale.");
  } catch (e) {
    console.log("relay failed", e && e.message);
    return say(false, 502, sorry);
  }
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
    if (oneLine(form.get("form")) === "plan-shop") return planShop(request, env, form, email, wantsJson);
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
      await relay(env, { subject, body, replyTo: email });
      return done(true);
    } catch (e) {
      console.log("relay failed", e && e.message);
      return done(false, 502);
    }
  },
};
