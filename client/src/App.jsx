import { useEffect, useRef, useState } from "react";
import {
  AreaChart, Area, LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from "recharts";
import Sip from "./Sip";

const PY = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
const NODE = `${import.meta.env.VITE_NODE_URL || "http://localhost:5000"}/api`;

async function call(url, { token, body } = {}) {
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: {
      ...(body && { "Content-Type": "application/json" }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  }).catch(() => { throw new Error("Cannot reach the server. Is it running?"); });
  const data = await res.json().catch(() => { throw new Error("The server sent an unexpected reply. Try again."); });
  if (!res.ok) throw new Error(data.message || (typeof data.detail === "string" && data.detail) || "Request failed");
  return data;
}

const pct = (v) => (v == null ? "–" : `${(v * 100).toFixed(1)}%`);
const inr = (v) => `${Math.round(v) < 0 ? "-" : ""}₹${Math.abs(Math.round(v)).toLocaleString("en-IN")}`;
// These come from index.css, so the charts follow night and day mode
const COLORS = ["var(--teal)", "var(--violet)", "var(--gold)", "var(--rose)", "var(--sky)"];

// Browser storage can be blocked, so never let it stop the page
const load = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const save = (key, value) => {
  try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* not saved */ }
};

// The email inside the login token, for people who were already logged in
function emailFromToken(token) {
  try {
    return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).email || "";
  } catch { return ""; }
}

// Set night or day before the first paint, and brand the browser tab
const firstTheme = load("theme") === "day" ? "day" : "night";
document.documentElement.dataset.theme = firstTheme;
document.title = "Nexa Trade | Smart portfolio analytics";
{
  const svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'><rect width='40' height='40' rx='9' fill='#0f766e'/>"
    + "<path d='M11.5 32V14.5L28.5 27V8' fill='none' stroke='#fff' stroke-width='5'/></svg>";
  let icon = document.querySelector("link[rel~='icon']");
  if (!icon) { icon = document.createElement("link"); icon.rel = "icon"; document.head.append(icon); }
  icon.type = "image/svg+xml";
  icon.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const Logo = () => (
  <svg className="logo" viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <rect width="40" height="40" rx="9" fill="var(--teal)" />
    <path d="M11.5 32V14.5L28.5 27V8" stroke="var(--on-teal)" strokeWidth="5" />
  </svg>
);

function ThemeToggle({ theme, setTheme }) {
  const next = theme === "night" ? "day" : "night";
  return (
    <button type="button" className="theme" onClick={() => setTheme(next)}
            aria-label={`Switch to ${next} mode`} title={`Switch to ${next} mode`}>
      <span className={theme === "night" ? "on" : ""}>
        <svg viewBox="0 0 18 18" aria-hidden="true"><path d="M15 10.8A6.5 6.5 0 0 1 7.2 3a6.5 6.5 0 1 0 7.8 7.8z" /></svg>
      </span>
      <span className={theme === "day" ? "on" : ""}>
        <svg viewBox="0 0 18 18" aria-hidden="true">
          <circle cx="9" cy="9" r="3.4" />
          <path d="M9 1.5v1.8M9 14.7v1.8M1.5 9h1.8M14.7 9h1.8M3.7 3.7L5 5M13 13l1.3 1.3M3.7 14.3L5 13M13 5l1.3-1.3" />
        </svg>
      </span>
    </button>
  );
}

function UserMenu({ name, email, onProfile }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const escape = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const shown = name || email.split("@")[0] || "Account";
  return (
    <div className="user" ref={box}>
      <button type="button" className="plain user-button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="avatar">{shown.slice(0, 1).toUpperCase()}</span>
        <span className="user-name">{shown}</span>
        <svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 5l4 4 4-4" /></svg>
      </button>
      {open && (
        <div className="menu">
          <div className="menu-head"><strong>{shown}</strong>{email && <span>{email}</span>}</div>
          <button type="button" onClick={() => { setOpen(false); onProfile(); }}>My profile</button>
        </div>
      )}
    </div>
  );
}

function Profile({ name, email, onSave }) {
  const [draft, setDraft] = useState(name);
  const [saved, setSaved] = useState(false);
  return (
    <section>
      <h2>Your account</h2>
      <form className="panel profile" onSubmit={(e) => { e.preventDefault(); onSave(draft.trim()); setSaved(true); }}>
        <h3>My profile</h3>
        <label className="field">Name
          <input value={draft} maxLength={40} placeholder="Your name" autoComplete="name"
                 onChange={(e) => { setDraft(e.target.value); setSaved(false); }} />
        </label>
        {email && <label className="field">Email<input value={email} readOnly /></label>}
        <button>Save profile</button>
        <p role="status">{saved ? "Saved." : "Your name is saved in this browser only."}</p>
      </form>
    </section>
  );
}

function Login({ onLogin, theme, setTheme }) {
  const [isNew, setIsNew] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (isNew && password !== confirm) return setError("The two passwords do not match.");
    setError(""); setBusy(true);
    try {
      const path = isNew ? "register" : "login";
      onLogin((await call(`${NODE}/${path}`, { body: { email, password } })).token, email);
    } catch (err) { setError(err.message); setBusy(false); }
  };

  return (
    <>
      <div className="login-top"><ThemeToggle {...{ theme, setTheme }} /></div>
      <main className="login">
        <h1 className="brand"><Logo />Nexa Trade</h1>
        <p>See the risk behind every return. Explore 113 Indian stocks and practise with virtual money.</p>
        <form onSubmit={submit}>
          <h2>{isNew ? "Create your account" : "Welcome back"}</h2>
          <input type="email" placeholder="Email" aria-label="Email" autoComplete="email" required
                 value={email} onChange={(e) => setEmail(e.target.value)} />
          <input type="password" placeholder="Password (8+ characters)" aria-label="Password" required minLength={8}
                 autoComplete={isNew ? "new-password" : "current-password"}
                 value={password} onChange={(e) => setPassword(e.target.value)} />
          {isNew && <input type="password" placeholder="Confirm password" aria-label="Confirm password" required
                           autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />}
          <button disabled={busy}>{busy ? "Please wait…" : isNew ? "Create account" : "Log in"}</button>
          <button type="button" className="plain" onClick={() => { setIsNew(!isNew); setError(""); setConfirm(""); }}>
            {isNew ? "I already have an account" : "Create a new account"}
          </button>
          {error && <p className="error" role="alert">{error}</p>}
        </form>
      </main>
    </>
  );
}

