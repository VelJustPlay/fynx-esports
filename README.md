# FYNX Esports website

A static website for the FYNX Esports team.

- **Firebase Authentication** for login and registration (email + password).
- **Cloud Firestore** for users, tickets, replies, profile photos and member passes.
- Hosted on **GitHub Pages**. Free tier works for all of it (no Blaze plan needed).

## Features

- The first page is the login page. After login, members go to the dashboard. The site makes no claims about results, response times or team promises.
- Log in and register with email and password. Passwords need 8 or more characters, with at least one letter and one number.
- **Email verification:** every member must verify the email address before the platform works. An unverified account can only see the verify screen (check again, resend the link, delete the account, log out). The dashboard and the chat send the account back to it, and the Firestore rules block all data until the email is verified.
- **Login lock:** after 4 failed login tries for one email, the login page locks that email for 2 hours in that browser. The lock is saved in the browser storage, so it stays after a reload. Clearing the site data or using another browser starts again. Firebase Authentication also has its own server-side limit for too many tries.
- **Member pass:** every account gets an 8-digit hex number, counted in order: `0x00000001`, `0x00000002`, and so on. The number is picked inside a transaction by `js/pass.js`, skips any number that already has a pass document, and is saved in `passes`. A deleted account keeps its number, so a number is never given twice. When the dashboard opens, it checks that the number is saved under the account. A missing or wrong number is replaced with a new free number automatically. The pass card shows the role name and a colour for each role, and the member worth. Only the Owner sets the worth (a whole number from 0 to 1,000,000,000) in the member profile. Every active member can see the worth, but only the Owner can change it. The rules do not allow any other role to write the `worth` field. The **Save** button on the pass card makes a PNG image of the pass (role, pass code, worth, name, join date, logo) and downloads it. The browser draws the image on a canvas; no server and no storage are needed.
- **Private emails:** email addresses are saved in a separate `emails/{uid}` collection, not in the public member profile. Only the member and the Owner can read them. Admins and other members cannot read them, also not through the database API. Only the Owner sees the email in the member list and in member profiles. When the Owner opens the Members panel, old emails in `users` are moved to `emails` automatically. An account delete or a member remove also deletes the private email record.
- **Log out everyone:** the site saves a session version in the browser (`fynxSessionVersion`). To log out all members once, increase `SESSION_VERSION` in `js/auth.js`, `js/dashboard.js` and `js/chat.js` and publish. Every browser then signs out on the next page load and must log in again. Open tabs without a reload sign out when they load a page again.
- **Roles:** Owner, Admin, Moderator, VIP+, VIP and Member.
  - Owner: sees all tickets, changes ticket status, deletes tickets, gives any role and sets the member worth. The Owner also sees the full account list in **Members**: name, role, member pass, email, last login, join date. The Owner can remove any other account with **Remove**: that deletes the profile, tickets and replies at once, keeps the pass number taken, and blocks the login (a `removed/{uid}` record). The email/password login record itself stays in Firebase Authentication > Users; a web page cannot delete other people's logins, so delete it there if you want it gone. Only one Owner exists. The first account that opens the dashboard becomes Owner. If the Owner deletes the own account, the Owner spot is freed and the next account that opens the dashboard becomes Owner.
  - Admin: sees all tickets, changes ticket status, gives Moderator, VIP+, VIP or Member. Cannot change Owner or Admin accounts.
  - Moderator: sees all tickets, replies, and changes ticket status.
  - VIP+, VIP, Member: see only their own tickets and reply.
