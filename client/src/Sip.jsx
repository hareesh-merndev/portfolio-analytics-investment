import { useEffect, useState } from "react";

const PY = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
const inr = (v) => `₹${Math.round(v).toLocaleString("en-IN")}`;

// Fixed-rate projection: invest at the start of each month
export function project({ monthly, years, rate, stepUp, inflation }) {
  const r = rate / 100 / 12;
  let value = 0, invested = 0;
  for (let m = 0; m < years * 12; m++) {
    const amount = monthly * (1 + stepUp / 100) ** Math.floor(m / 12);
    invested += amount;
    value = (value + amount) * (1 + r);
  }
  return { invested, value, today: value / (1 + inflation / 100) ** years };
}

// Replay the same SIP on real past prices
function replay(series, { monthly, years, stepUp }) {
  const end = new Date(series.at(-1).date);
  const start = new Date(end);
  start.setFullYear(start.getFullYear() - years);
  if (new Date(series[0].date) > new Date(start.getTime() + 10 * 864e5)) return null;
  let units = 0, invested = 0, month = "", count = 0;
  for (const p of series) {
    if (new Date(p.date) <= start || p.date.slice(0, 7) === month || count === years * 12) continue;
    month = p.date.slice(0, 7);
    const amount = monthly * (1 + stepUp / 100) ** Math.floor(count / 12);
    units += amount / p.growth;
    invested += amount;
    count++;
  }
  return { invested, value: units * series.at(-1).growth };
}

// Yearly return of every past period of this length: low, middle and high
function pastReturns(series, years) {
  const out = [];
  let j = 0;
  for (const p of series) {
    const from = new Date(p.date);
    from.setFullYear(from.getFullYear() - years);
    while (new Date(series[j + 1]?.date) <= from) j++;
    if (new Date(series[j].date) <= from)
      out.push((p.growth / series[j].growth) ** (1 / years) - 1);
  }
  if (out.length < 20) return null;
  out.sort((a, b) => a - b);
  const at = (q) => Math.round(out[Math.floor(q * (out.length - 1))] * 1000) / 10;
  return [["Low", at(0.1)], ["Middle", at(0.5)], ["High", at(0.9)]];
}

export default function Sip({ companies }) {
  const [form, setForm] = useState({ monthly: 5000, years: 5, rate: 12, stepUp: 10, inflation: 6 });
  const [choice, setChoice] = useState("p:Nifty 50");
  const [portfolios, setPortfolios] = useState([]);
  const [series, setSeries] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`${PY}/portfolios/growth`).then((r) => r.json()).then(setPortfolios)
      .catch(() => setError("Cannot reach the server. Is it running?"));
  }, []);

  useEffect(() => {
    let current = true;
    const name = choice.slice(2);
    setSeries([]); setError("");
    if (choice.startsWith("p:")) {
      setSeries(portfolios.map((row) => ({ date: row.date, growth: row[name] })));
    } else {
      fetch(`${PY}/stocks/${encodeURIComponent(name)}/history?start=2015-01-01`)
        .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
        .then((d) => current && setSeries(d))
        .catch(() => current && setError("No price history for this stock."));
    }
    return () => { current = false; };
  }, [choice, portfolios]);

  const valid = form.monthly >= 100 && Number.isInteger(form.years) && form.years >= 1 && form.years <= 40;
  const plan = valid && project(form);
  const past = valid && series.length > 0 && replay(series, form);
  const history = valid && series.length > 0 && pastReturns(series, form.years);
  const names = Object.keys(portfolios[0] || {}).filter((k) => k !== "date");
  const field = (key, label) => (
    <label>{label}<br />
      <input type="number" min={key === "rate" ? -50 : 0} value={form[key]}
             onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })} />
    </label>
  );
  const show = (items) => (
    <dl>{items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  );

  return (
    <section>
      <h2>SIP calculator</h2>
      <div className="row">
        {field("monthly", "Monthly amount (₹)")}
        {field("years", "Years")}
        {field("stepUp", "Yearly increase (%)")}
        {field("rate", "Assumed return (%)")}
        {field("inflation", "Inflation (%)")}
      </div>
      {!valid && <p className="error">Enter at least ₹100 and 1 to 40 whole years.</p>}
      {plan && (
        <>
          <h2>If returns were a steady {form.rate}% a year</h2>
          {show([["You invest", inr(plan.invested)], ["Value", inr(plan.value)],
                 ["Value in today's money", inr(plan.today)]])}
        </>
      )}
      <h2>What the same SIP did in the past</h2>
      <select value={choice} onChange={(e) => setChoice(e.target.value)}>
        {names.map((n) => <option key={n} value={`p:${n}`}>{n}</option>)}
        {companies.map((c) => <option key={c.symbol} value={`s:${c.symbol}`}>{c.company_name}</option>)}
      </select>
      {past && show([["You would have invested", inr(past.invested)], ["Value at the end", inr(past.value)],
                     ["Gain or loss", inr(past.value - past.invested)]])}
      {valid && series.length > 0 && !past && <p>Not enough history for {form.years} years. Try fewer.</p>}
      {history && (
        <>
          <p>Past yearly returns over {form.years}-year periods. Choose one to use it above:</p>
          <div className="row">
            {history.map(([k, v]) => (
              <button key={k} className="plain" onClick={() => setForm({ ...form, rate: v })}>{k}: {v}%</button>
            ))}
          </div>
        </>
      )}
      {error && <p className="error">{error}</p>}
      <p>Real markets do not give a steady return. Taxes and costs are not included.</p>
    </section>
  );
}
