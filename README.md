# DIT AI Tool Manager

Track every AI tool DIT buys: how many licences, what they cost, renewal dates, login links, and which students have access.

The **website** and the **Android app** use the same code and the same online database, so everything you enter on the laptop shows on the phone, and the other way round.

```
index.html, styles.css, app.js   → the app itself
cloud.js, config.js              → online sync (Supabase)
scripts/make-config.js           → puts the Supabase keys into config.js (Vercel / .env.local)
vendor/, fonts/, icons/, logo.png → libraries, font, icons
downloads/DIT-Tool-Manager.apk   → Android app (download link on the site)
supabase/setup.sql               → database setup (run once)
android-app/                     → Android project (Capacitor)
```

---

## 1. Create the online database (Supabase, free) — one time

1. Go to <https://supabase.com>, sign in, and click **New project** (any name, e.g. `dit-tool-manager`; pick the Mumbai region).
2. Open **SQL Editor → New query**, paste everything from `supabase/setup.sql`, and click **Run**.
3. Copy your keys from **Project Settings → API** (or **Data API**): the **Project URL** and the **anon public** key.
   Never use the `service_role` key.

The keys are **not** stored in GitHub. Vercel adds them while it builds the site (step 3).

There is no login: anyone who has the website link can open the app and see/edit the data, so keep the link private and don't store passwords in the app. The database rules only allow the app's one data row, and the data can never be deleted as a whole.

## 2. GitHub

The code lives at <https://github.com/jawadsyed421-del/DIT-TOOL->. Push changes with:

```powershell
git add .
git commit -m "Describe the change"
git push
```

## 3. Host it on Vercel

1. Go to <https://vercel.com> → **Add New → Project** → import the `DIT-TOOL-` repository.
2. Framework preset: **Other**. Leave Build Command and Output Directory as they are (`vercel.json` sets them).
3. Open **Environment Variables** and add both (for Production, Preview and Development):

   | Name | Value |
   |---|---|
   | `SUPABASE_URL` | your Project URL, e.g. `https://abcd1234.supabase.co` |
   | `SUPABASE_ANON_KEY` | your **anon public** key |

4. Click **Deploy**. You get a link like `https://dit-tool.vercel.app`.

During each deploy, `scripts/make-config.js` writes the keys into `config.js`. If you add or change the keys later, go to **Deployments → ⋯ → Redeploy** so the site picks them up.
Every push to GitHub updates the site automatically.

## 4. Phone

- **Android:** open the website → **Backup** tab → **Download Android app**, then install it (allow "install from this source" when asked).
- **iPhone:** open the website in Safari → Share → **Add to Home Screen**.

## Rebuilding the Android app after changes

The Android app needs the same keys. Paste them into the `.env` file in the project folder (it is never uploaded to GitHub):

```
SUPABASE_URL=https://abcd1234.supabase.co
SUPABASE_ANON_KEY=your-anon-public-key
```

Then:

```powershell
cd android-app
npm install
npm run sync
cd android
.\gradlew.bat assembleDebug
copy app\build\outputs\apk\debug\app-debug.apk ..\..\downloads\DIT-Tool-Manager.apk
```

Needs Android Studio installed (uses its Java 21: set `JAVA_HOME` to `C:\Program Files\Android\Android Studio1\jbr`).

## Admin login

Only the admin can open the app or the website. The password is kept by Supabase, never in this code.

1. Supabase → **Authentication → Users → Add user → Create new user**: admin email + password, tick **Auto Confirm User**.
2. Supabase → **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up".
3. Supabase → **SQL Editor**: run `supabase/admin-login.sql`.

To change the password later: Authentication → Users → the admin → **Reset password** / send password recovery.
