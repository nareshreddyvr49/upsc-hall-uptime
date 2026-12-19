# Uptime check

Every 15 minutes this checks four things and fails (which sends an email) if one is wrong:

1. **Website**: the front page loads.
2. **Application**: the site's main script loads, as a script (not an error page).
3. **Database**: the database answers.
4. **Exam alerts**: no test submission has failed in the last two hours, unless the admin has already marked that alert as seen. When it says "no recent submission alerts", that means no alert was recorded; it does not test a submission itself.

It reads only public pages and one public record that says whether a submission failed. It contains no passwords, keys, source code or student information, and it changes nothing.

Checks 3 and 4 need the repository variable `FIRESTORE_BASE` (Settings → Secrets and variables → Actions → Variables). Without it only the website is checked, and each run says so.

Once exam alerts are live, also set the repository variable `EXAM_ALERTS` to `on`. From then on an alert check that cannot be completed (no database address, or an alert record that cannot be read) fails the run instead of passing as "not checked". Even without it, a check where only one of the two alert records could be read always fails.

To check by hand: **Actions** tab → **uptime** → **Run workflow**. Leave the two boxes blank for the live site, or fill them in to check another copy of the site (for example the test copy).

GitHub pauses scheduled checks in a repository with no activity for 60 days, and emails before it does. Re-enable them on the Actions tab with one click.
