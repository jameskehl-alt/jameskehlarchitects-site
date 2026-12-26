# jka-inquiry

Handles the inquiry form at `jameskehlarchitects.com/api/inquiry` (route in `wrangler.jsonc`, in front of the site's custom domain for that one path).

Each inquiry is posted to the Apps Script web app **JKA website inquiries** in the james@jameskehlarchitects.com Google account (moved there 15 Dec 2026; the old relay in james.kehl@gmail.com had no keys set on the worker), which emails it to james@jameskehlarchitects.com (`apps-script.gs` here is a copy without the token). Free plan; Cloudflare Email Routing was not used because on the free plan it would replace the domain's Google mail records.

- Secrets on the worker: `SCRIPT_URL` (the web app's /exec URL) and `RELAY_TOKEN` (held in the script's Script Properties as TOKEN; made once by GET `?claim=1`, which answers only while none is set).
- The script answers a POST with a 302 that must be read with a GET (`redirect: "manual"` in the worker).
- Builds: the `jka-inquiry` worker is connected to this repo with root directory `/workers/inquiry`; a push to `main` redeploys it.
- Plan Shop sign-ups use the same address with `form=plan-shop`: an email address and the plan's name, emailed with the subject "Plan Shop sign-up".
