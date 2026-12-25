import io
from datetime import date, datetime
from typing import Optional

import pandas as pd
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session

from app.config import CATEGORIES, CONFIDENCE_THRESHOLD
from app.database import get_db
from app.ml.categorizer import get_user_categorizer
from app.models import Transaction, UploadBatch, User
from app.schemas import UploadBatchOut, UploadPreviewRow, UploadResultResponse
from app.security import get_current_user
from app.services.pipeline import retrain_and_forecast

router = APIRouter(prefix="/api/upload", tags=["Upload & Ingestion"])


def _pick_column(columns: list[str], candidates: list[str]) -> Optional[str]:
    lower_map = {c.strip().lower(): c for c in columns}
    for cand in candidates:
        if cand in lower_map:
            return lower_map[cand]
    for col in columns:
        cl = col.strip().lower()
        for cand in candidates:
            if cand in cl:
                return col
    return None


def _parse_amount(val) -> Optional[float]:
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return None
    s = str(val).strip().replace(",", "").replace("₹", "").replace("INR", "").replace("Rs.", "").strip()
    if not s or s.lower() in ("nan", "none", "-", "--"):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _parse_date(val) -> Optional[date]:
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return None
    try:
        dt = pd.to_datetime(str(val).strip(), dayfirst=True, errors="coerce")
        if pd.isna(dt):
            return None
        return dt.date()
    except Exception:
        return None


