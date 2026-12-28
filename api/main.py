"""FastAPI service for the portfolio analytics project. Run from the project folder:
   uvicorn api.main:app --reload
"""
import os
import time
from pathlib import Path

import certifi
import numpy as np
import pandas as pd
import yfinance as yf
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL

load_dotenv(Path(__file__).resolve().parent.parent / ".env")
# Hosted databases need an encrypted connection (set DB_SSL=true there)
ssl_args = ({"ssl_ca": certifi.where(), "ssl_verify_cert": True, "ssl_verify_identity": True}
            if os.getenv("DB_SSL") == "true" else {})
engine = create_engine(URL.create(
    "mysql+pymysql", username=os.getenv("DB_USER", "root"),
    password=os.getenv("DB_PASSWORD"), host=os.getenv("DB_HOST", "localhost"),
    port=int(os.getenv("DB_PORT", "3306")), database="portfolio_db"),
    pool_pre_ping=True, connect_args=ssl_args)

app = FastAPI(title="Portfolio Analytics API")
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("FRONTEND_URL", "http://localhost:5173").split(","),
                   allow_methods=["GET"], allow_headers=["*"])


def read(sql, **params):
    return pd.read_sql(text(sql), engine, params=params)


def records(df):
    """Turn a table into JSON-safe rows (blank values become null)."""
    return df.astype(object).where(df.notna(), None).to_dict("records")


def returns_of(symbol):
    df = read("SELECT date, daily_return FROM daily_prices WHERE symbol = :s ORDER BY date",
              s=symbol.upper())
    if df.empty:
        raise HTTPException(404, "Unknown stock symbol")
    df["date"] = pd.to_datetime(df.date).dt.strftime("%Y-%m-%d")
    df["daily_return"] = df.daily_return.astype(float).fillna(0)
    return df


@app.get("/companies")
def companies():
    return records(read("SELECT symbol, company_name, sector FROM companies ORDER BY symbol"))


@app.get("/stocks/{symbol}/metrics")
def stock_metrics(symbol: str):
    df = read("SELECT * FROM stock_metrics WHERE symbol = :s", s=symbol.upper())
    if df.empty:
        raise HTTPException(404, "No five-year metrics for this stock")
    return records(df)[0]


@app.get("/stocks/{symbol}/history")
def history(symbol: str, start: str = "2022-01-01"):
    df = returns_of(symbol)
    df = df[df.date >= start].copy()
    if df.empty:
        raise HTTPException(404, "No data after this date")
    df.iloc[0, df.columns.get_loc("daily_return")] = 0
    df["growth"] = (1 + df.daily_return).cumprod().round(4)
    return records(df[["date", "growth"]])


@app.get("/portfolios")
def portfolios():
    return records(read("SELECT * FROM portfolio_metrics"))


@app.get("/simulate")
def simulate(strategy: str = "Sector Diversified",
             amount: float = Query(100000, gt=0, le=1e9),
             years: int = Query(1, ge=1, le=5)):
    df = read("SELECT growth FROM portfolio_daily WHERE strategy = :s ORDER BY date", s=strategy)
    if df.empty:
        raise HTTPException(404, "Unknown strategy")
    r = df.growth.pct_change().dropna().to_numpy()
    days, block, runs = 252 * years, 20, 5000
    rng = np.random.default_rng(42)
    starts = rng.integers(0, len(r) - block, size=(runs, days // block + 1))
    index = (starts[:, :, None] + np.arange(block)).reshape(runs, -1)[:, :days]
    end = amount * np.prod(1 + r[index], axis=1)
    low, mid, high = np.percentile(end, [5, 50, 95])
    return {"strategy": strategy, "years": years, "invested": amount,
            "bad_case": round(low), "middle": round(mid), "good_case": round(high),
            "chance_of_loss": round(float((end < amount).mean()), 3),
            "note": "Based on past returns. Not a prediction or advice."}


@app.get("/patterns/{symbol}")
def patterns(symbol: str):
    window, ahead = 60, 20
    df = returns_of(symbol)
    level = (1 + df.daily_return).cumprod().to_numpy()
    if len(level) < 3 * window:
        raise HTTPException(400, "Not enough history")
    today = level[-window:] / level[-window]
    found = []
    for i in range(len(level) - 2 * window - ahead):
        past = level[i:i + window] / level[i]
        end = i + window - 1
        found.append((np.sqrt(np.mean((past - today) ** 2)), i, level[end + ahead] / level[end] - 1))
    matches = []
    for distance, i, after in sorted(found):
        if all(abs(i - m[0]) >= window for m in matches):
            matches.append((i, after))
        if len(matches) == 10:
            break
    return {"matches": [{"from": df.date.iloc[i], "to": df.date.iloc[i + window - 1],
                         "next_20_days": round(float(a), 4)} for i, a in matches],
            "note": "Past similarity does not predict the future."}


_price_cache = {}


@app.get("/stocks/{symbol}/price")
def market_price(symbol: str):
    """Latest NSE price from Yahoo Finance (may be delayed), for virtual trading only."""
    symbol = symbol.upper()
    saved = _price_cache.get(symbol)
    if saved and time.time() - saved[0] < 60:  # ask Yahoo at most once a minute
        return saved[1]
    if read("SELECT symbol FROM companies WHERE symbol = :s", s=symbol).empty:
        raise HTTPException(404, "Unknown stock symbol")
    try:
        bars = yf.Ticker(f"{symbol}.NS").history(period="5d", auto_adjust=False).dropna(subset=["Close"])
        quote = {"symbol": symbol, "date": str(bars.index[-1])[:10],
                 "price": round(float(bars.Close.iloc[-1]), 2)}
    except Exception:
        raise HTTPException(503, "Market price is unavailable. Try again shortly.")
    _price_cache[symbol] = (time.time(), quote)
    return quote


@app.get("/portfolios/growth")
def portfolio_growth():
    """Weekly value of 1 rupee in each strategy, for the comparison chart."""
    df = read("SELECT date, strategy, growth FROM portfolio_daily")
    df["date"] = pd.to_datetime(df.date)
    wide = df.pivot(index="date", columns="strategy", values="growth").sort_index()
    wide = wide.resample("W").last().dropna().round(3).reset_index()
    wide["date"] = wide.date.dt.strftime("%Y-%m-%d")
    return records(wide)
