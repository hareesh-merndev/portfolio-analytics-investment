"""Load the three CSV files into MySQL. Safe to run again."""
import os
from pathlib import Path

import pandas as pd
from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")

engine = create_engine(URL.create(
    "mysql+pymysql",
    username=os.getenv("DB_USER", "root"),
    password=os.environ["DB_PASSWORD"],
    host=os.getenv("DB_HOST", "localhost"),
    database="portfolio_db",
))

files = {  # parent table first
    "companies": "companies.csv",
    "daily_prices": "clean_prices.csv",
    "index_prices": "benchmark_nifty50.csv",
}

with engine.begin() as conn:  # all or nothing
    for table in reversed(list(files)):
        conn.execute(text(f"DELETE FROM {table}"))
    for table, name in files.items():
        df = pd.read_csv(ROOT / "data" / name)
        df.to_sql(table, conn, if_exists="append", index=False,
                  chunksize=5000, method="multi")
        print(f"{table}: {len(df):,} rows loaded")
