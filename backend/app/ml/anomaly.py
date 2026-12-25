from typing import Any

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest

from app.config import ANOMALY_Z_THRESHOLD


def detect_anomalies(tx_df: pd.DataFrame, z_threshold: float = ANOMALY_Z_THRESHOLD) -> list[dict[str, Any]]:
    """Dual Anomaly Guard: Isolation Forest + per-category μ + 2.5σ rule.

    Evaluates debit transactions only, skipping known recurring fixed bills (like rent)
    that appear consistently across multiple months, to surface genuine one-off spikes.
    """
    if tx_df.empty:
        return []

    debits = tx_df[tx_df["tx_type"] == "debit"].copy()
    if len(debits) < 12:
        return []

    debits["tx_date"] = pd.to_datetime(debits["tx_date"])
    debits = debits.sort_values(["tx_date", "id"]).reset_index(drop=True)

    # Identify recurring fixed-amount payments (same narration pattern appearing >=3 times)
    debits["narr_key"] = debits["raw_narration"].str.upper().str.replace(r"\d+", "", regex=True).str.strip()
    narr_counts = debits.groupby("narr_key")["id"].transform("count")

    # Category-level robust stats using IQR/median & mean/std
    cat_stats = (
        debits.groupby("category")["amount"]
        .agg(["mean", "std", "median", "count"])
        .to_dict("index")
    )

    expected_vals = []
    z_scores = []
    for _, row in debits.iterrows():
        st = cat_stats.get(row["category"], {"mean": row["amount"], "std": 1.0, "median": row["amount"]})
        mu = float(st["mean"])
        sigma = float(st["std"]) if st["std"] and st["std"] > 1e-6 else max(mu * 0.25, 1.0)
        z = (float(row["amount"]) - mu) / sigma
        expected_vals.append(mu)
        z_scores.append(z)

    debits["expected_amount"] = expected_vals
    debits["z_score"] = z_scores
    debits["dow"] = debits["tx_date"].dt.dayofweek.astype(int)
    debits["log_amount"] = np.log1p(debits["amount"].clip(lower=0.0))
    debits["is_recurring"] = narr_counts >= 3

    # Isolation Forest on [log_amount, z_score, day-of-week]
    X = debits[["log_amount", "z_score", "dow"]].values
    contamination = min(0.025, max(0.008, 10.0 / len(debits)))
    iso = IsolationForest(
        n_estimators=180,
        contamination=contamination,
        random_state=42,
    )
    iso.fit(X)
    iso_pred = iso.predict(X)
    raw_df = iso.decision_function(X)
    iso_score_norm = 1.0 / (1.0 + np.exp(raw_df * 10.0))

    flagged: list[dict[str, Any]] = []
    for i, row in debits.iterrows():
        z = float(row["z_score"])
        iso_sc = float(iso_score_norm[i])
        amt = float(row["amount"])
        mu = float(row["expected_amount"])

        # Avoid flagging steady monthly rent/bills as anomalies
        if bool(row["is_recurring"]) and z < 4.5:
            continue

        hit_z = z >= z_threshold and amt >= max(2500.0, mu * 2.8)
        hit_iso = int(iso_pred[i]) == -1 and amt >= max(3500.0, mu * 3.0)

        if not (hit_z or hit_iso):
            continue

        if hit_z and hit_iso:
            reason = f"Isolation Forest ({iso_sc:.2f}) & > μ + {z_threshold}σ (z={z:.1f})"
            severity = "high"
        elif hit_z:
            reason = f"Spend spike > μ + {z_threshold}σ (z={z:.1f})"
            severity = "high" if z >= 3.8 else "medium"
        else:
            reason = f"Isolation Forest outlier score ({iso_sc:.2f})"
            severity = "medium" if iso_sc >= 0.6 else "low"

        flagged.append({
            "transaction_id": int(row["id"]),
            "tx_date": row["tx_date"].date(),
            "category": str(row["category"]),
            "amount": round(amt, 2),
            "expected_amount": round(mu, 2),
            "z_score": round(z, 2),
            "iso_score": round(iso_sc, 4),
            "trigger_reason": reason,
            "severity": severity,
        })

    return flagged
