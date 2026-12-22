# FYNX Esports website

A static website for the FYNX Esports team.

- **Firebase Authentication** for login and registration (email + password).
- **Cloud Firestore** for users, tickets and replies.
- Hosted on **GitHub Pages**. Free tier works for all of it.

## Pages

| File | What it does |
| --- | --- |
| `index.html` | Home page: hero, about, roster, ticket callout |
| `login.html` | Log in and register (Firebase Auth) |
| `dashboard.html` | Create tickets, read replies, reply. Staff see all tickets |
| `firestore.rules` | Security rules for Cloud Firestore |

## 1. Logo

The FYNX logo is in `assets/logo.png` (wide, transparent background). `assets/favicon.png` is the browser tab icon.
The pages use the logo in the header and the hero. To change it, replace both files.

## 2. Set up Firebase (free Spark plan)

1. Go to <https://console.firebase.google.com> and create a project.
2. Click **Add app** > **Web** (`</>`), give it a name, and copy the config object.
3. Paste the values into `firebase-config.js` in this repo. Keep the quotes.
4. Open **Build > Authentication > Sign-in method** and enable **Email/Password**.
5. Open **Build > Firestore Database**, click **Create database**, and pick a location.
6. Open the **Rules** tab, paste all of `firestore.rules`, and click **Publish**.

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

- `users/{uid}`: `displayName`, `email`, `role` (`member` or `admin`), `createdAt`
- `tickets/{ticketId}`: `title`, `category`, `status` (`open`, `answered`, `closed`), `authorId`, `authorName`, `createdAt`, `updatedAt`
- `tickets/{ticketId}/replies/{replyId}`: `authorId`, `authorName`, `body`, `isStaff`, `createdAt`

## Edit the roster

Open `index.html`, find the section `<!-- FYNX ROSTER: edit these cards with your real players -->`,
and change the player names, roles and descriptions.
