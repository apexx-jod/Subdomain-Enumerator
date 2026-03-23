const express = require("express");
const cors = require("cors");
const dns = require("dns").promises;
const https = require("https");
const path = require("path");

const app = express();

const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(",").map((o) => o.trim())
  : [];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
  })
);

app.use(express.json());

const COMMON_SUBDOMAINS = [
  "www", "mail", "ftp", "smtp", "pop", "ns1", "ns2", "ns3", "ns4",
  "admin", "api", "app", "blog", "cdn", "chat", "cloud", "cpanel",
  "dashboard", "dev", "docs", "download", "email", "en", "files",
  "forum", "git", "help", "hub", "img", "images", "imap", "info",
  "jenkins", "jira", "lab", "login", "m", "media", "mobile", "monitor",
  "mx", "mysql", "new", "news", "old", "panel", "portal", "prod",
  "production", "proxy", "remote", "repo", "secure", "server",
  "shop", "ssh", "stage", "staging", "static", "status", "store",
  "support", "test", "testing", "tools", "upload", "vpn", "web",
  "webmail", "wiki", "www2", "www3", "beta", "alpha", "demo",
  "api2", "v1", "v2", "v3", "auth", "sso", "id", "oauth",
  "assets", "data", "db", "database", "backend", "frontend",
  "internal", "intranet", "extranet", "backup", "mirror",
];

async function checkSubdomain(subdomain, domain) {
  const full = `${subdomain}.${domain}`;
  try {
    const addresses = await Promise.race([
      dns.resolve(full, "A"),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Timeout")), 3000)
      ),
    ]);
    return { subdomain: full, ips: addresses, status: "found" };
  } catch {
    return null;
  }
}

async function fetchFromCrtSh(domain) {
  return new Promise((resolve) => {
    const url = `https://crt.sh/?q=%.${domain}&output=json`;
    const req = https.get(url, { timeout: 10000 }, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        try {
          const certs = JSON.parse(data);
          const subdomains = new Set();
          certs.forEach((cert) => {
            cert.name_value
              .split("\n")
              .map((n) => n.trim().toLowerCase())
              .forEach((name) => {
                if (name.endsWith(`.${domain}`) && !name.startsWith("*")) {
                  subdomains.add(name);
                }
              });
          });
          resolve([...subdomains]);
        } catch {
          resolve([]);
        }
      });
    });
    req.on("error", () => resolve([]));
    req.on("timeout", () => {
      req.destroy();
      resolve([]);
    });
  });
}

app.get("/api/scan", async (req, res) => {
  const { domain } = req.query;
  if (!domain) return res.status(400).json({ error: "Domain required" });

  const domainRegex =
    /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;
  if (!domainRegex.test(domain))
    return res.status(400).json({ error: "Invalid domain format" });

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const send = (type, data) =>
    res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);

  send("start", { domain, total: COMMON_SUBDOMAINS.length });

  send("phase", {
    phase: "crt",
    message: "Checking Certificate Transparency logs...",
  });
  const crtResults = await fetchFromCrtSh(domain);
  for (const sub of crtResults) {
    try {
      const ips = await dns.resolve(sub, "A").catch(() => null);
      if (ips) send("found", { subdomain: sub, ips, source: "crt.sh" });
    } catch {}
  }

  send("phase", { phase: "wordlist", message: "Running wordlist scan..." });
  const BATCH = 20;
  for (let i = 0; i < COMMON_SUBDOMAINS.length; i += BATCH) {
    const batch = COMMON_SUBDOMAINS.slice(i, i + BATCH);
    const results = await Promise.all(
      batch.map((sub) => checkSubdomain(sub, domain))
    );
    results.forEach((result, idx) => {
      send("progress", {
        current: i + idx + 1,
        total: COMMON_SUBDOMAINS.length,
      });
      if (result) send("found", { ...result, source: "wordlist" });
    });
  }

  send("done", { message: "Scan complete" });
  res.end();
});

app.get("/api/health", (req, res) => res.json({ status: "ok" }));

// Serve the React production build when running in production
if (process.env.NODE_ENV === "production") {
  const buildPath = path.join(__dirname, "../frontend/build");
  app.use(express.static(buildPath));
  app.get("*", (req, res) => {
    res.sendFile(path.join(buildPath, "index.html"));
  });
}

const PORT = process.env.PORT || 3001;
app.listen(PORT, "0.0.0.0", () =>
  console.log(`Subdomain Finder API running on port ${PORT}`)
);
