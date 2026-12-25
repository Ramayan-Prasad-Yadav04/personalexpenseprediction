from datetime import date
import numpy as np
import pandas as pd

# Fixed & approximate major Indian festival/holiday dates (2024–2027)
FESTIVAL_DATES = {
    # New Year & Sankranti / Republic Day
    "2024-01-01", "2024-01-15", "2024-01-26", "2024-03-25", "2024-04-11",
    "2024-08-15", "2024-08-19", "2024-09-07", "2024-10-12", "2024-10-31",
    "2024-11-01", "2024-12-25",
    "2025-01-01", "2025-01-14", "2025-01-26", "2025-03-14", "2025-03-31",
    "2025-08-09", "2025-08-15", "2025-08-27", "2025-10-02", "2025-10-20",
    "2025-10-21", "2025-12-25",
    "2026-01-01", "2026-01-14", "2026-01-26", "2026-03-04", "2026-03-21",
    "2026-08-15", "2026-08-28", "2026-09-14", "2026-10-02", "2026-10-20",
    "2026-11-08", "2026-11-09", "2026-12-25",
    "2027-01-01", "2027-01-14", "2027-01-26", "2027-03-22", "2027-08-15",
    "2027-10-10", "2027-10-29", "2027-12-25",
}
FESTIVAL_SET = {date.fromisoformat(d) for d in FESTIVAL_DATES}


def add_calendar_features(df: pd.DataFrame, date_col: str = "tx_date") -> pd.DataFrame:
    """Attach behavioral calendar features used across forecasting & anomaly engines."""
    out = df.copy()
    dt = pd.to_datetime(out[date_col])
    out["dow"] = dt.dt.dayofweek.astype(int)  # 0=Mon..6=Sun
    out["dom"] = dt.dt.day.astype(int)        # 1..31 for recurring bills & rent
    out["is_weekend"] = (out["dow"] >= 5).astype(int)
    day_of_month = dt.dt.day
    days_in_month = dt.dt.days_in_month
    # Payday proximity: days away from 1st of month (salary cycle)
    out["d_pay"] = np.minimum(day_of_month - 1, days_in_month - day_of_month + 1).astype(int)
    out["is_payday_window"] = ((day_of_month <= 5) | (day_of_month >= days_in_month - 1)).astype(int)
    out["is_month_end"] = (day_of_month >= days_in_month - 3).astype(int)
    out["month"] = dt.dt.month.astype(int)
    # Festival window: exact festival day or within 2 days prior (shopping/travel spikes)
    out["is_festival"] = [
        int(any(abs((d.date() - f).days) <= 2 for f in FESTIVAL_SET))
        for d in dt
    ]
    # Cyclical encodings for smooth seasonal splits
    out["dow_sin"] = np.sin(2 * np.pi * out["dow"] / 7.0)
    out["dow_cos"] = np.cos(2 * np.pi * out["dow"] / 7.0)
    return out


FEATURE_COLUMNS = [
    "dow",
    "dom",
    "is_weekend",
    "d_pay",
    "is_payday_window",
    "is_month_end",
    "month",
    "is_festival",
    "dow_sin",
    "dow_cos",
    "lag_1",
    "lag_7",
    "roll_mean_7",
    "roll_mean_30",
    "roll_std_30",
]


def build_daily_category_frame(
    tx_df: pd.DataFrame,
    category: str,
    start_date: date | None = None,
    end_date: date | None = None,
) -> pd.DataFrame:
    """Create a dense daily spend frame for one category with leak-free rolling lags."""
    if tx_df.empty:
        return pd.DataFrame()

    debits = tx_df[(tx_df["tx_type"] == "debit") & (tx_df["category"] == category)].copy()
    all_dates = pd.to_datetime(tx_df["tx_date"])
    s_date = pd.Timestamp(start_date) if start_date else all_dates.min()
    e_date = pd.Timestamp(end_date) if end_date else all_dates.max()
    idx = pd.date_range(start=s_date, end=e_date, freq="D")

    if not debits.empty:
        debits["tx_date"] = pd.to_datetime(debits["tx_date"])
        daily = debits.groupby("tx_date")["amount"].sum().reindex(idx, fill_value=0.0)
    else:
        daily = pd.Series(0.0, index=idx)

    frame = pd.DataFrame({"tx_date": idx, "amount": daily.values.astype(float)})
    frame = add_calendar_features(frame, "tx_date")

    # Strictly shifted lags to prevent target leakage
    shifted = frame["amount"].shift(1)
    frame["lag_1"] = shifted.fillna(0.0)
    frame["lag_7"] = frame["amount"].shift(7).fillna(shifted.rolling(7, min_periods=1).mean()).fillna(0.0)
    frame["roll_mean_7"] = shifted.rolling(7, min_periods=1).mean().fillna(0.0)
    frame["roll_mean_30"] = shifted.rolling(30, min_periods=1).mean().fillna(0.0)
    frame["roll_std_30"] = shifted.rolling(30, min_periods=2).std(ddof=0).fillna(0.0)
    return frame
