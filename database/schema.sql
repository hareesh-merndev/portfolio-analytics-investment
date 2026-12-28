CREATE DATABASE IF NOT EXISTS portfolio_db;
USE portfolio_db;

CREATE TABLE IF NOT EXISTS companies (
  symbol        VARCHAR(20) PRIMARY KEY,
  company_name  VARCHAR(100) NOT NULL,
  sector        VARCHAR(50)  NOT NULL,
  industry      VARCHAR(60)  NOT NULL,
  first_date    DATE,
  last_date     DATE,
  trading_days  INT
);

CREATE TABLE IF NOT EXISTS daily_prices (
  symbol        VARCHAR(20) NOT NULL,
  date          DATE NOT NULL,
  open          DOUBLE,
  high          DOUBLE,
  low           DOUBLE,
  close         DOUBLE,
  adj_close     DOUBLE,
  volume        BIGINT,
  daily_return  DOUBLE NULL,
  year          SMALLINT,
  month         TINYINT,
  quarter       TINYINT,
  PRIMARY KEY (symbol, date),
  INDEX idx_date (date),
  FOREIGN KEY (symbol) REFERENCES companies(symbol)
);

CREATE TABLE IF NOT EXISTS index_prices (
  date          DATE PRIMARY KEY,
  open          DOUBLE,
  high          DOUBLE,
  low           DOUBLE,
  close         DOUBLE,
  daily_return  DOUBLE NULL
);
