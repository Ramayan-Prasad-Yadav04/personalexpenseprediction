# Artha — Personal Expense Prediction

Full-stack web application implementing the **Personal Expense Prediction** ML pipeline:
- **Backend:** FastAPI, Pydantic, SQLAlchemy, PyJWT, Uvicorn
- **Database:** SQLite with `WAL` journal mode, foreign keys, indexes & `busy_timeout` (PostgreSQL-ready via `DATABASE_URL`)
- **ML Pipeline:**
  - **Regex Narration Cleaner:** Strips UPI reference IDs, VPA handles (`@okicici`, `@ybl`), and stopwords
  - **NLP Auto-Categorizer:** Char + word n-gram TF-IDF + calibrated Logistic Regression across 6 categories (`Food & Dining`, `Housing & Utilities`, `Transport`, `Shopping`, `Subscriptions`, `Others`) with `< 65%` low-confidence confirmation queue
  - **Behavioral Feature Engineering:** Day-of-week, weekend flag, payday proximity (`d_pay`), month-end, festival window, and leak-free 7d/30d rolling lags
  - **Forecasting & Benchmarks:** Category-wise XGBoost Regressors evaluated fairly against 30-Day Moving Average, Linear Regression (Ridge), and Random Forest on a chronological 80/20 split
  - **Dual Anomaly Guard:** Isolation Forest + `μ + 2.5σ` spike detection
- **Frontend:** React 18, TypeScript, Tailwind CSS, Recharts, Lucide Icons
  - Warm Ivory (`#F7F3EE`), Deep Charcoal (`#1A1A1A`), Terracotta Orange (`#D46743`), Soft Apricot (`#E89B5B`)

## Quick Start

Run both servers together from PowerShell:
```powershell
.\start.ps1
```

Or run them separately:
```powershell
# Backend
cd backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# Frontend (new terminal)
cd frontend
npm install
npm run dev
```

- **Web App:** http://localhost:5173
- **API Docs (Swagger):** http://127.0.0.1:8000/docs
- **Demo Account:** `demo@expenseai.in` / `demo1234` (auto-seeded with 12 months of realistic UPI logs & trained models on first startup)
- **Sample CSV:** `sample_data/sample_upi_statement.csv`

## Switching to PostgreSQL

Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL`:
```env
DATABASE_URL=postgresql+psycopg://user:password@localhost:5432/personal_expense
```
