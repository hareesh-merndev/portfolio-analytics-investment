USE portfolio_db;

-- 1. Coverage: how many rows and what date range?
SELECT COUNT(*) AS total_rows, COUNT(DISTINCT symbol) AS stocks,
       MIN(date) AS first_date, MAX(date) AS last_date
FROM daily_prices;

-- 2. Missing values (only daily_return should have any)
SELECT SUM(close IS NULL) AS missing_close,
       SUM(volume IS NULL) AS missing_volume,
       SUM(daily_return IS NULL) AS missing_return
FROM daily_prices;

-- 3. Impossible prices (expect 0)
SELECT COUNT(*) AS bad_rows FROM daily_prices
WHERE close <= 0 OR high < low;

-- 4. Stocks listed after January 2015
SELECT symbol, company_name, first_date, trading_days
FROM companies
WHERE first_date > '2015-01-31'
ORDER BY first_date;

-- 5. Stocks per sector
SELECT sector, COUNT(*) AS stocks
FROM companies
GROUP BY sector
ORDER BY stocks DESC;

-- 6. Ten biggest one-day falls
SELECT symbol, date, ROUND(daily_return * 100, 2) AS return_pct
FROM daily_prices
WHERE daily_return IS NOT NULL
ORDER BY daily_return
LIMIT 10;

-- 7. Average daily return by sector and year (in %)
SELECT c.sector, p.year, ROUND(AVG(p.daily_return) * 100, 3) AS avg_daily_pct
FROM daily_prices p
JOIN companies c ON c.symbol = p.symbol
GROUP BY c.sector, p.year
ORDER BY c.sector, p.year;
