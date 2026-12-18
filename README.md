# Uptime check

Every 15 minutes this checks three things and fails (which sends an email) if one is wrong:

1. **Website**: the front page and a script file load.
2. **Database**: the database answers.
3. **Exams**: no test submission has failed in the last two hours, unless the admin has already marked that alert as seen.

It reads only public pages and one public record that says whether a submission failed. It contains no passwords, keys, source code or student information, and it changes nothing.

Checks 2 and 3 need the repository variable `FIRESTORE_BASE` (Settings → Secrets and variables → Actions → Variables). Without it only the website is checked, and each run says so.

To check by hand: **Actions** tab → **uptime** → **Run workflow**. Leave the two boxes blank for the live site, or fill them in to check another copy of the site (for example the test copy).

GitHub pauses scheduled checks in a repository with no activity for 60 days, and emails before it does. Re-enable them on the Actions tab with one click.
