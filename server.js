const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

app.get("/kelola-akun-desktop.js", (_req, res) => {
  try {
    const runnerSrc = fs.readFileSync(path.join(__dirname, "kelola-runner.js"), "utf8");
    const embedded = {
      "index.html": fs.readFileSync(path.join(__dirname, "index.html"), "utf8"),
      "styles.css": fs.readFileSync(path.join(__dirname, "styles.css"), "utf8"),
      "app.js": fs.readFileSync(path.join(__dirname, "app.js"), "utf8"),
    };
    const bundled = runnerSrc.replace(
      "const EMBEDDED_FILES = null;",
      () => `const EMBEDDED_FILES = ${JSON.stringify(embedded)};`
    );
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="kelola-akun-desktop.js"');
    res.send(bundled);
  } catch (err) {
    res.status(500).send("// Gagal membuat bundel desktop runner.");
  }
});

app.use(express.static(path.join(__dirname), { dotfiles: "ignore" }));

app.get("/", (_req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(PORT, HOST, () => {
  console.log(`Kelola Akun berjalan di http://${HOST}:${PORT}`);
});
