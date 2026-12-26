// First visit source (14 Dec 2026): where a visitor first came from, so an inquiry says how they found JKA.
// Kept in this browser only (localStorage, 90 days), no cookie, no third party; sent only if they send the inquiry form.
(function () {
  try {
    var K = "jka_src", now = Date.now(), have = null;
    try { have = JSON.parse(localStorage.getItem(K) || "null"); } catch (e) {}
    if (!have || !have.t || now - have.t > 90 * 864e5) {
      var q = new URLSearchParams(location.search), ref = "";
      try { ref = document.referrer ? new URL(document.referrer).hostname : ""; } catch (e) {}
      if (ref === location.hostname) ref = "";
      have = { t: now, page: location.pathname, ref: ref,
        utm: [q.get("utm_source"), q.get("utm_medium"), q.get("utm_campaign")].filter(Boolean).join(" / ") };
      localStorage.setItem(K, JSON.stringify(have));
    }
    document.querySelectorAll("#inq, .s-sign").forEach(function (f) {   // the inquiry form and the Plan Shop sign-ups
    var put = function (n, v) { var i = document.createElement("input"); i.type = "hidden"; i.name = n; i.value = String(v || "").slice(0, 200); f.appendChild(i); };
    put("src_page", have.page); put("src_ref", have.ref); put("src_utm", have.utm);
    put("src_date", new Date(have.t).toISOString().slice(0, 10));
    });
  } catch (e) {}
})();