- **Profile photo:** upload a JPG or PNG. The site crops it to a square and saves a small compressed copy (256 x 256) in Firestore. No paid storage service is needed.
- **FYNX Coin:** `assets/coin.svg` is the FYNX Coin icon: a purple and white coin with the letters **FX** in black. The F and the X come from the FYNX logo font. The X stroke is mirrored to make a clear X. It shows next to every worth value: on the pass card, in the member profile and in the leaderboard rows. The coin is one small SVG file with the black letters inside, so it needs no extra request. The file name has a version number (`?v=...`) in the pages, so a changed coin loads fresh.
- **Daily streak:** every active member sees a **Streak** section in the dashboard. The member clicks **Save today's streak** once per local day. The page saves `streak` (days in a row), `bestStreak` and `lastStreakDay` (a day key like `2026-12-23`) on the own `users` document. A save on the next day adds 1. A missed day starts again at 1. A fire burst animation plays on the streak panel after a save. Members who ask for less motion get a short message instead of the fire. The rules allow a member to write only these 3 fields on the own profile, and the new day key must differ from the saved one. The leaderboard reads the streak from the same `users` documents. The Overview screen shows a small note while today's streak is not saved yet, with a button that opens the Streak section.
- **Leaderboard:** every active member sees a **Leaderboard** section in the dashboard. It has two tabs: **Worth** (members by worth, highest first) and **Streak** (members by current login streak, highest first, then by best streak). Each row shows the role, the pass photo and the value. The top three members with a value above 0 get a colored rank. Click a member to open the profile. The list has a **Refresh** button and also loads fresh values when the section opens.
- **Leaderboard seasons:** the Leaderboard shows the current season number. Only the Owner sees the **New season** button. A click asks for confirmation, then saves the top 10 worth and the top 10 streaks of the current season (name, role, value) in `seasons/season-<number>`, sets every member worth back to 0, and opens the next season in `meta/season`. A new season does not reset the streak: current streak, best streak and the last saved day stay as they are. Old results stay in the **Season history** list under the leaderboard. A season record is never deleted. Reset writes go in batches of up to 400 members. The new rules allow only the Owner to write `meta/season` and `seasons`, and to set the worth of a member back to 0 for a new season. The announcement rules also allow the author photo (`authorAvatar`) and one picture (`image`) on `broadcasts/latest`, and up to 600 characters of text.
- **Tickets and replies:** members open tickets and reply. A ticket and its first message are saved together in one write. The author can close, reopen and delete the own ticket. Staff see all tickets, reply, change the status and delete tickets. The ticket list has a search box: it filters by title, category and (for staff) member name, together with the All / Open / Answered / Closed chips. When staff write a new reply on an own ticket, a red dot shows on the **Tickets** link. The dot goes away when the member opens the ticket. The last seen reply time is kept in the browser, so the dot also shows after a reload and after the page was closed. No extra collection or rule is needed; the page reads the replies of the own tickets.
- **Instant account delete:** a member can delete the own account at any time. The account, profile, own tickets and all own replies (also staff replies on other tickets) are removed at once. There is no waiting time. The user confirms with the password. The member pass number stays taken. If the Owner deletes the account, the Owner spot is freed.
- **Messages:** the Messages page has the team room **All messages** and private chats. On a computer, the chat list stays on the left and the open chat is on the right. On a phone, the page first shows the chat list. A tap opens one chat in a full-screen view with a back button. The message box stays at the bottom. Messages show in bubbles, with the own messages on the right, and a day label (Today, Yesterday or the date) above each day. On a phone, the remove control is a small x next to the time.
- **Announcements:** the top of the dashboard shows the latest announcement in a styled strip with texture. Owner and Admin write it, up to 600 characters. The writer can make selected lines big with **Big text**, make selected words bold with **Bold**, and add one picture with **Picture**. The picture is shrunk in the browser to a small JPEG data URL, like a profile photo. The text uses simple marks: a line that starts with `# ` shows big, and `**text**` shows bold. A new announcement also opens a big styled popup one time for every member. The popup has a textured card, the author photo and role, the big and bold text, the picture, a motivational headline and a **Let's go** button. The headline comes from the announcement text, so every member sees the same one. The small strip stays after the popup closes, and its **Read** button opens the popup again. The browser saves the last announcement that the member saw, so the popup does not open again on the next visit. When the Owner or Admin sends an announcement, the own popup opens too as a preview. The desktop app also shows a Windows notification for a new announcement.
- **Clubs:** every active member sees the **Clubs** section in the dashboard. It shows all clubs as cards with a logo picture (or an emoji), name, game and a short line. A member needs the **Team** role to apply. The member answers the club questions, then the **club owner** (or the global Owner/Admin) approves or rejects the request. Club members get a **My clubs** tab with the private club page: the **Join the Discord server** button, the club blocks, the events & lobbies with **I'm interested**, **I'm free** and **Withdraw**, plus FYNX+ when active. Clubs work for every game: events have a name, info and an optional date and time, with no car field.
- **Club owner and club builder:** only the global **Owner** sees the **Club owner** panel in Manage and picks the club owner of each club. The club owner (or global Owner/Admin) sees **Manage** and the **Club builder**. In the builder they edit the club name, game, short line, icon, logo, Discord invite link, the text above the join form, an **Accept new applications** switch, up to 8 join questions and up to 20 page blocks (title and text, in order). The club page shows the Discord button and the blocks in that order. Manage also approves or rejects join applications (with the answers), removes members, adds and deletes events, seats or unseats members (gold mark for a free FYNX+ member) and adds or deletes results (event, member, place, coins). Applications, members, events and results are readable only by club members, the club owner and Owner/Admin. The club create form takes a logo picture; the browser shrinks it to a small data URL.
- **FYNX+ Driver Pass:** club members buy FYNX+ for **500 coins** for the current season. The price goes to `spent`; the member worth stays the same, so the leaderboard stays fair. The balance is `worth - spent`. FYNX+ ends when the Owner starts a new season (a new season sets worth and spent to 0). With FYNX+ the club page shows the **Schedule** (events where the club owner, Owner or Admin seated the member, with date, team members and **Add to calendar** for an `.ics` file) and the **Record** (events, top 3 finishes, best finish, coins earned and recent results from the results the club owner added). A gold **FYNX+** tag shows next to the name in the member list, in the leaderboard and on club pages.
- **Ticket categories:** members can choose **Create a club** in the new ticket form, so the Owner or Admin can review a club idea.
- **Dashboard on a small screen:** up to 1000px wide, only Overview shows the account card, Messages and Log out, and the news. The other screens show the section chips and the section itself. Up to 900px wide, Tickets: a tap opens the ticket in a full-screen view with a back button (the system Back button also closes it), and the **New ticket** button opens and closes the ticket form. Up to 820px wide, each member is a card, with Message and View profile, then the role menu and Remove for Owner and Admin. Profile: fields are grouped under Public profile and Social links; Save profile spans the full width up to 600px wide.
- **Navigation:** every page uses the same top menu, with a menu button on phones. Logged-in pages show Dashboard, Messages and Log out; public pages show Home and Dashboard. The dashboard has a section menu (Overview, Tickets, Events, Members, Profile, Account) that shows one part at a time and stays at the top on phones. Messages and Log out are always one click away. The menu and section switching live in `js/ui.js` (page layout only); the account code is unchanged. The dashboard keeps a few hidden hook elements (`eventsToggle`, `membersToggle`, `eventsCount`, `membersCount`) and the `#dashGrid` wrapper so `js/dashboard.js` works without changes. The Members title and the Members menu item show the member count only for Owner and Admin; `js/ui.js` reads the count that `js/dashboard.js` writes.
- Animations: section changes, member pass tilt, modal and toast motion. They turn off when the system asks for less motion.
- **Access and polish:** every page starts with a **Skip to main content** link for keyboard users, and all fields and buttons have a visible focus ring. The Log in / Register tabs work with the left and right arrow keys and tell screen readers which tab is open. The login form has a **Show / Hide** button for the password. The display name field stops at 32 characters, like the profile. Chat: on a computer Enter sends the message, on a phone Enter adds a new line and the Send button sends it. Status messages (toasts) are announced to screen readers. Open dialogs keep the Tab key inside and give the focus back on close. The role menu works with the arrow keys and Escape. The pass tilt is off for members who ask for less motion.

