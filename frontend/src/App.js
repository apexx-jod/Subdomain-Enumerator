import React, { useState, useRef, useCallback } from "react";
import "./App.css";

const API_BASE = process.env.REACT_APP_API_URL || "";

function App() {
  const [domain, setDomain] = useState("");
  const [scanning, setScanning] = useState(false);
  const [results, setResults] = useState([]);
  const [phase, setPhase] = useState("");
  const [progress, setProgress] = useState(0);
  const [total, setTotal] = useState(0);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [sortBy, setSortBy] = useState("found");
  const eventSourceRef = useRef(null);

  const startScan = useCallback(() => {
    if (!domain.trim() || scanning) return;
    const d = domain
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/\/$/, "");
    if (!/^(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}$/.test(d)) {
      setError("Please enter a valid domain (e.g. example.com)");
      return;
    }

    setResults([]);
    setProgress(0);
    setTotal(0);
    setDone(false);
    setError("");
    setPhase("Initializing...");
    setScanning(true);

    if (eventSourceRef.current) eventSourceRef.current.close();

    const es = new EventSource(
      `${API_BASE}/api/scan?domain=${encodeURIComponent(d)}`
    );
    eventSourceRef.current = es;

    es.onmessage = (e) => {
      const data = JSON.parse(e.data);
      if (data.type === "start") {
        setTotal(data.total);
        setPhase("Starting scan...");
      } else if (data.type === "phase") {
        setPhase(data.message);
      } else if (data.type === "found") {
        setResults((prev) => [
          ...prev,
          {
            subdomain: data.subdomain,
            ips: data.ips,
            source: data.source,
            id: Date.now() + Math.random(),
          },
        ]);
      } else if (data.type === "progress") {
        setProgress(data.current);
        setTotal(data.total);
      } else if (data.type === "done") {
        setPhase("Scan complete");
        setDone(true);
        setScanning(false);
        es.close();
      }
    };

    es.onerror = () => {
      setError("Connection error. Make sure the backend is running.");
      setScanning(false);
      setDone(true);
      es.close();
    };
  }, [domain, scanning]);

  const stopScan = () => {
    if (eventSourceRef.current) eventSourceRef.current.close();
    setScanning(false);
    setDone(true);
    setPhase("Scan stopped");
  };

  const exportCSV = () => {
    const csv = [
      "Subdomain,IP Addresses,Source",
      ...results.map(
        (r) => `${r.subdomain},"${r.ips.join("; ")}",${r.source}`
      ),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `subdomains_${domain}.csv`;
    a.click();
  };

  const filtered = results.filter(
    (r) =>
      r.subdomain.toLowerCase().includes(filter.toLowerCase()) ||
      r.ips.some((ip) => ip.includes(filter))
  );
  const sorted = [...filtered].sort((a, b) =>
    sortBy === "alpha" ? a.subdomain.localeCompare(b.subdomain) : 0
  );

  const pct = total > 0 ? Math.round((progress / total) * 100) : 0;

  return (
    <div className="app">
      <div className="bg-grid"></div>
      <div className="bg-glow"></div>

      <header className="header">
        <div className="logo">
          <span className="logo-icon">&#9672;</span>
          <span className="logo-text">SubScan</span>
          <span className="logo-tag">v1.0</span>
        </div>
        <nav className="nav-links">
          <a
            href="https://github.com/apexx-jod"
            target="_blank"
            rel="noreferrer"
          >
            GitHub
          </a>
          <a href="#docs">Docs</a>
        </nav>
      </header>

      <main className="main">
        <div className="hero">
          <p className="hero-eyebrow">// RECON TOOL</p>
          <h1 className="hero-title">
            Find Every
            <br />
            <span className="gradient-text">Subdomain</span>
          </h1>
          <p className="hero-desc">
            Multi-source subdomain enumeration using Certificate Transparency
            logs and DNS wordlist brute-force
          </p>
        </div>

        <div className="scan-box">
          <div className="input-row">
            <div className="input-wrapper">
              <span className="input-prefix">$</span>
              <input
                className="domain-input"
                type="text"
                placeholder="target.com"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && startScan()}
                disabled={scanning}
              />
            </div>
            {!scanning ? (
              <button
                className="btn-scan"
                onClick={startScan}
                disabled={!domain.trim()}
              >
                <span>Scan</span>
                <span className="btn-icon">&#8594;</span>
              </button>
            ) : (
              <button className="btn-stop" onClick={stopScan}>
                <span>Stop</span>
                <span className="btn-icon">&#9632;</span>
              </button>
            )}
          </div>

          {error && <div className="error-msg">{error}</div>}

          {(scanning || done) && (
            <div className="scan-status">
              <div className="status-row">
                <span
                  className={`status-dot ${scanning ? "pulsing" : "done"}`}
                ></span>
                <span className="status-phase">{phase}</span>
                <span className="status-count">{results.length} found</span>
              </div>
              {scanning && total > 0 && (
                <div className="progress-track">
                  <div
                    className="progress-bar"
                    style={{ width: `${pct}%` }}
                  ></div>
                  <span className="progress-label">{pct}%</span>
                </div>
              )}
            </div>
          )}
        </div>

        {results.length > 0 && (
          <div className="results-section">
            <div className="results-header">
              <div className="results-meta">
                <span className="results-count">{filtered.length}</span>
                <span className="results-label">
                  subdomains {filter ? "matched" : "found"}
                </span>
              </div>
              <div className="results-controls">
                <input
                  className="filter-input"
                  placeholder="Filter..."
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                />
                <select
                  className="sort-select"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                >
                  <option value="found">Sort: Found order</option>
                  <option value="alpha">Sort: A-Z</option>
                </select>
                <button className="btn-export" onClick={exportCSV}>
                  Export CSV
                </button>
              </div>
            </div>

            <div className="source-legend">
              <span className="badge crt">crt.sh</span>
              <span className="badge wordlist">wordlist</span>
            </div>

            <div className="table-wrapper">
              <table className="results-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Subdomain</th>
                    <th>IP Addresses</th>
                    <th>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((r, i) => (
                    <tr key={r.id} className="result-row">
                      <td className="row-num">{i + 1}</td>
                      <td className="subdomain-cell">
                        <a
                          href={`https://${r.subdomain}`}
                          target="_blank"
                          rel="noreferrer"
                          className="subdomain-link"
                        >
                          {r.subdomain}
                        </a>
                      </td>
                      <td className="ip-cell">
                        {r.ips.map((ip) => (
                          <span key={ip} className="ip-tag">
                            {ip}
                          </span>
                        ))}
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            r.source === "crt.sh" ? "crt" : "wordlist"
                          }`}
                        >
                          {r.source}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {done && results.length === 0 && (
          <div className="empty-state">
            <div className="empty-icon">&#9678;</div>
            <p>
              No subdomains found for <strong>{domain}</strong>
            </p>
            <p className="empty-sub">
              Try checking if the domain is valid and publicly accessible.
            </p>
          </div>
        )}
      </main>

      <footer className="footer">
        <p>SubScan - For authorized security testing only. Use responsibly.</p>
      </footer>
    </div>
  );
}

export default App;
