# FYNX Esports website

A static website for the FYNX Esports team.

- **Firebase Authentication** for login and registration (email + password).
- **Cloud Firestore** for users, tickets, replies, profile photos and member passes.
- Hosted on **GitHub Pages**. Free tier works for all of it (no Blaze plan needed).

## Features

- Home page with hero, about, roster and ticket callout. It makes no claims about results, response times or team promises.
- Log in and register with email and password.
- **Member pass:** every account gets an 8-digit hexadecimal ID, for example `0xA7F319C4`, shown on a card in the dashboard.
- **Profile photo:** upload a JPG or PNG. The site crops it to a square and saves a small compressed copy (256 x 256) in Firestore. No paid storage service is needed.
- **Tickets and replies:** members open tickets and reply. Staff see all tickets and change the status.
- **Instant account delete:** a member can delete the own account at any time. The account, profile, tickets and replies are removed at once. There is no waiting time. The user confirms with the password.
- Animations: scroll reveal, hero entrance, moving glow, button shine, member pass tilt and shimmer, modal and toast motion. They turn off when the system asks for less motion.

## Pages

| File | What it does |
| --- | --- |
| `index.html` | Home page |
| `login.html` | Log in and register (Firebase Auth) |
| `dashboard.html` | Member pass, profile photo, tickets, replies, delete account |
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

**Important:** if you already published older rules, publish the new `firestore.rules` again. Profile photos, member passes and account delete need the new rules.

No Cloud Storage is needed. Photos go to Firestore as small text images, so the free Spark plan is enough.

## 3. Make a staff (admin) account

1. Register a normal account on the site.
2. In the Firebase console, open **Firestore Database > users**.
3. Open the document with your user ID and change `role` from `member` to `admin`.
4. Log out and log in again. You now see all tickets and can change ticket status.

## 4. Publish on GitHub Pages

1. Open the repo on GitHub: **Settings > Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**.
3. Select branch `main` and folder `/ (root)`, then click **Save**.
4. Wait 1 to 2 minutes. The site is at `https://<your-username>.github.io/<repo-name>/`.

In Firebase, open **Authentication > Settings > Authorized domains** and add
`<your-username>.github.io` so login works on the live site.

## Data model

- `users/{uid}`: `displayName`, `email`, `role` (`member` or `admin`), `memberNo` (8 hex digits), `avatar` (small image text), `createdAt`
- `tickets/{ticketId}`: `title`, `category`, `status` (`open`, `answered`, `closed`), `authorId`, `authorName`, `createdAt`, `updatedAt`
- `tickets/{ticketId}/replies/{replyId}`: `authorId`, `authorName`, `body`, `isStaff`, `createdAt`

## Edit the roster

Open `index.html`, find the section `<!-- FYNX ROSTER: edit these cards with your real players -->`,
and change the player names, roles and descriptions. The current names and roles are placeholders.
