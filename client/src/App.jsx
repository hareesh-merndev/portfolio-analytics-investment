import { useEffect, useState } from "react";
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer } from "recharts";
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
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || data.detail || "Request failed");
  return data;
}

const pct = (v) => (v == null ? "–" : `${(v * 100).toFixed(1)}%`);
const inr = (v) => `₹${Math.round(v).toLocaleString("en-IN")}`;
const COLORS = ["#5eead4", "#a78bfa", "#fcd34d", "#fb7185", "#7dd3fc"];

function Login({ onLogin }) {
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
      onLogin((await call(`${NODE}/${path}`, { body: { email, password } })).token);
    } catch (err) { setError(err.message); setBusy(false); }
  };

  return (
    <main className="login">
      <h1>Trading Guild</h1>
      <p>See the risk behind every return. Explore 113 Indian stocks and practise with virtual money.</p>
      <form onSubmit={submit}>
        <h2>{isNew ? "Create your account" : "Welcome back"}</h2>
        <input type="email" placeholder="Email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <input type="password" placeholder="Password (8+ characters)" required minLength={8}
               value={password} onChange={(e) => setPassword(e.target.value)} />
        {isNew && <input type="password" placeholder="Confirm password" required
                         value={confirm} onChange={(e) => setConfirm(e.target.value)} />}
        <button disabled={busy}>{busy ? "Please wait…" : isNew ? "Create account" : "Log in"}</button>
        <button type="button" className="plain" onClick={() => { setIsNew(!isNew); setError(""); setConfirm(""); }}>
          {isNew ? "I already have an account" : "Create a new account"}
        </button>
        {error && <p className="error">{error}</p>}
      </form>
    </main>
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

const Figures = ({ items }) => (
  <dl>{items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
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

  const first = data?.history[0].date;
  const last = data?.history.at(-1).date;
  const end = to || last;
  const period = data && periodStats(data.history, from, end);

  return (
    <section>
      <div className="row">
        <select value={symbol} onChange={(e) => setSymbol(e.target.value)}>
          {companies.map((c) => <option key={c.symbol} value={c.symbol}>{c.company_name}</option>)}
        </select>
        <label>From <input type="date" value={from} min={first} max={end} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>To <input type="date" value={end || ""} min={from} max={last} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      {data && <p>Data available from {first} to {last}.</p>}
      {error && <p className="error">{error}</p>}
      {!data && !error && <p>Loading…</p>}
      {data && !period && <p>No data for these dates. Choose a wider period.</p>}
      {period && (
        <>
          <h2>Growth of ₹1 from {period.data[0].date} to {period.data.at(-1).date}</h2>
          <Chart data={period.data} />
          <Figures items={[["Total change", pct(period.change)], ["Volatility", pct(period.volatility)],
                           ["Worst fall", pct(period.worst)]]} />
        </>
      )}
      {data?.m && (
        <>
          <h2>Five-year figures (from 2022)</h2>
          <Figures items={[["Yearly growth", pct(data.m.cagr)], ["Volatility", pct(data.m.volatility)],
                           ["Worst fall", pct(data.m.max_drawdown)], ["Sharpe", data.m.sharpe], ["Beta", data.m.beta]]} />
        </>
      )}
    </section>
  );
}

const Chart = ({ data }) => (
  <ResponsiveContainer width="100%" height={320}>
    <LineChart data={data}>
      <XAxis dataKey="date" minTickGap={60} />
      <YAxis domain={["auto", "auto"]} width={45} />
      <Tooltip />
      <Line dataKey="growth" stroke="#5eead4" dot={false} strokeWidth={2} />
    </LineChart>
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
      <h2>Backtest, 2019 to 2026</h2>
      <div className="scroll"><table>
        <thead><tr><th>Strategy</th><th>Yearly growth</th><th>Volatility</th><th>Worst fall</th><th>Sharpe</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.strategy}><td>{r.strategy}</td><td>{pct(r.cagr)}</td><td>{pct(r.volatility)}</td>
              <td>{pct(r.max_drawdown)}</td><td>{r.sharpe}</td></tr>
        ))}</tbody>
      </table></div>

      <h2>Value of ₹1 invested in January 2019</h2>
      <ResponsiveContainer width="100%" height={340}>
        <LineChart data={growth}>
          <XAxis dataKey="date" minTickGap={60} />
          <YAxis width={45} />
          <Tooltip />
          <Legend />
          {names.map((n, i) => <Line key={n} dataKey={n} stroke={COLORS[i]} dot={false} />)}
        </LineChart>
      </ResponsiveContainer>

      <h2>Growth compared with volatility</h2>
      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={rows}>
          <XAxis dataKey="strategy" />
          <YAxis width={45} tickFormatter={(v) => `${Math.round(v * 100)}%`} />
          <Tooltip formatter={pct} />
          <Legend />
          <Bar dataKey="cagr" name="Yearly growth" fill="#5eead4" />
          <Bar dataKey="volatility" name="Volatility" fill="#a78bfa" />
        </BarChart>
      </ResponsiveContainer>
      <h2>Where could an investment be after one year?</h2>
      <div className="row">
        <select value={strategy} onChange={(e) => setStrategy(e.target.value)}>
          {rows.map((r) => <option key={r.strategy}>{r.strategy}</option>)}
        </select>
        <input type="number" min="1000" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <button onClick={simulate}>Run simulation</button>
      </div>
      {result && (
        <dl>
          <div><dt>Bad case</dt><dd>{inr(result.bad_case)}</dd></div>
          <div><dt>Middle</dt><dd>{inr(result.middle)}</dd></div>
          <div><dt>Good case</dt><dd>{inr(result.good_case)}</dd></div>
          <div><dt>Chance of loss</dt><dd>{pct(result.chance_of_loss)}</dd></div>
        </dl>
      )}
      {error && <p className="error">{error}</p>}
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
        .then((q) => setPrices((p) => ({ ...p, [q.symbol]: q.price })))
        .catch(() => {}));
  }, [account, tick]);

  const holdings = account?.holdings || [];
  const priced = holdings.every((h) => prices[h.symbol]);
  const stockValue = holdings.reduce((sum, h) => sum + h.quantity * (prices[h.symbol] || 0), 0);
  const profit = holdings.reduce((sum, h) => sum + h.quantity * ((prices[h.symbol] || 0) - h.avgPrice), 0);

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
      <dl>
        <div><dt>Cash</dt><dd>{account ? inr(account.cash) : "…"}</dd></div>
        <div><dt>Stocks now</dt><dd>{account && priced ? inr(stockValue) : "…"}</dd></div>
        <div><dt>Total value</dt><dd>{account && priced ? inr(account.cash + stockValue) : "…"}</dd></div>
        <div><dt>Profit or loss</dt>
          <dd className={profit < 0 ? "error" : "gain"}>{account && priced ? inr(profit) : "…"}</dd></div>
      </dl>
      <div className="row">
        <select value={symbol} onChange={(e) => setSymbol(e.target.value)}>
          {companies.map((c) => <option key={c.symbol} value={c.symbol}>{c.company_name}</option>)}
        </select>
        <input type="number" min="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        <button onClick={() => trade("buy")}>Buy</button>
        <button className="plain" onClick={() => trade("sell")}>Sell</button>
      </div>
      {quote && <p>Price ₹{quote.price} on {quote.date} (Yahoo Finance, may be delayed. Virtual money, no real orders.)</p>}
      {message && <p role="status">{message}</p>}
      <div className="scroll"><table>
        <thead><tr><th>Stock</th><th>Quantity</th><th>Average price</th><th>Current price</th><th>Profit or loss</th></tr></thead>
        <tbody>{holdings.map((h) => {
          const now = prices[h.symbol];
          const gain = h.quantity * (now - h.avgPrice);
          return (
            <tr key={h.symbol}><td>{h.symbol}</td><td>{h.quantity}</td><td>₹{h.avgPrice.toFixed(2)}</td>
              <td>{now ? `₹${now.toFixed(2)}` : "…"}</td>
              <td className={gain < 0 ? "error" : "gain"}>{now ? inr(gain) : "…"}</td></tr>
          );
        })}</tbody>
      </table></div>
      {account?.holdings.length === 0 && <p>You own no stocks yet. Choose one above and press Buy.</p>}

      <h2>Trade history</h2>
      <div className="scroll"><table>
        <thead><tr><th>Date and time</th><th>Action</th><th>Stock</th><th>Quantity</th><th>Price</th><th>Amount</th></tr></thead>
        <tbody>{[...(account?.trades || [])].reverse().map((t, i) => (
          <tr key={`${t.at}-${i}`}>
            <td>{new Date(t.at).toLocaleString("en-IN")}</td>
            <td className={t.side === "buy" ? "gain" : "error"}>{t.side === "buy" ? "Bought" : "Sold"}</td>
            <td>{t.symbol}</td><td>{t.quantity}</td>
            <td>₹{t.price.toFixed(2)}</td><td>{inr(t.quantity * t.price)}</td>
          </tr>
        ))}</tbody>
      </table></div>
      {account?.trades.length === 0 && <p>No trades yet.</p>}
    </section>
  );
}

