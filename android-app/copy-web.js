// Copies the website files from the parent folder into www/ (the Android app's web content)
const fs = require("fs"), path = require("path");
const src = path.join(__dirname, ".."), out = path.join(__dirname, "www");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of ["index.html", "styles.css", "app.js", "cloud.js", "config.js", "logo.png", "manifest.webmanifest"]) fs.copyFileSync(path.join(src, f), path.join(out, f));
for (const d of ["fonts", "vendor", "icons"]) fs.cpSync(path.join(src, d), path.join(out, d), { recursive: true });
console.log("Copied web files to www/");
