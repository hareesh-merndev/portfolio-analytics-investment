@echo off
cd /d %~dp0..
call venv\Scripts\activate
python database\update_prices.py >> update_log.txt 2>&1 || exit /b 1
for %%n in (phase2_analysis phase3_portfolios) do (
  jupyter nbconvert --to notebook --execute --inplace notebooks\%%n.ipynb >> update_log.txt 2>&1 || exit /b 1
)