export default function App() {
  const [token, setToken] = useState(localStorage.getItem("token"));
  const [tab, setTab] = useState("Stocks");
  const [companies, setCompanies] = useState([]);
  const [symbol, setSymbol] = useState("TCS");
  const [error, setError] = useState("");

  useEffect(() => {
    if (token) call(`${PY}/companies`).then(setCompanies).catch((e) => setError(e.message));
  }, [token]);

  const login = (t) => { localStorage.setItem("token", t); setToken(t); };
  const logout = () => { localStorage.removeItem("token"); setToken(null); };
  if (!token) return <Login onLogin={login} />;

  return (
    <main>
      <header>
        <h1>Trading Guild</h1>
        <p>Smart portfolio risk, return and investment analytics</p>
      </header>
      <nav>
        {["Stocks", "Portfolios", "SIP", "Trade"].map((t) => (
          <button key={t} className={tab === t ? "tab active" : "tab"} onClick={() => setTab(t)}>{t}</button>
        ))}
        <button className="tab out" onClick={logout}>Log out</button>
      </nav>
      {error && <p className="error">{error}</p>}
      {tab === "Stocks" && <Stocks {...{ symbol, setSymbol, companies }} />}
      {tab === "Portfolios" && <Portfolios />}
      {tab === "SIP" && <Sip companies={companies} />}
      {tab === "Trade" && <Trade {...{ token, companies, symbol, setSymbol }} />}
      <footer>Historical analysis for learning. Not investment advice or a prediction.</footer>
    </main>
  );
}
