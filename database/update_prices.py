"""Add new trading days to MySQL. Safe to run again: it never adds a date twice."""
import os
from datetime import date, timedelta
from pathlib import Path

import pandas as pd
import yfinance as yf
from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL

load_dotenv(Path(__file__).resolve().parent.parent / ".env")
engine = create_engine(URL.create(
    "mysql+pymysql", username=os.getenv("DB_USER", "root"),
    password=os.getenv("DB_PASSWORD"), host=os.getenv("DB_HOST", "localhost"),
    database="portfolio_db"))


def new_rows(ticker, last):
    """Rows after `last`, up to yesterday (today's candle may be unfinished)."""
    raw = yf.Ticker(ticker).history(start=str(last - timedelta(days=15)),
                                    end=str(date.today()), auto_adjust=False)
    if raw.empty:
        return raw
    raw.columns = [c.lower().replace(" ", "_") for c in raw.columns]
    raw.index = pd.to_datetime(raw.index.strftime("%Y-%m-%d"))
    raw = raw.dropna(subset=["close"])
    raw = raw[~((raw.volume == 0) & (raw.high == raw.low))] if ticker != "^NSEI" else raw
    adjusted = raw.adj_close if "adj_close" in raw else raw.close
    raw["adj_close"] = adjusted
    raw["daily_return"] = adjusted.pct_change()
    fresh = raw[raw.index > pd.Timestamp(last)].copy()
    fresh["date"] = fresh.index.date
    return fresh


def as_date(value):
    return pd.Timestamp(value).date()


def main():
    with engine.connect() as conn:
        stocks = conn.execute(text(
            "SELECT symbol, MAX(date) FROM daily_prices GROUP BY symbol")).all()
        index_last = conn.execute(text("SELECT MAX(date) FROM index_prices")).scalar()

    added, problems = 0, []
    for symbol, last in stocks:
        try:
            df = new_rows(f"{symbol}.NS", as_date(last))
            if df.empty:
                continue
            big = df.daily_return.abs() > 0.25  # likely demerger or split: check by hand
            for d, r in df.loc[big, "daily_return"].items():
                problems.append(f"CHECK {symbol} {d.date()}: moved {r:.0%}, return left blank")
            df.loc[big, "daily_return"] = None
            df["symbol"] = symbol
            df["year"], df["month"] = df.index.year, df.index.month
            df["quarter"] = df.index.quarter
            cols = ["symbol", "date", "open", "high", "low", "close", "adj_close",
                    "volume", "daily_return", "year", "month", "quarter"]
            with engine.begin() as conn:
                df[cols].to_sql("daily_prices", conn, if_exists="append", index=False)
                conn.execute(text(
                    "UPDATE companies SET last_date = :d, trading_days = trading_days + :n "
                    "WHERE symbol = :s"), {"d": str(df.date.max()), "n": len(df), "s": symbol})
            added += len(df)
        except Exception as error:
            problems.append(f"FAILED {symbol}: {error}")

    try:
        nifty = new_rows("^NSEI", as_date(index_last))
        if not nifty.empty:
            with engine.begin() as conn:
                nifty[["date", "open", "high", "low", "close", "daily_return"]].to_sql(
                    "index_prices", conn, if_exists="append", index=False)
            print("Nifty days added:", len(nifty))
    except Exception as error:
        problems.append(f"FAILED Nifty: {error}")

    print(f"Stock rows added: {added}")
    print("\n".join(problems))


if __name__ == "__main__":
    main()
