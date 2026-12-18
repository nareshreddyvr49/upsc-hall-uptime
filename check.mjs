// UPSC Hall uptime check. Runs every 15 minutes on GitHub Actions (free for public repositories).
// It reads only public things: the website's front page and one script file, and one public record that says
// whether a test submission failed in the last two hours. It has no passwords, keys or student information.
// A failed check makes the run fail, and GitHub emails the repository owner.
// Node 20 or newer, no packages. Settings come from the workflow file and the repository's variables:
//   SITE_URL         the website (default below)
//   FIREBASE_PROJECT the project name (default below)
//   FIRESTORE_BASE   the database's public web address, set by the owner as a repository variable; without it
//                    only the website is checked, and the output says so
const SITE = (process.env.SITE_URL || 'https://prelims-test.web.app').replace(/\/$/, '');
const PROJECT = process.env.FIREBASE_PROJECT || 'prelims-test';
const FS = (process.env.FIRESTORE_BASE || '').replace(/\/$/, '');
const RETRY_MS = +(process.env.RETRY_MS ?? 20000);
const NOW = process.env.NOW_MS ? +process.env.NOW_MS : Date.now();

async function get(url) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000), t0 = Date.now();
  try { const r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'uptime-check' } }); return { status: r.status, body: await r.text(), ms: Date.now() - t0 }; }
  catch (e) { return { status: 0, body: String(e && e.name), ms: Date.now() - t0 }; }
  finally { clearTimeout(t); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
// A failure is checked once more after a short wait, so a single slow moment doesn't send an email.
async function twice(fn) { const a = await fn(); if (a.ok || !RETRY_MS) return a; await sleep(RETRY_MS); return fn(); }

// 1. Website: the front page and the first script file it names are served.
const website = () => twice(async () => {
  const p = await get(SITE + '/'), src = (p.body.match(/<script[^>]*\ssrc="([^"]+)"/i) || [])[1];
  const s = src ? await get(new URL(src, SITE + '/').href) : { status: 0 };
  const ok = p.status === 200 && /<title>/i.test(p.body) && s.status === 200;
  return { ok, line: ok ? `website OK (${p.ms} ms)` : `website DOWN (front page ${p.status || 'no answer'}, script ${s.status || 'no answer'})` };
});

// 2 and 3. Database and exams: this hour's and the previous hour's exam alert records, read without signing in.
// 200 = an alert exists (exam trouble unless marked as seen), 404 = no alert (healthy), 403 = the database answered
// but the alert rules are not published yet (reachable; exam alerts not checked).
const docUrl = id => `${FS}/projects/${PROJECT}/databases/(default)/documents/alerts/${id}`;
const database = () => !FS ? Promise.resolve({ ok: true, line: 'database not checked (FIRESTORE_BASE not set)', exam: { ok: true, line: 'exams not checked (FIRESTORE_BASE not set)' } }) : twice(async () => {
  const h = Math.floor(NOW / 3600000), rs = await Promise.all([h, h - 1].map(x => get(docUrl('exam-' + x))));
  const down = rs.find(r => ![200, 403, 404].includes(r.status));
  if (down) return { ok: false, line: `database DOWN (answer ${down.status || 'none'})`, exam: null };
  if (rs.every(r => r.status === 403)) return { ok: true, line: `database reachable (${rs[0].ms} ms)`, exam: { ok: true, line: 'exams not checked (alert rules not published yet)' } };
  const open = rs.filter(r => r.status === 200).map(r => { try { const f = JSON.parse(r.body).fields || {}; return f.ack && f.ack.booleanValue === true ? null : (f.kind && f.kind.stringValue) || 'alert'; } catch (e) { return 'alert'; } }).filter(Boolean);
  return { ok: true, line: `database OK (${rs[0].ms} ms)`, exam: open.length ? { ok: false, line: `EXAM ALERT: ${open.join(', ')} in the last two hours. Open Admin > Safety.` } : { ok: true, line: 'exams OK (no alerts in the last two hours)' } };
});

const [w, d] = await Promise.all([website(), database()]);
console.log([w.line, d.line, d.exam ? d.exam.line : 'exams not checked (database down)'].join('\n'));
process.exit(w.ok && d.ok && (!d.exam || d.exam.ok) ? 0 : 1);
