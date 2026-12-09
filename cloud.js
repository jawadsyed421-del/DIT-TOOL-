/*
  Cloud sync + admin login for DIT Tool Manager (Supabase).
  - All data lives in one row (id = "dit") of the app_state table, so the website and the phone app show the same data.
  - Admin login: only the signed-in admin (a user created in Supabase → Authentication) can read or save.
  - Each save sends the whole data with a version number. If another device saved first, we load the latest
    data instead of overwriting it.
  - If there is no internet, changes stay on this device and are sent when the connection is back.
  - Live updates: Supabase Realtime tells every open copy (website or phone app) the moment the data changes,
    so the other device updates within about a second. A check every 20 seconds is the backup.
*/
(function () {
  const cfg = window.DIT_CONFIG || {};
  const ROW_ID = "dit";
  const META_KEY = "dit-tool-manager-sync";
  const enabled = !!(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase);

  let client = null;
  let ready = false; // true once we've loaded the cloud copy at least once
  let meta = readMeta(); // { version, dirty }
  let pushTimer = null;
  let pushing = false;
  let deferred = null; // newer cloud data waiting for the open popup to close
  let live = false; // realtime connection is up

  // which device made a save (shown in the history list)
  const DEVICE = window.Capacitor?.isNativePlatform?.() ? "Android app"
    : /Android|iPhone|iPad/i.test(navigator.userAgent) ? "Website (phone)" : "Website (computer)";
  function stamp() { state.savedBy = DEVICE; state.savedAt = new Date().toISOString(); return state; }

  function readMeta() {
    try { return JSON.parse(localStorage.getItem(META_KEY)) || { version: 0, dirty: false }; }
    catch { return { version: 0, dirty: false }; }
  }
  function writeMeta() { localStorage.setItem(META_KEY, JSON.stringify(meta)); }

  /* ---------- status pill in the header ---------- */
  function setStatus(kind, text) {
    const el = document.getElementById("syncStatus");
    if (!el) return;
    el.className = "sync-pill " + kind;
    el.textContent = text;
    el.hidden = false;
  }

  /* ---------- apply data that came from the cloud ---------- */
  function applyRemote(data, version) {
    if (document.getElementById("modal").classList.contains("open")) {
      deferred = { data, version }; // don't swap data under a popup that's being edited
      return;
    }
    state = data && Array.isArray(data.tools) ? data : { tools: [] };
    meta.version = version;
    meta.dirty = false;
    writeMeta();
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
    render();
  }

  async function pull({ quiet = true } = {}) {
    if (!signedIn || pushing) return;
    if (meta.dirty && ready) return push(); // send offline changes first
    try {
      const { data, error } = await client.from("app_state").select("data, version").eq("id", ROW_ID).maybeSingle();
      if (error) throw error;
      if (!data) {
        // very first run: create the shared row with whatever is on this device
        const ins = await client.from("app_state").insert({ id: ROW_ID, data: stamp(), version: 1 }).select("version").single();
        if (ins.error) throw ins.error;
        meta.version = 1; meta.dirty = false; writeMeta();
      } else if (!ready && meta.dirty && data.version === meta.version) {
        // we have offline edits made on top of the latest cloud copy: send them
        ready = true;
        return push();
      } else if (data.version !== meta.version || !ready) {
        if (!ready && meta.dirty && data.version !== meta.version) {
          toast("Data was changed on another device — showing the latest");
        }
        applyRemote(data.data, data.version);
        if (!quiet && ready) toast("Updated with the latest data");
      }
      ready = true;
      setOk();
    } catch (e) {
      handleError(e);
    }
  }

  function setOk() { setStatus("ok", live ? "Live" : "Synced"); }

  async function push() {
    if (!signedIn) return;
    if (!ready) return pull();
    if (pushing) { queuePush(); return; }
    pushing = true;
    setStatus("busy", "Saving…");
    try {
      const next = meta.version + 1;
      const { data, error } = await client.from("app_state")
        .update({ data: stamp(), version: next, updated_at: new Date().toISOString() })
        .eq("id", ROW_ID).eq("version", meta.version)
        .select("version");
      if (error) throw error;
      if (!data || data.length === 0) {
        // another device saved first: take its data
        const latest = await client.from("app_state").select("data, version").eq("id", ROW_ID).single();
        if (latest.error) throw latest.error;
        pushing = false;
        meta.dirty = false;
        applyRemote(latest.data.data, latest.data.version);
        setOk();
        alert("This data was changed on another device at the same time.\nThe latest version has been loaded — please check and redo your last change if it's missing.");
        return;
      }
      meta.version = next; meta.dirty = false; writeMeta();
      setOk();
    } catch (e) {
      handleError(e);
    } finally {
      pushing = false;
    }
  }

  function queuePush() {
    if (!enabled) return;
    meta.dirty = true; writeMeta();
    setStatus("busy", "Saving…");
    clearTimeout(pushTimer);
    pushTimer = setTimeout(push, 500);
  }

  function handleError(e) {
    console.error(e);
    const msg = String(e?.message || e);
    if (!navigator.onLine || /fetch|network/i.test(msg)) {
      setStatus("offline", meta.dirty ? "Offline · will sync" : "Offline");
    } else if (/jwt|token|row-level security|permission denied/i.test(msg)) {
      setStatus("error", "Signed out");
      client.auth.signOut().finally(onSignedOut); // session expired or not allowed: ask to sign in again
    } else {
      setStatus("error", "Sync error");
      toast("Sync problem: " + msg);
    }
  }

  function init() {
    if (!enabled) {
      // no Supabase keys reached this copy: make that obvious instead of silently saving only here
      setStatus("error", "This device only");
      const el = document.getElementById("syncStatus");
      if (el) el.title = "Not connected to the online database. Data is saved only on this device. (Website: add SUPABASE_URL and SUPABASE_ANON_KEY in Vercel, then Redeploy.)";
      return;
    }
    client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: "dit-tool-manager-auth" },
    });
    setupLogin();

    // backups for live updates: check when the app comes back on screen, when internet returns, and every 20 seconds
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") pull({ quiet: false }); });
    window.addEventListener("online", () => pull());
    window.addEventListener("offline", () => setStatus("offline", meta.dirty ? "Offline · will sync" : "Offline"));
    setInterval(() => { if (document.visibilityState === "visible") pull({ quiet: false }); }, 20000);

    client.auth.getSession().then(({ data }) => {
      if (data.session?.user) onSignedIn(data.session.user);
      else showLogin();
    });
    client.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || (!session && signedIn)) onSignedOut();
    });
  }

  /* ---------- admin login ---------- */
  let signedIn = false;
  let channel = null;

  function showLogin() {
    document.body.classList.add("locked");
    document.getElementById("loginScreen").hidden = false;
    setStatus("error", "Signed out");
    setTimeout(() => document.querySelector("#loginForm [name=email]")?.focus(), 50);
  }
  function hideLogin() {
    document.body.classList.remove("locked");
    document.getElementById("loginScreen").hidden = true;
  }

  function onSignedIn(user) {
    if (signedIn) return;
    signedIn = true;
    hideLogin();
    document.getElementById("accountCard").hidden = false;
    document.getElementById("headerLogoutBtn").hidden = false;
    document.getElementById("headerLogoutBtn").title = "Sign out (" + user.email + ")";
    document.getElementById("accountEmail").textContent = user.email;
    setStatus("busy", "Loading…");
    pull();
    // instant updates: get told the moment another device saves
    channel = client.channel("app_state_dit")
      .on("postgres_changes", { event: "*", schema: "public", table: "app_state", filter: "id=eq." + ROW_ID }, (payload) => {
        const v = payload.new?.version;
        if (v && v !== meta.version) pull({ quiet: false });
      })
      .subscribe((status) => {
        live = status === "SUBSCRIBED";
        if (live) pull({ quiet: false }); // catch anything missed while (re)connecting
        else if (ready && navigator.onLine) setOk();
      });
  }

  function onSignedOut() {
    signedIn = false; ready = false; live = false;
    if (channel) { client.removeChannel(channel); channel = null; }
    // don't leave DIT's data readable on this device after signing out
    state = { tools: [] };
    localStorage.removeItem(STORE_KEY);
    meta = { version: 0, dirty: false }; writeMeta();
    render();
    document.getElementById("accountCard").hidden = true;
    document.getElementById("headerLogoutBtn").hidden = true;
    showLogin();
  }

  function setupLogin() {
    const form = document.getElementById("loginForm");
    const err = document.getElementById("loginError");
    const pw = form.querySelector("[name=password]");
    document.getElementById("pwToggle").onclick = (e) => {
      pw.type = pw.type === "password" ? "text" : "password";
      e.target.textContent = pw.type === "password" ? "Show" : "Hide";
    };
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = form.querySelector(".login-btn");
      err.textContent = "";
      btn.disabled = true; btn.textContent = "Signing in…";
      const { data, error } = await client.auth.signInWithPassword({ email: form.email.value.trim(), password: pw.value });
      btn.disabled = false; btn.textContent = "Sign in →";
      if (error) {
        err.textContent = /invalid/i.test(error.message) ? "Wrong email or password."
          : /fetch|network/i.test(error.message) ? "No internet connection." : error.message;
        return;
      }
      pw.value = "";
      onSignedIn(data.user);
    });
    const logout = async () => {
      if (meta.dirty) {
        if (!confirm("Some changes haven't reached the cloud yet (no internet). Sign out anyway? They will be lost.")) return;
      } else if (!confirm("Sign out of DIT Tool Manager?")) return;
      await client.auth.signOut();
      onSignedOut();
    };
    document.getElementById("logoutBtn").addEventListener("click", logout);
    document.getElementById("headerLogoutBtn").addEventListener("click", logout);
  }

  // last saves kept by the database (needs supabase/history.sql)
  async function history() {
    const { data, error } = await client.from("app_state_history")
      .select("id, version, saved_at, data").order("id", { ascending: false }).limit(40);
    if (error) throw error;
    return data;
  }

  window.Cloud = {
    enabled,
    history,
    queuePush,
    applyDeferred() {
      if (!deferred) return;
      const d = deferred; deferred = null;
      applyRemote(d.data, d.version);
    },
  };

  init();
})();
