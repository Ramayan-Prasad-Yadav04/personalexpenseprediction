from datetime import date, timedelta
from typing import Any

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from xgboost import XGBRegressor

from app.config import CATEGORIES
from app.ml.anomaly import detect_anomalies
from app.ml.features import FEATURE_COLUMNS, add_calendar_features, build_daily_category_frame


def _safe_mape(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    mask = np.abs(y_true) > 500.0
    if not np.any(mask):
        return 0.0
    return float(np.mean(np.abs((y_true[mask] - y_pred[mask]) / y_true[mask])) * 100.0)


def _compute_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    y_pred = np.maximum(0.0, y_pred)
    mae = float(mean_absolute_error(y_true, y_pred))
    rmse = float(np.sqrt(mean_squared_error(y_true, y_pred)))
    mape = _safe_mape(y_true, y_pred)
    r2 = float(r2_score(y_true, y_pred)) if len(y_true) >= 2 and np.std(y_true) > 1e-6 else 0.0
    return {
        "mae": round(mae, 2),
        "rmse": round(rmse, 2),
        "mape": round(min(mape, 99.9), 2),
        "r2_score": round(max(min(r2, 1.0), -1.0), 4),
    }


def _filter_baseline_debits(tx_df: pd.DataFrame) -> pd.DataFrame:
    """Separate Isolation Forest one-off outliers so baseline spend forecasts stay undistorted."""
    outliers = {a["transaction_id"] for a in detect_anomalies(tx_df)}
    if not outliers:
        return tx_df.copy()
    return tx_df[~tx_df["id"].isin(outliers)].copy()


def _evaluate_benchmarks(clean_df: pd.DataFrame) -> list[dict[str, Any]]:
    """Evaluate all 4 models fairly on the EXACT same chronological 80/20 test split.

    Predictions are made per-category at daily resolution (capturing day-of-week,
    day-of-month rent/bills, payday, festival & rolling lag signals), then summed
    into 14-day category buckets and scaled to monthly-equivalent ₹ spend.
    """
    debits = clean_df[clean_df["tx_type"] == "debit"].copy()
    if debits.empty:
        return []

    start_d = pd.to_datetime(clean_df["tx_date"]).min().date()
    end_d = pd.to_datetime(clean_df["tx_date"]).max().date()
    total_days = (end_d - start_d).days + 1
    if total_days < 45:
        return []

    frames = []
    for cat in CATEGORIES:
        f = build_daily_category_frame(clean_df, cat, start_d, end_d)
        f["cat_id"] = CATEGORIES.index(cat)
        frames.append(f)

    unique_dates = sorted(frames[0]["tx_date"].unique())
    split_idx = int(len(unique_dates) * 0.8)
    split_date = unique_dates[split_idx]

    model_names = [
        "Moving Average (30-Day Baseline)",
        "Linear Regression",
        "Random Forest Regressor",
        "XGBoost Regressor (Proposed)",
    ]

    actual_all: list[float] = []
    preds_all: dict[str, list[float]] = {m: [] for m in model_names}
    total_test_rows = 0

    for f in frames:
        train_df = f[f["tx_date"] < split_date]
        test_df = f[f["tx_date"] >= split_date]
        if len(train_df) < 30 or len(test_df) < 10:
            continue

        total_test_rows += len(test_df)
        X_train = train_df[FEATURE_COLUMNS].values
        y_train = train_df["amount"].values
        X_test = test_df[FEATURE_COLUMNS].values

        # Group daily test points into 14-day buckets scaled to 30 days for monthly-scale ₹ error
        bucket = ((pd.to_datetime(test_df["tx_date"]) - pd.to_datetime(split_date)).dt.days // 14).values
        unique_b = sorted(np.unique(bucket))
        scale = 30.0 / 14.0

        y_test = test_df["amount"].values
        # Only keep full/meaningful buckets (>= 7 days)
        valid_buckets = [b for b in unique_b if np.sum(bucket == b) >= 7]
        for b in valid_buckets:
            mask = bucket == b
            days_in_b = float(np.sum(mask))
            actual_all.append(float(np.sum(y_test[mask]) * (30.0 / days_in_b)))

        estimators = {
            "Moving Average (30-Day Baseline)": None,
            "Linear Regression": Ridge(alpha=25.0),
            "Random Forest Regressor": RandomForestRegressor(
                n_estimators=100, max_depth=6, min_samples_leaf=3, random_state=42, n_jobs=-1
            ),
            "XGBoost Regressor (Proposed)": XGBRegressor(
                n_estimators=140,
                max_depth=3,
                learning_rate=0.05,
                min_child_weight=3,
                subsample=0.85,
                colsample_bytree=0.85,
                reg_lambda=5.0,
                random_state=42,
                verbosity=0,
            ),
        }

        for name, est in estimators.items():
            if est is None:
                p = test_df["roll_mean_30"].values
            else:
                est.fit(X_train, y_train)
                p = np.maximum(0.0, est.predict(X_test))

            for b in valid_buckets:
                mask = bucket == b
                days_in_b = float(np.sum(mask))
                preds_all[name].append(float(np.sum(p[mask]) * (30.0 / days_in_b)))

    if len(actual_all) < 6:
        return []

    y_true_arr = np.array(actual_all)
    results = []
    for name in model_names:
        m = _compute_metrics(y_true_arr, np.array(preds_all[name]))
        results.append({
            "model_name": name,
            "mae": m["mae"],
            "rmse": m["rmse"],
            "mape": m["mape"],
            "r2_score": m["r2_score"],
            "sample_count": total_test_rows,
            "is_active": "XGBoost" in name,
        })
    return results


def generate_forecasts_and_metrics(
    tx_df: pd.DataFrame,
    horizons: tuple[int, ...] = (7, 14, 30),
    include_benchmarks: bool = True,
) -> dict[str, Any]:
    """Train category-wise XGBoost forecasters and generate multi-horizon projections."""
    if tx_df.empty:
        return {
            "history_days": 0,
            "cold_start_warning": True,
            "forecasts": {h: [] for h in horizons},
            "daily_series": [],
            "benchmarks": [],
        }

    # Separate Isolation Forest one-off outliers so baseline forecasts stay clean
    clean_df = _filter_baseline_debits(tx_df)

    dates = pd.to_datetime(clean_df["tx_date"])
    start_d = dates.min().date()
    end_d = max(dates.max().date(), date.today())
    history_days = (dates.max().date() - start_d).days + 1
    cold_start = history_days < 45

    benchmarks = _evaluate_benchmarks(clean_df) if include_benchmarks else []

    max_h = max(horizons)
    future_dates = [end_d + timedelta(days=i) for i in range(1, max_h + 1)]
    future_cal = add_calendar_features(pd.DataFrame({"tx_date": future_dates}), "tx_date")

    cat_daily_preds: dict[str, list[float]] = {}
    cat_baselines: dict[str, float] = {}
    cat_stds: dict[str, float] = {}
    cat_model_used: dict[str, str] = {}

    for cat in CATEGORIES:
        hist = build_daily_category_frame(clean_df, cat, start_d, end_d)
        recent_30 = hist["amount"].tail(30).values
        baseline_daily = float(np.mean(recent_30)) if len(recent_30) else 0.0
        std_daily = float(np.std(recent_30)) if len(recent_30) > 1 else baseline_daily * 0.2
        cat_baselines[cat] = baseline_daily
        cat_stds[cat] = std_daily

        if len(hist) >= 40 and np.sum(hist["amount"].values > 0) >= 6:
            model = XGBRegressor(
                n_estimators=140,
                max_depth=3,
                learning_rate=0.05,
                min_child_weight=3,
                subsample=0.85,
                colsample_bytree=0.85,
                reg_lambda=5.0,
                random_state=42,
                verbosity=0,
            )
            X_hist = hist[FEATURE_COLUMNS].values
            y_hist = hist["amount"].values
            model.fit(X_hist, y_hist)
            cat_model_used[cat] = "XGBoost"

            rolling_buf = list(hist["amount"].values[-35:])
            preds = []
            for i in range(max_h):
                row = future_cal.iloc[i]
                lag_1 = rolling_buf[-1]
                lag_7 = rolling_buf[-7] if len(rolling_buf) >= 7 else lag_1
                rm7 = float(np.mean(rolling_buf[-7:]))
                rm30 = float(np.mean(rolling_buf[-30:]))
                rs30 = float(np.std(rolling_buf[-30:]))
                x_vec = np.array([[
                    row["dow"], row["dom"], row["is_weekend"], row["d_pay"],
                    row["is_payday_window"], row["is_month_end"], row["month"],
                    row["is_festival"], row["dow_sin"], row["dow_cos"],
                    lag_1, lag_7, rm7, rm30, rs30,
                ]])
                p = float(max(0.0, model.predict(x_vec)[0]))
                if cold_start:
                    p = 0.5 * p + 0.5 * baseline_daily
                preds.append(p)
                rolling_buf.append(p)
            cat_daily_preds[cat] = preds
        else:
            cat_model_used[cat] = "30-Day Moving Avg"
            cat_daily_preds[cat] = [baseline_daily] * max_h

    forecasts: dict[int, list[dict[str, Any]]] = {}
    for h in horizons:
        items = []
        for cat in CATEGORIES:
            arr = cat_daily_preds[cat][:h]
            pred_sum = float(np.sum(arr))
            base_sum = cat_baselines[cat] * h
            spread = min(pred_sum * 0.35, max(pred_sum * 0.08, cat_stds[cat] * np.sqrt(h) * 0.7))
            items.append({
                "category": cat,
                "predicted_spend": round(pred_sum, 2),
                "baseline_spend": round(base_sum, 2),
                "lower_bound": round(max(0.0, pred_sum - spread), 2),
                "upper_bound": round(pred_sum + spread, 2),
                "model_used": cat_model_used[cat],
            })
        forecasts[h] = items

    daily_series = []
    for i in range(min(30, max_h)):
        total_p = sum(cat_daily_preds[c][i] for c in CATEGORIES)
        total_std = float(np.sqrt(sum((cat_stds[c] * 0.35) ** 2 for c in CATEGORIES)))
        daily_series.append({
            "date": future_dates[i].isoformat(),
            "predicted": round(total_p, 2),
            "lower": round(max(0.0, total_p - total_std), 2),
            "upper": round(total_p + total_std, 2),
        })

    return {
        "history_days": int(history_days),
        "cold_start_warning": cold_start,
        "forecasts": forecasts,
        "daily_series": daily_series,
        "benchmarks": benchmarks,
    }