## Pages

| File | What it does |
| --- | --- |
| `index.html` | Login page (first page) |
| `login.html` | Log in, register and email verification (Firebase Auth) |
| `dashboard.html` | Dashboard sections: overview (member pass), tickets and replies, events, clubs and FYNX+, members, profile, account delete |
| `chat.html` | Messages: team chat and private one-to-one messages |
| `404.html` | **Page not found** page (GitHub Pages shows it for missing links) |
| `firestore.rules` | Security rules for Cloud Firestore |
| `firebase-config.js` | Your Firebase web app config (paste it here) |

## 1. Logo

The FYNX logo is in `assets/logo.png` (wide, transparent background). `assets/favicon.png` is the browser tab icon.

## 2. Set up Firebase (free Spark plan)

1. Go to <https://console.firebase.google.com> and create a project.
2. Click **Add app** > **Web** (`</>`), give it a name, and copy the config object.
3. Paste the values into `firebase-config.js` in this repo. Keep the quotes.
4. Open **Build > Authentication > Sign-in method** and enable **Email/Password**.
5. Open **Build > Firestore Database**, click **Create database**, and pick a location.
6. Open the **Rules** tab, paste all of `firestore.rules`, and click **Publish**.

- **Silent updates on the website:** the website has no update popup, no update button and no download button. `version.json` holds the live site version, and every page loads `js/refresh.js`, which holds the version of the page. The script checks `version.json` on load, every 3 minutes, and when the tab gets focus or becomes visible again. When a newer version is live, the page waits until the tab is hidden and then loads again once with `?v=<version>` in the address. It never reloads while the tab is visible. It also waits when the member typed text in a field and did not send it yet, so no text is lost. The workflow `.github/workflows/site-version.yml` adds 1 to the patch version and refreshes the `?v=` keys of the CSS, JS and image files on every push to `main` that changes pages, scripts, styles, images or `version.json`; no browser cache then gives old files. Only the Windows desktop app has its own Update button (see `desktop/README.md`).

