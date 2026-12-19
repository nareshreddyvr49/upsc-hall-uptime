// UPSC Hall uptime check. Runs every 15 minutes on GitHub Actions (free for public repositories).
// It reads only public things: the website's front page and one script file, and one public record that says
// whether a test submission failed in the last two hours. It has no passwords, keys or student information.
// A failed check makes the run fail, and GitHub emails the repository owner.
// Node 20 or newer, no packages. Settings come from the workflow file and the repository's variables:
//   SITE_URL         the website (default below)
//   FIREBASE_PROJECT the project name (default below)
//   FIRESTORE_BASE   the database's public web address, set by the owner as a repository variable; without it
//                    only the website is checked, and the output says so
//   EXAM_ALERTS      'on' once the exam alert records are live (a repository variable). From then on, an alert check
//                    that cannot be completed (no database address, a refused or missing answer) FAILS the run instead
//                    of passing as "not checked" (F16, Step 6 review).
const SITE = (process.env.SITE_URL || 'https://prelims-test.web.app').replace(/\/$/, '');
const PROJECT = process.env.FIREBASE_PROJECT || 'prelims-test';
const FS = (process.env.FIRESTORE_BASE || '').replace(/\/$/, '');
const RETRY_MS = +(process.env.RETRY_MS ?? 20000);
const NOW = process.env.NOW_MS ? +process.env.NOW_MS : Date.now();
const ALERTS_ON = process.env.EXAM_ALERTS === 'on';

async function get(url) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000), t0 = Date.now();
  try { const r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'uptime-check' } }); return { status: r.status, body: await r.text(), ms: Date.now() - t0 }; }
  catch (e) { return { status: 0, body: String(e && e.name), ms: Date.now() - t0 }; }
  finally { clearTimeout(t); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
// A failure is checked once more after a short wait, so a single slow moment doesn't send an email.
async function twice(fn) { const a = await fn(); if (a.ok || !RETRY_MS) return a; await sleep(RETRY_MS); return fn(); }

// 1. Website and main application: the front page is served, and so is the application's own script (js/app.js),
// as JavaScript (not an error page). The first script on the page is only the colour theme, so it proves nothing.
const isJs = r => r.status === 200 && !/^\s*</.test(r.body) && /\b(import|export|function|const|let|var)\b/.test(r.body);
const website = () => twice(async () => {
  const p = await get(SITE + '/'), src = (p.body.match(/<script[^>]*\ssrc="([^"]*\bjs\/app\.js[^"]*)"/i) || [])[1];
  const s = src ? await get(new URL(src, SITE + '/').href) : { status: 0, body: '' };
  const page = p.status === 200 && /<title>/i.test(p.body), app = page && isJs(s);
  return { ok: page && app,
    line: !page ? `website DOWN (front page ${p.status || 'no answer'})` : `website OK (${p.ms} ms)`,
    app: !page ? 'application not checked (website down)' : app ? 'application OK (main script served)'
      : `application DOWN (main script ${!src ? 'not named on the page' : s.status === 200 ? 'is not JavaScript' : s.status || 'no answer'})` };
});

// 2 and 3. Database and exam alerts: this hour's and the previous hour's exam alert records, read without signing in.
// 200 = an alert exists (exam trouble unless marked as seen), 404 = no alert, 403 = refused (the alert rules are not
// published). Both records must be read for "no recent submission alerts"; one unread record is never "fine".
const docUrl = id => `${FS}/projects/${PROJECT}/databases/(default)/documents/alerts/${id}`;
const notChecked = why => (ALERTS_ON ? { ok: false, line: `exam alert monitoring UNAVAILABLE (${why})` } : { ok: true, line: `exam alerts not checked (${why})` });
const database = () => !FS ? Promise.resolve({ ok: !ALERTS_ON, line: 'database not checked (FIRESTORE_BASE not set)', exam: notChecked('FIRESTORE_BASE not set') }) : twice(async () => {
  const h = Math.floor(NOW / 3600000), rs = await Promise.all([h, h - 1].map(x => get(docUrl('exam-' + x))));
  const down = rs.find(r => ![200, 403, 404].includes(r.status));
  if (down) return { ok: false, line: `database DOWN (answer ${down.status || 'none'})`, exam: null };
  const line = `database reachable (${rs[0].ms} ms)`;
  if (rs.every(r => r.status === 403)) return { ok: true, line, exam: notChecked('alert rules not published') };
  if (rs.some(r => r.status === 403)) return { ok: true, line, exam: { ok: false, line: 'exam alert monitoring INCOMPLETE (one of the two alert records could not be read)' } };
  const open = rs.filter(r => r.status === 200).map(r => { try { const f = JSON.parse(r.body).fields || {}; return f.ack && f.ack.booleanValue === true ? null : (f.kind && f.kind.stringValue) || 'alert'; } catch (e) { return 'alert'; } }).filter(Boolean);
  return { ok: true, line, exam: open.length ? { ok: false, line: `EXAM ALERT: ${open.join(', ')} in the last two hours. Open Admin > Safety.` } : { ok: true, line: 'no recent submission alerts (last two hours)' } };
});

const [w, d] = await Promise.all([website(), database()]);
console.log([w.line, w.app, d.line, d.exam ? d.exam.line : 'exam alerts not checked (database down)'].join('\n'));
process.exit(w.ok && d.ok && d.exam && d.exam.ok ? 0 : 1);
