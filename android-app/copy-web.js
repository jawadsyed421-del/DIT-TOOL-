// Copies the website files from the parent folder into www/ (the Android app's web content)
const fs = require("fs"), path = require("path");
const src = path.join(__dirname, ".."), out = path.join(__dirname, "www");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of ["index.html", "styles.css", "app.js", "cloud.js", "config.js", "logo.png", "manifest.webmanifest"]) fs.copyFileSync(path.join(src, f), path.join(out, f));
for (const d of ["fonts", "vendor", "icons"]) fs.cpSync(path.join(src, d), path.join(out, d), { recursive: true });
// put the Supabase keys (from .env.local) into the app copy only - the project's config.js stays empty for GitHub
require("child_process").execFileSync(process.execPath, [path.join(src, "scripts", "make-config.js"), path.join(out, "config.js")], { stdio: "inherit" });
console.log("Copied web files to www/");
