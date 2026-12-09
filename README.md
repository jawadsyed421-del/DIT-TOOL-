# DIT AI Tool Manager

Track every AI tool DIT buys: how many licences, what they cost, renewal dates, login links, and which students have access.

The **website** and the **Android app** use the same code and the same online database, so everything you enter on the laptop shows on the phone, and the other way round.

```
index.html, styles.css, app.js   → the app itself
cloud.js, config.js              → online sync (Supabase)
vendor/, fonts/, icons/, logo.png → libraries, font, icons
downloads/DIT-Tool-Manager.apk   → Android app (download link on the site)
supabase/setup.sql               → database setup (run once)
android-app/                     → Android project (Capacitor)
```

---

## 1. Create the online database (Supabase, free) — one time

1. Go to <https://supabase.com>, sign in, and click **New project** (any name, e.g. `dit-tool-manager`; pick the Mumbai region).
2. Open **SQL Editor → New query**, paste everything from `supabase/setup.sql`, and click **Run**.
3. Copy your keys: **Project Settings → API** (or **Data API**):
   - **Project URL**
   - **anon public** key
4. Open `config.js` and paste them in:

```js
window.DIT_CONFIG = {
  supabaseUrl: "https://xxxxxxxx.supabase.co",
  supabaseAnonKey: "eyJhbGciOi...",
};
```

There is no login: anyone who has the website link can open the app and see/edit the data, so keep the link private and don't store passwords in the app. The database rules only allow the app's one data row, and the data can never be deleted as a whole.

## 2. Put it on GitHub

```powershell
git add .
git commit -m "DIT AI Tool Manager"
git remote add origin https://github.com/<your-username>/dit-tool-manager.git
git push -u origin main
```

(Create the empty repository on GitHub first.)

## 3. Host it on Vercel

1. Go to <https://vercel.com> → **Add New → Project** → import the GitHub repository.
2. Framework preset: **Other**. Leave build command and output directory **empty**.
3. Click **Deploy**. You get a link like `https://dit-tool-manager.vercel.app`.

Every time you push to GitHub, Vercel updates the site automatically.

## 4. Phone

- **Android:** open the website → **Backup** tab → **Download Android app**, then install it (allow "install from this source" when asked).
- **iPhone:** open the website in Safari → Share → **Add to Home Screen**.

## Rebuilding the Android app after changes

```powershell
cd android-app
npm install
npm run sync
cd android
.\gradlew.bat assembleDebug
copy app\build\outputs\apk\debug\app-debug.apk ..\..\downloads\DIT-Tool-Manager.apk
```

Needs Android Studio installed (uses its Java 21: set `JAVA_HOME` to `C:\Program Files\Android\Android Studio1\jbr`).