@router.post("", response_model=UploadResultResponse)
async def upload_csv(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a valid .csv bank or UPI statement.")

    raw_bytes = await file.read()
    if len(raw_bytes) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File size exceeds 10 MB limit.")

    try:
        df = pd.read_csv(io.BytesIO(raw_bytes))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Unable to parse CSV file: {exc}")

    if df.empty:
        raise HTTPException(status_code=400, detail="The uploaded CSV file is empty.")

    cols = list(df.columns)
    date_col = _pick_column(cols, ["date", "tx_date", "transaction date", "txn date", "value date"])
    narr_col = _pick_column(cols, ["narration", "raw_narration", "description", "particulars", "remarks", "merchant", "details"])
    debit_col = _pick_column(cols, ["debit", "withdrawal", "dr", "expense", "debit amount"])
    credit_col = _pick_column(cols, ["credit", "deposit", "cr", "income", "credit amount"])
    amt_col = _pick_column(cols, ["amount", "txn amount", "value"])
    type_col = _pick_column(cols, ["type", "tx_type", "dr/cr", "transaction type"])
    cat_col = _pick_column(cols, ["category", "tag"])

    if not date_col or not narr_col:
        raise HTTPException(
            status_code=400,
            detail="CSV must contain at least Date and Narration/Description columns.",
        )
    if not amt_col and not debit_col and not credit_col:
        raise HTTPException(
            status_code=400,
            detail="CSV must contain Amount, or Debit/Credit columns.",
        )

    parsed_rows = []
    skipped = 0
    for _, row in df.iterrows():
        tx_d = _parse_date(row[date_col])
        narr = str(row[narr_col]).strip() if pd.notna(row[narr_col]) else ""
        if not tx_d or not narr:
            skipped += 1
            continue

        tx_type = "debit"
        amount = None

        if debit_col or credit_col:
            dr_val = _parse_amount(row[debit_col]) if debit_col else None
            cr_val = _parse_amount(row[credit_col]) if credit_col else None
            if dr_val and dr_val > 0:
                amount = dr_val
                tx_type = "debit"
            elif cr_val and cr_val > 0:
                amount = cr_val
                tx_type = "credit"
        if amount is None and amt_col:
            raw_amt = _parse_amount(row[amt_col])
            if raw_amt is not None and raw_amt != 0:
                if raw_amt < 0:
                    amount = abs(raw_amt)
                    tx_type = "debit"
                else:
                    amount = raw_amt
                    if type_col and pd.notna(row[type_col]):
                        t_str = str(row[type_col]).strip().lower()
                        tx_type = "credit" if t_str in ("credit", "cr", "income", "deposit") else "debit"

        if amount is None or amount <= 0:
            skipped += 1
            continue

        explicit_cat = None
        if cat_col and pd.notna(row[cat_col]):
            c_val = str(row[cat_col]).strip()
            if c_val in CATEGORIES:
                explicit_cat = c_val

        parsed_rows.append((tx_d, narr, round(float(amount), 2), tx_type, explicit_cat))

    if not parsed_rows:
        raise HTTPException(status_code=400, detail="No valid transactions found in CSV.")

    categorizer = get_user_categorizer(current_user.id)
    predictions = categorizer.predict_batch([p[1] for p in parsed_rows])

    batch = UploadBatch(
        user_id=current_user.id,
        filename=file.filename,
        rows_total=len(df),
        rows_inserted=0,
        rows_skipped=skipped,
    )
    db.add(batch)
    db.commit()
    db.refresh(batch)

    tx_objs = []
    low_conf_count = 0
    for (tx_d, narr, amt, tx_type, explicit_cat), (pred_cat, conf, cleaned) in zip(parsed_rows, predictions):
        if tx_type == "credit":
            category = "Income"
            needs_conf = False
            final_conf = 1.0
            user_conf = True
        elif explicit_cat:
            category = explicit_cat
            needs_conf = False
            final_conf = 1.0
            user_conf = True
        else:
            category = pred_cat
            final_conf = conf
            needs_conf = conf < CONFIDENCE_THRESHOLD
            user_conf = False
            if needs_conf:
                low_conf_count += 1

        tx_objs.append(Transaction(
            user_id=current_user.id,
            upload_batch_id=batch.id,
            tx_date=tx_d,
            raw_narration=narr,
            cleaned_narration=cleaned,
            amount=amt,
            tx_type=tx_type,
            category=category,
            predicted_category="Income" if tx_type == "credit" else pred_cat,
            confidence=final_conf,
            needs_confirmation=needs_conf,
            user_confirmed=user_conf,
        ))

    db.add_all(tx_objs)
    db.commit()

    # Refresh anomalies & forecasts after bulk ingestion
    ml_res = retrain_and_forecast(db, current_user.id, retrain_nlp=False)

    # Query newly inserted rows to include anomaly flags in preview
    inserted = (
        db.query(Transaction)
        .filter(Transaction.upload_batch_id == batch.id)
        .order_by(Transaction.tx_date.desc())
        .all()
    )
    batch_anomalies = sum(1 for t in inserted if t.is_anomaly)

    batch.rows_inserted = len(tx_objs)
    batch.low_confidence_count = low_conf_count
    batch.anomalies_detected = batch_anomalies
    db.commit()

    preview = [
        UploadPreviewRow(
            tx_date=t.tx_date.isoformat(),
            raw_narration=t.raw_narration,
            cleaned_narration=t.cleaned_narration,
            amount=t.amount,
            tx_type=t.tx_type,
            category=t.category,
            confidence=t.confidence,
            needs_confirmation=t.needs_confirmation,
            is_anomaly=t.is_anomaly,
        )
        for t in inserted[:15]
    ]

    return UploadResultResponse(
        batch_id=batch.id,
        filename=batch.filename,
        rows_total=batch.rows_total,
        rows_inserted=batch.rows_inserted,
        rows_skipped=batch.rows_skipped,
        low_confidence_count=low_conf_count,
        anomalies_detected=batch_anomalies,
        preview=preview,
    )


@router.get("/batches", response_model=list[UploadBatchOut])
def list_batches(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = (
        db.query(UploadBatch)
        .filter(UploadBatch.user_id == current_user.id)
        .order_by(UploadBatch.created_at.desc())
        .limit(20)
        .all()
    )
    return [UploadBatchOut.model_validate(r) for r in rows]


@router.get("/sample-csv", response_class=PlainTextResponse)
def download_sample_csv():
    today = date.today().isoformat()
    sample = "\n".join([
        "Date,Narration,Debit,Credit",
        f"{today},UPI/91827364/ZOMATO@OKAXIS/ORDER-441,425.00,",
        f"{today},UPI/88271625/BLINKIT@YBL/GROCERIES,980.00,",
        f"{today},UPI/77162534/UBER.INDIA@OKAXIS/RIDE,215.00,",
        f"{today},ACH/NETFLIX INDIA/MONTHLY SUB,649.00,",
        f"{today},UPI/55443322/RAHUL982@YBL/MISC,750.00,",
        f"{today},POS 44129988 APPLE STORE/ACCESSORY,18900.00,",
        f"{today},NEFT/10293847/FREELANCE PAYOUT,,12500.00",
    ])
    return PlainTextResponse(
        content=sample,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=sample_upi_statement.csv"},
    )
