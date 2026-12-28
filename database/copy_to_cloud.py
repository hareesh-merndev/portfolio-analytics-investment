"""Copy every table from local MySQL to the hosted database. Safe to run again."""
import os
from pathlib import Path

import certifi
import pandas as pd
from dotenv import dotenv_values
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import URL

HERE = Path(__file__).resolve().parent
local_env = dotenv_values(HERE.parent / ".env")
cloud_env = dotenv_values(HERE.parent / ".env.cloud")


def make_engine(env, database=None, ssl=False):
    args = ({"ssl_ca": certifi.where(), "ssl_verify_cert": True,
             "ssl_verify_identity": True} if ssl else {})
    return create_engine(URL.create(
        "mysql+pymysql", username=env["DB_USER"], password=env["DB_PASSWORD"],
        host=env.get("DB_HOST", "localhost"), port=int(env.get("DB_PORT", 3306)),
        database=database), connect_args=args, pool_pre_ping=True)


local = make_engine(local_env, "portfolio_db")

# create the database and the three main tables online
schema = (HERE / "schema.sql").read_text()
with make_engine(cloud_env, ssl=True).begin() as conn:
    for statement in schema.split(";"):
        if statement.strip():
            conn.execute(text(statement))
cloud = make_engine(cloud_env, "portfolio_db", ssl=True)

main_tables = ["companies", "daily_prices", "index_prices"]
with cloud.begin() as conn:  # children first
    for table in ["daily_prices", "index_prices", "companies"]:
        conn.execute(text(f"DELETE FROM {table}"))

others = [t for t in inspect(local).get_table_names() if t not in main_tables]
for table in main_tables + others:
    mode = "append" if table in main_tables else "replace"
    total = 0
    for chunk in pd.read_sql(f"SELECT * FROM `{table}`", local, chunksize=10000):
        chunk.to_sql(table, cloud, if_exists=mode, index=False,
                     chunksize=2000, method="multi")
        mode, total = "append", total + len(chunk)
        print(f"{table}: {total:,} rows", end="\r")
    print(f"{table}: {total:,} rows copied")