**Important:** if you already published older rules, publish the new `firestore.rules` again. The rules require a verified email for every read and write, and they keep email addresses in the private `emails/{uid}` collection (only the member and the Owner can read them). Profile photos, member passes, roles and account delete need the new rules. Without the new rules, new accounts cannot get a member pass. After you publish the rules, open the dashboard once as the Owner and open **Members**. This moves old email addresses from `users` to `emails` and removes them from `users`. The **New season** button and the season history need the newest rules too: they use `meta/season`, `seasons/{seasonId}` and the Owner reset of member worth and spent coins. The **Clubs** section, **FYNX+** and the club logo need the newest rules as well: they use the `clubs` collection tree (including the club owner, Discord link, join questions, page blocks and events) and the `spent` and `fynxPlusSeason` fields on `users`.

No Cloud Storage is needed. Photos go to Firestore as small text images, so the free Spark plan is enough.

## 3. Become the Owner

The first account that opens the dashboard becomes the Owner automatically. Register, verify your email, then open the dashboard. Your pass says **Owner Pass**.

To give roles to other members, open **Members** on the dashboard. Owner and Admin see this list.

If another account claimed Owner by mistake, open **Firestore Database > Data > meta > owner** and delete that document, or change the role in **users** by hand in the console (the console skips the rules).

## 4. Publish on GitHub Pages

1. Open the repo on GitHub: **Settings > Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**.
3. Select branch `main` and folder `/ (root)`, then click **Save**.
4. Wait 1 to 2 minutes. The site is at `https://<your-username>.github.io/<repo-name>/`.
   The custom `404.html` page uses links that start with `/fynx-esports/` (the repository name). If the repository name changes, change these links too.

In Firebase, open **Authentication > Settings > Authorized domains** and add
`<your-username>.github.io` so login works on the live site.

## Data model

- `users/{uid}`: `displayName`, `role` (`owner`, `admin`, `moderator`, `vip+`, `vip`, `team`, `member`), `memberNo` (8 hex digits), `avatar` (small image text), `createdAt`, optional profile fields, `worth` (whole number, written by the Owner only), `spent` (coins spent on FYNX+) and `fynxPlusSeason` (season number of the active FYNX+ pass). No email.
- `clubs/{clubId}`: `name`, `game`, `tagline`, `icon` (one emoji), `logo` (small image text, optional), `discordUrl` (https link, optional), `applyIntro`, `applyOpen` (true/false), `questions` (up to 8 of `{ q }`), `sections` (up to 20 of `{ title, body }`), `ownerId` (club owner uid, set by the global Owner only), `createdAt`, `createdBy`
- `clubs/{clubId}/applications/{uid}`: `uid`, `displayName`, `note`, `answers` (list of `{ q, a }`), `createdAt` (join request; needs the Team role)
- `clubs/{clubId}/members/{uid}`: `uid`, `displayName`, `joinedAt`
- `clubs/{clubId}/leagues/{leagueId}` (events): `name`, `info`, `nextAt` (optional timestamp), `createdAt`, `createdBy`
- `clubs/{clubId}/leagues/{leagueId}/applicants/{uid}`: `uid`, `displayName`, `note`, `ready` (free to take part), `seated` (set by club owner, Owner or Admin), `createdAt`
- `clubs/{clubId}/results/{resultId}`: `leagueId`, `leagueName`, `driverId`, `driverName`, `place`, `coins`, `racedAt`, `createdBy`
- `emails/{uid}`: `email` (private: readable only by the member and the Owner)
- `passes/{memberNo}`: `uid`, `createdAt`. Never changed or deleted, so a number stays taken.
- `meta/counter`: `last` (last member number given, in decimal, shown as hex on the pass)
- `meta/owner`: `uid`, `createdAt` (the single Owner)
- `meta/season`: `number` (current leaderboard season, starts at 1), `startedAt`, `startedBy` (Owner uid)
- `seasons/{seasonId}`: finished season results: `number`, `startedAt`, `endedAt`, `endedBy`, `endedByName`, `worth` (top 10) and `streak` (top 10)
- `tickets/{ticketId}`: `title`, `category`, `status` (`open`, `answered`, `closed`), `authorId`, `authorName`, `createdAt`, `updatedAt`
- `tickets/{ticketId}/replies/{replyId}`: `authorId`, `authorName`, `body`, `isStaff`, `createdAt`

