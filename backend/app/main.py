from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.config import CORS_ORIGINS, CORS_ORIGIN_REGEX, DEMO_EMAIL, DEMO_PASSWORD
from app.database import SessionLocal, init_db
from app.routers import anomalies, auth, budgets, dashboard, forecast, transactions, upload
from app.services.pipeline import seed_demo_user_if_missing


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    db = SessionLocal()
    try:
        seed_demo_user_if_missing(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="Personal Expense Prediction API",
    description="NLP auto-categorization, XGBoost forecasting, and Isolation Forest anomaly detection.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_origin_regex=CORS_ORIGIN_REGEX or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(dashboard.router)
app.include_router(transactions.router)
app.include_router(upload.router)
app.include_router(forecast.router)
app.include_router(anomalies.router)
app.include_router(budgets.router)


@app.get("/api/health", tags=["Health"])
def health_check():
    db = SessionLocal()
    try:
        db.execute(text("SELECT 1"))
        db_status = "healthy"
    except Exception as exc:
        db_status = f"error: {exc}"
    finally:
        db.close()
    return {
        "status": "ok" if db_status == "healthy" else "degraded",
        "database": db_status,
        "demo_account": DEMO_EMAIL,
    }
