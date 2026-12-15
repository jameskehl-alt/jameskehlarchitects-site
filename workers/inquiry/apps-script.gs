// JKA website inquiries (James Kehl Architects account): receives each inquiry from the site's Cloudflare handler
// (jka-inquiry worker) and emails it to James. Deployed as a web app (Execute as: me; Who has access: Anyone).
// The token lives in Script Properties: made once by ?claim=1 (answered only while none is set) and held by the worker.
const TO = 'james@jameskehlarchitects.com';

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return out_(false, 'bad json'); }
  const token = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!token || d.token !== token) return out_(false, 'denied');
  const opts = { name: 'JKA website' };
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.replyTo || '')) opts.replyTo = d.replyTo;
  MailApp.sendEmail(TO, String(d.subject || 'New inquiry').slice(0, 200), String(d.body || '').slice(0, 20000), opts);
  return out_(true, 'sent');
}

function doGet(e) {
  if (e && e.parameter && e.parameter.claim === '1') {
    const p = PropertiesService.getScriptProperties();
    if (p.getProperty('TOKEN')) return out_(false, 'already claimed');
    const t = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    p.setProperty('TOKEN', t);
    return out_(true, t);
  }
  return out_(true, 'JKA inquiry relay');
}

function authorize() { MailApp.getRemainingDailyQuota(); }

function out_(ok, msg) {
  return ContentService.createTextOutput(JSON.stringify({ ok: ok, msg: msg })).setMimeType(ContentService.MimeType.JSON);
}