// Figures for just the chosen dates, restarted at 1
function periodStats(history, from, to) {
  const rows = history.filter((p) => p.date >= from && p.date <= to);
  if (rows.length < 2) return null;
  const data = rows.map((p) => ({ date: p.date, growth: +(p.growth / rows[0].growth).toFixed(4) }));
  const returns = data.slice(1).map((p, i) => p.growth / data[i].growth - 1);
  const mean = returns.reduce((a, r) => a + r, 0) / returns.length;
  const variance = returns.reduce((a, r) => a + (r - mean) ** 2, 0) / (returns.length - 1);
  let peak = 1, worst = 0;
  for (const p of data) { peak = Math.max(peak, p.growth); worst = Math.min(worst, p.growth / peak - 1); }
  return { data, change: data.at(-1).growth - 1,
           volatility: returns.length > 1 ? Math.sqrt(variance * 252) : null, worst };
}

const tone = (v) => (v == null || v === 0 ? "" : v < 0 ? "error" : "gain");

const Figures = ({ items }) => (
  <dl className="figures">
    {items.map(([k, v, c]) => <div key={k}><dt>{k}</dt><dd className={c || undefined}>{v}</dd></div>)}
  </dl>
);

function Stocks({ symbol, setSymbol, companies }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [from, setFrom] = useState("2022-01-01");
  const [to, setTo] = useState("");
  useEffect(() => {
    let current = true;
    setData(null); setError("");
    Promise.all([
      call(`${PY}/stocks/${encodeURIComponent(symbol)}/history?start=2015-01-01`),
      call(`${PY}/stocks/${encodeURIComponent(symbol)}/metrics`).catch(() => null),
    ]).then(([history, m]) => current && setData({ history, m }))
      .catch((e) => current && setError(e.message));
    return () => { current = false; };
  }, [symbol]);

  const first = data?.history[0]?.date;
  const last = data?.history.at(-1)?.date;
  const end = to || last;
  const period = data && periodStats(data.history, from, end);

  return (
    <section>
      <div className="row">
        <select className="company" aria-label="Company" value={symbol} onChange={(e) => setSymbol(e.target.value)}>
          {companies.map((c) => <option key={c.symbol} value={c.symbol}>{c.company_name}</option>)}
        </select>
        <label>From <input type="date" value={from} min={first} max={end} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>To <input type="date" value={end || ""} min={from} max={last} onChange={(e) => setTo(e.target.value)} /></label>
        {first && <span className="note">Data available from {first} to {last}.</span>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {!data && !error && <p>Loading…</p>}
      {data && !period && <p>No data for these dates. Choose a wider period.</p>}
      {(period || data?.m) && (
        <div className="split">
          {period && (
            <div className="panel wide">
              <h2>Growth of ₹1 from {period.data[0].date} to {period.data.at(-1).date}</h2>
              <Chart data={period.data} />
            </div>
          )}
          <div className="side">
            {period && (
              <div className="panel">
                <h2>Chosen dates</h2>
                <Figures items={[["Total change", pct(period.change), tone(period.change)],
                                 ["Volatility", pct(period.volatility)], ["Worst fall", pct(period.worst)]]} />
              </div>
            )}
            {data?.m && (
              <div className="panel">
                <h2>Five-year figures (from 2022)</h2>
                <Figures items={[["Yearly growth", pct(data.m.cagr), tone(data.m.cagr)],
                                 ["Volatility", pct(data.m.volatility)], ["Worst fall", pct(data.m.max_drawdown)],
                                 ["Sharpe", data.m.sharpe ?? "–"], ["Beta", data.m.beta ?? "–"]]} />
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

const Chart = ({ data }) => (
  <ResponsiveContainer width="100%" height={460}>
    <AreaChart data={data}>
      <CartesianGrid vertical={false} />
      <XAxis dataKey="date" minTickGap={60} />
      <YAxis domain={["auto", "auto"]} width={45} />
      <Tooltip />
      <Area dataKey="growth" name="Growth" stroke="var(--teal)" fill="var(--teal)" fillOpacity={0.14}
            dot={false} strokeWidth={2} />
    </AreaChart>
  </ResponsiveContainer>
);

function Portfolios() {
  const [rows, setRows] = useState([]);
  const [growth, setGrowth] = useState([]);
  const [amount, setAmount] = useState(100000);
  const [strategy, setStrategy] = useState("Sector Diversified");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    call(`${PY}/portfolios`).then(setRows).catch((e) => setError(e.message));
    call(`${PY}/portfolios/growth`).then(setGrowth).catch((e) => setError(e.message));
  }, []);
  const names = Object.keys(growth[0] || {}).filter((k) => k !== "date");

  const simulate = async () => {
    setError(""); setResult(null);
    try {
      setResult(await call(`${PY}/simulate?strategy=${encodeURIComponent(strategy)}&amount=${amount}`));
    } catch (e) { setError(e.message); }
  };

  return (
    <section>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="split even">
        <div className="panel wide">
          <h2>Value of ₹1 invested in January 2019</h2>
          <ResponsiveContainer width="100%" height={340}>
            <LineChart data={growth}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="date" minTickGap={60} />
              <YAxis width={45} />
              <Tooltip />
              <Legend />
              {names.map((n, i) => (
                <Line key={n} dataKey={n} stroke={COLORS[i % COLORS.length]} dot={false} strokeWidth={2} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="panel side">
          <h2>Backtest, 2019 to 2026</h2>
          <div className="scroll"><table>
            <thead><tr><th>Strategy</th><th className="num">Yearly growth</th><th className="num">Volatility</th>
              <th className="num">Worst fall</th><th className="num">Sharpe</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.strategy}><td><strong>{r.strategy}</strong></td><td className="num">{pct(r.cagr)}</td>
                <td className="num">{pct(r.volatility)}</td><td className="num">{pct(r.max_drawdown)}</td>
                <td className="num">{r.sharpe}</td></tr>
            ))}</tbody>
          </table></div>
        </div>
        <div className="panel wide">
          <h2>Growth compared with volatility</h2>
          <ResponsiveContainer width="100%" height={340}>
            <BarChart data={rows}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="strategy" />
              <YAxis width={45} tickFormatter={(v) => `${Math.round(v * 100)}%`} />
              <Tooltip formatter={(v) => pct(v)} />
              <Legend />
              <Bar dataKey="cagr" name="Yearly growth" fill="var(--teal)" radius={[4, 4, 0, 0]} maxBarSize={44} />
              <Bar dataKey="volatility" name="Volatility" fill="var(--violet)" radius={[4, 4, 0, 0]} maxBarSize={44} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="panel side">
          <h2>Where could an investment be after one year?</h2>
          <div className="stack">
            <select aria-label="Strategy" value={strategy} onChange={(e) => setStrategy(e.target.value)}>
              {rows.map((r) => <option key={r.strategy}>{r.strategy}</option>)}
            </select>
            <input type="number" min="1000" aria-label="Amount in rupees" value={amount}
                   onChange={(e) => setAmount(e.target.value)} />
            <button onClick={simulate}>Run simulation</button>
          </div>
          {result && (
            <Figures items={[["Bad case", inr(result.bad_case)], ["Middle", inr(result.middle)],
                             ["Good case", inr(result.good_case)], ["Chance of loss", pct(result.chance_of_loss)]]} />
          )}
        </div>
      </div>
    </section>
  );
}

function Trade({ token, companies, symbol, setSymbol }) {
  const [account, setAccount] = useState(null);
  const [quote, setQuote] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [message, setMessage] = useState("");
  const [prices, setPrices] = useState({});
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    account?.holdings.forEach((h) =>
      call(`${PY}/stocks/${encodeURIComponent(h.symbol)}/price`)
        .then((q) => setPrices((p) => ({ ...p, [h.symbol]: q.price })))
        .catch(() => {}));
  }, [account, tick]);

  const holdings = account?.holdings || [];
  const priced = holdings.every((h) => prices[h.symbol]);
  const stockValue = holdings.reduce((sum, h) => sum + h.quantity * (prices[h.symbol] || 0), 0);
  const profit = holdings.reduce((sum, h) => sum + h.quantity * ((prices[h.symbol] || 0) - h.avgPrice), 0);
  const ready = account && priced;

  useEffect(() => {
    call(`${NODE}/account`, { token }).then(setAccount).catch((e) => setMessage(e.message));
  }, [token]);
  useEffect(() => {
    let current = true;
    setQuote(null);
    call(`${PY}/stocks/${encodeURIComponent(symbol)}/price`)
      .then((q) => current && setQuote(q)).catch((e) => current && setMessage(e.message));
    return () => { current = false; };
  }, [symbol, tick]);

  const trade = async (side) => {
    try {
      setAccount(await call(`${NODE}/trade`, { token, body: { symbol, side, quantity: Number(quantity) } }));
      setMessage(side === "buy" ? "Bought" : "Sold");
    } catch (e) { setMessage(e.message); }
  };

  return (
    <section>
      <h2>Virtual trading</h2>
      <div className="panel">
        <Figures items={[["Cash", account ? inr(account.cash) : "…"], ["Stocks now", ready ? inr(stockValue) : "…"],
                         ["Total value", ready ? inr(account.cash + stockValue) : "…"],
                         ["Profit or loss", ready ? inr(profit) : "…", ready ? tone(profit) : ""]]} />
      </div>
      <div className="split order-first">
        <div className="wide">
          <div className="panel">
            <div className="scroll"><table>
              <thead><tr><th>Stock</th><th className="num">Quantity</th><th className="num">Average price</th>
                <th className="num">Current price</th><th className="num">Profit or loss</th></tr></thead>
              <tbody>{holdings.map((h) => {
                const now = prices[h.symbol];
                const gain = h.quantity * (now - h.avgPrice);
                return (
                  <tr key={h.symbol}><td><strong>{h.symbol}</strong></td><td className="num">{h.quantity}</td>
                    <td className="num">₹{h.avgPrice.toFixed(2)}</td>
                    <td className="num">{now ? `₹${now.toFixed(2)}` : "…"}</td>
                    <td className={`num ${now ? tone(gain) : ""}`}>{now ? inr(gain) : "…"}</td></tr>
                );
              })}</tbody>
            </table></div>
            {account?.holdings.length === 0 && <p>You own no stocks yet. Choose one and press Buy.</p>}
          </div>
          <div className="panel">
            <h2>Trade history</h2>
            <div className="scroll"><table>
              <thead><tr><th>Date and time</th><th>Action</th><th>Stock</th><th className="num">Quantity</th>
                <th className="num">Price</th><th className="num">Amount</th></tr></thead>
              <tbody>{[...(account?.trades || [])].reverse().map((t, i) => (
                <tr key={`${t.at}-${i}`}>
                  <td>{new Date(t.at).toLocaleString("en-IN")}</td>
                  <td className={t.side === "buy" ? "gain" : "error"}>{t.side === "buy" ? "Bought" : "Sold"}</td>
                  <td>{t.symbol}</td><td className="num">{t.quantity}</td>
                  <td className="num">₹{t.price.toFixed(2)}</td><td className="num">{inr(t.quantity * t.price)}</td>
                </tr>
              ))}</tbody>
            </table></div>
            {account?.trades?.length === 0 && <p>No trades yet.</p>}
          </div>
        </div>
        <div className="panel side">
          <h2>Place a trade</h2>
          <div className="stack">
            <select aria-label="Company" value={symbol} onChange={(e) => setSymbol(e.target.value)}>
              {companies.map((c) => <option key={c.symbol} value={c.symbol}>{c.company_name}</option>)}
            </select>
            <label className="field">Quantity
              <input type="number" min="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </label>
            <div className="pair">
              <button onClick={() => trade("buy")}>Buy</button>
              <button className="plain" onClick={() => trade("sell")}>Sell</button>
            </div>
          </div>
          {message && <p role="status" className="status">{message}</p>}
          {quote && <p>Price ₹{quote.price} on {quote.date} (Yahoo Finance, may be delayed. Virtual money, no real orders.)</p>}
        </div>
      </div>
    </section>
  );
}

export default function App() {
  const [token, setToken] = useState(() => load("token"));
  const [email, setEmail] = useState(() => load("email") || emailFromToken(load("token") || ""));
  const [name, setName] = useState(() => load(`name:${email}`) || "");
  const [theme, setTheme] = useState(firstTheme);
  const [tab, setTab] = useState("Stocks");
  const [companies, setCompanies] = useState([]);
  const [symbol, setSymbol] = useState("TCS");
  const [error, setError] = useState("");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    save("theme", theme);
  }, [theme]);
  useEffect(() => {
    if (token) call(`${PY}/companies`).then(setCompanies).catch((e) => setError(e.message));
  }, [token]);

  const login = (t, mail) => {
    save("token", t); save("email", mail);
    setEmail(mail); setName(load(`name:${mail}`) || ""); setError(""); setTab("Stocks"); setToken(t);
  };
  const logout = () => { save("token", null); save("email", null); setEmail(""); setName(""); setToken(null); };
  const saveName = (n) => { save(`name:${email}`, n || null); setName(n); };
  if (!token) return <Login onLogin={login} {...{ theme, setTheme }} />;

  return (
    <>
      <header className="topbar">
        <div className="brand-box">
          <Logo />
          <div>
            <h1 className="brand">Nexa Trade</h1>
            <p>Smart portfolio risk, return and investment analytics</p>
          </div>
        </div>
        <nav aria-label="Main">
          {["Stocks", "Portfolios", "SIP", "Trade"].map((t) => (
            <button key={t} className={tab === t ? "tab active" : "tab"} aria-current={tab === t ? "page" : undefined}
                    onClick={() => setTab(t)}>{t}</button>
          ))}
        </nav>
        <div className="tools">
          <ThemeToggle {...{ theme, setTheme }} />
          <UserMenu name={name} email={email} onProfile={() => setTab("Profile")} />
          <button className="tab out" onClick={logout}>Log out</button>
        </div>
      </header>
      <main>
        {error && <p className="error" role="alert">{error}</p>}
        {tab === "Stocks" && <Stocks {...{ symbol, setSymbol, companies }} />}
        {tab === "Portfolios" && <Portfolios />}
        {tab === "SIP" && <Sip companies={companies} />}
        {tab === "Trade" && <Trade {...{ token, companies, symbol, setSymbol }} />}
        {tab === "Profile" && <Profile name={name} email={email} onSave={saveName} />}
        <footer>Historical analysis for learning. Not investment advice or a prediction.</footer>
      </main>
    </>
  );
}
