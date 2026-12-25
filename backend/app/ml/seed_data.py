from datetime import date, timedelta
import random
from typing import Any

import numpy as np

from app.ml.features import FESTIVAL_SET

# Realistic Indian UPI/bank narrations mapped to true categories
MERCHANT_POOL: dict[str, list[tuple[str, tuple[int, int]]]] = {
    "Food & Dining": [
        ("UPI/{ref}/ZOMATO@OKAXIS/ORDER", (180, 680)),
        ("UPI/{ref}/SWIGGY@ICICI/FOOD", (160, 590)),
        ("UPI/{ref}/BLINKIT@YBL/GROCERY", (250, 1250)),
        ("UPI/{ref}/ZEPTO@OKHDFC/FRESH", (180, 780)),
        ("POS {ref} DMART SUPERMARKET", (850, 2600)),
        ("UPI/{ref}/DOMINOS@PAYTM/PIZZA", (350, 920)),
        ("UPI/{ref}/CHAI.POINT@OKSBI/TEA", (60, 220)),
        ("UPI/{ref}/STARBUCKS@OKICICI/CAFE", (290, 650)),
        ("UPI/{ref}/SAGARGAIRE@YBL/LUNCH", (140, 420)),
        ("UPI/{ref}/KIRANA.STORE@PAYTM/MILK", (90, 380)),
        ("UPI/{ref}/HALDIRAM@OKAXIS/SWEETS", (220, 740)),
    ],
    "Housing & Utilities": [
        ("NEFT/{ref}/LANDLORD RENT/HOUSE", (11500, 12500)),
        ("UPI/{ref}/MPEB.BILL@SBI/ELECTRICITY", (950, 2100)),
        ("UPI/{ref}/AIRTEL.FIBER@AIRTEL/WIFI", (699, 1179)),
        ("UPI/{ref}/INDANE.GAS@OKAXIS/LPG", (850, 1050)),
        ("UPI/{ref}/JIO.RECHARGE@JIO/POSTPAID", (399, 699)),
        ("UPI/{ref}/SOCIETY.MAINT@ICICI/MAINT", (1200, 1500)),
        ("UPI/{ref}/URBANCOMPANY@YBL/REPAIR", (399, 1200)),
    ],
    "Transport": [
        ("UPI/{ref}/UBER.INDIA@OKAXIS/RIDE", (120, 440)),
        ("UPI/{ref}/OLA.CABS@YBL/TRIP", (140, 490)),
        ("UPI/{ref}/RAPIDO@OKICICI/BIKE", (45, 160)),
        ("POS {ref} INDIANOIL PETROL PUMP", (500, 2200)),
        ("UPI/{ref}/METRO.CARD@PAYTM/RECHARGE", (200, 500)),
        ("UPI/{ref}/IRCTC@OKSBI/RAIL", (450, 1850)),
        ("UPI/{ref}/FASTAG@ICICI/TOLL", (300, 800)),
    ],
    "Shopping": [
        ("UPI/{ref}/AMAZON.PAY@APL/ORDER", (450, 3400)),
        ("UPI/{ref}/FLIPKART@OKAXIS/RETAIL", (550, 3800)),
        ("UPI/{ref}/MYNTRA@OKHDFC/APPAREL", (750, 2900)),
        ("POS {ref} ZUDIO FASHION STORE", (600, 2200)),
        ("UPI/{ref}/NYKAA@YBL/SKINCARE", (450, 1650)),
        ("UPI/{ref}/DECATHLON@OKICICI/SPORTS", (650, 2400)),
        ("UPI/{ref}/CROMA@PAYTM/GADGET", (900, 3200)),
    ],
    "Subscriptions": [
        ("ACH/NETFLIX INDIA/MONTHLY SUB", (499, 649)),
        ("UPI/{ref}/SPOTIFY@OKAXIS/PREMIUM", (119, 199)),
        ("UPI/{ref}/GOOGLE.ONE@OKSBI/CLOUD", (130, 210)),
        ("ACH/AMAZON PRIME/MEMBERSHIP", (299, 299)),
        ("UPI/{ref}/YOUTUBE.PREM@OKICICI/PLAN", (149, 189)),
        ("UPI/{ref}/OPENAI.CHATGPT@APL/PLUS", (1650, 1950)),
        ("UPI/{ref}/CULTFIT@YBL/GYM", (1200, 1600)),
    ],
    "Others": [
        ("UPI/{ref}/APOLLO.PHARM@OKAXIS/MED", (180, 950)),
        ("UPI/{ref}/BOOKMYSHOW@YBL/MOVIE", (280, 820)),
        ("UPI/{ref}/SALON.CRAFT@PAYTM/HAIR", (250, 650)),
        ("UPI/{ref}/XEROX.PRINT@OKSBI/DOCS", (40, 220)),
        ("ATM/WDL/{ref}/SELF CASH", (1000, 3000)),
        ("UPI/{ref}/LAUNDRY@OKICICI/CLEAN", (180, 480)),
        ("UPI/{ref}/DONATION@PAYTM/TRUST", (250, 750)),
    ],
}

# Ambiguous narrations that realistically yield lower NLP confidence for user confirmation demo
AMBIGUOUS_NARRATIONS = [
    ("UPI/{ref}/RAHUL982@YBL/PAYMENT", "Others", (300, 1200)),
    ("UPI/{ref}/MERCHANTQR{ref}@OKAXIS/TXN", "Food & Dining", (180, 650)),
    ("UPI/{ref}/SHRI.BALAJI@PAYTM/PAID", "Shopping", (450, 1500)),
    ("UPI/{ref}/V.K.TRADERS@OKSBI/BILL", "Housing & Utilities", (600, 1400)),
]

# Intentional realistic one-off outliers (demonstrating Isolation Forest clearly)
OUTLIER_EVENTS = [
    (-290, "POS {ref} APPLE STORE INDIA/IPHONE", "Shopping", 68990.0),
    (-210, "UPI/{ref}/INDIGO.AIR@OKHDFC/FLIGHT DEL-BLR", "Transport", 14850.0),
    (-135, "POS {ref} CROMA ELECTRONICS/MONITOR", "Shopping", 26499.0),
    (-72, "UPI/{ref}/HOSPITAL.CARE@OKICICI/CHECKUP", "Others", 11200.0),
    (-24, "UPI/{ref}/MAKEMYTRIP@YBL/GOA TRIP", "Transport", 18400.0),
    (-8, "UPI/{ref}/RELIANCE.DIGITAL@PAYTM/AUDIO", "Shopping", 16990.0),
]


def generate_demo_transactions(days: int = 365, seed: int = 42) -> list[dict[str, Any]]:
    """Generate ~12 months of realistic Indian personal UPI/bank transactions."""
    rng = random.Random(seed)
    np_rng = np.random.default_rng(seed)
    today = date.today()
    start = today - timedelta(days=days - 1)

    rows: list[dict[str, Any]] = []

    def _ref() -> str:
        return str(rng.randint(10000000, 99999999))

    for offset in range(days):
        d = start + timedelta(days=offset)
        dow = d.weekday()
        is_weekend = dow >= 5
        is_festival = any(abs((d - f).days) <= 2 for f in FESTIVAL_SET)

        # Monthly salary credit on the 1st
        if d.day == 1:
            rows.append({
                "tx_date": d,
                "raw_narration": f"NEFT/{_ref()}/SALARY CREDIT/EMPLOYER PVT LTD",
                "amount": round(65000.0 + rng.uniform(-500, 1500), 2),
                "tx_type": "credit",
                "true_category": "Others",
                "is_ambiguous": False,
            })
            # Monthly rent on the 2nd or 3rd
            rent_day = min(d + timedelta(days=rng.choice([1, 2])), today)
            rows.append({
                "tx_date": rent_day,
                "raw_narration": f"NEFT/{_ref()}/LANDLORD RENT/FLAT 302",
                "amount": 12000.0,
                "tx_type": "debit",
                "true_category": "Housing & Utilities",
                "is_ambiguous": False,
            })

        # Monthly bills on the 5th–10th
        if d.day == 6:
            rows.append({
                "tx_date": d,
                "raw_narration": f"UPI/{_ref()}/MPEB.BILL@SBI/ELECTRICITY",
                "amount": round(rng.uniform(1150, 2050), 2),
                "tx_type": "debit",
                "true_category": "Housing & Utilities",
                "is_ambiguous": False,
            })
        if d.day == 8:
            rows.append({
                "tx_date": d,
                "raw_narration": f"UPI/{_ref()}/AIRTEL.FIBER@AIRTEL/WIFI",
                "amount": 943.0,
                "tx_type": "debit",
                "true_category": "Housing & Utilities",
                "is_ambiguous": False,
            })
        if d.day == 12:
            rows.append({
                "tx_date": d,
                "raw_narration": f"ACH/NETFLIX INDIA/MONTHLY SUB",
                "amount": 649.0,
                "tx_type": "debit",
                "true_category": "Subscriptions",
                "is_ambiguous": False,
            })
        if d.day == 15:
            rows.append({
                "tx_date": d,
                "raw_narration": f"UPI/{_ref()}/SPOTIFY@OKAXIS/PREMIUM",
                "amount": 119.0,
                "tx_type": "debit",
                "true_category": "Subscriptions",
                "is_ambiguous": False,
            })
            rows.append({
                "tx_date": d,
                "raw_narration": f"UPI/{_ref()}/CULTFIT@YBL/GYM",
                "amount": 1499.0,
                "tx_type": "debit",
                "true_category": "Subscriptions",
                "is_ambiguous": False,
            })
        if d.day == 18:
            rows.append({
                "tx_date": d,
                "raw_narration": f"UPI/{_ref()}/GOOGLE.ONE@OKSBI/CLOUD",
                "amount": 130.0,
                "tx_type": "debit",
                "true_category": "Subscriptions",
                "is_ambiguous": False,
            })
        if d.day == 22:
            rows.append({
                "tx_date": d,
                "raw_narration": f"UPI/{_ref()}/INDANE.GAS@OKAXIS/LPG",
                "amount": 950.0,
                "tx_type": "debit",
                "true_category": "Housing & Utilities",
                "is_ambiguous": False,
            })

        # Food & Dining (stronger on weekends & festivals; realistic ~₹10k–13k/mo)
        n_food = int(np_rng.poisson(1.05 if is_weekend else 0.72))
        if is_festival:
            n_food += 1
        for _ in range(n_food):
            tpl, (lo, hi) = rng.choice(MERCHANT_POOL["Food & Dining"])
            mult = 0.72 * (1.2 if is_weekend else 1.0)
            if is_festival:
                mult *= 1.25
            rows.append({
                "tx_date": d,
                "raw_narration": tpl.format(ref=_ref()),
                "amount": round(max(45.0, rng.uniform(lo, hi) * mult), 2),
                "tx_type": "debit",
                "true_category": "Food & Dining",
                "is_ambiguous": False,
            })

        # Transport (~₹4k–6k/mo)
        n_trans = int(np_rng.poisson(0.55 if not is_weekend else 0.4))
        for _ in range(n_trans):
            tpl, (lo, hi) = rng.choice(MERCHANT_POOL["Transport"])
            rows.append({
                "tx_date": d,
                "raw_narration": tpl.format(ref=_ref()),
                "amount": round(rng.uniform(lo, hi) * 0.7, 2),
                "tx_type": "debit",
                "true_category": "Transport",
                "is_ambiguous": False,
            })

        # Shopping (payday + weekend + festival surge; ~₹6k–8.5k/mo)
        shop_prob = 0.14 + (0.09 if is_weekend else 0.0) + (0.12 if d.day <= 7 else 0.0) + (0.25 if is_festival else 0.0)
        if rng.random() < min(shop_prob, 0.7):
            tpl, (lo, hi) = rng.choice(MERCHANT_POOL["Shopping"])
            mult = 0.72 * (1.3 if is_festival else (1.15 if d.day <= 7 else 1.0))
            rows.append({
                "tx_date": d,
                "raw_narration": tpl.format(ref=_ref()),
                "amount": round(rng.uniform(lo, hi) * mult, 2),
                "tx_type": "debit",
                "true_category": "Shopping",
                "is_ambiguous": False,
            })

        # Others (~₹2.5k–4k/mo)
        if rng.random() < 0.22:
            tpl, (lo, hi) = rng.choice(MERCHANT_POOL["Others"])
            rows.append({
                "tx_date": d,
                "raw_narration": tpl.format(ref=_ref()),
                "amount": round(rng.uniform(lo, hi) * 0.65, 2),
                "tx_type": "debit",
                "true_category": "Others",
                "is_ambiguous": False,
            })

        # Small sprinkle of ambiguous narrations (~2% of days) so confirmation queue is populated
        if offset >= days - 60 and rng.random() < 0.14:
            tpl, cat, (lo, hi) = rng.choice(AMBIGUOUS_NARRATIONS)
            rows.append({
                "tx_date": d,
                "raw_narration": tpl.format(ref=_ref()),
                "amount": round(rng.uniform(lo, hi), 2),
                "tx_type": "debit",
                "true_category": cat,
                "is_ambiguous": True,
            })

    # Inject clear one-off outliers
    for delta, tpl, cat, amt in OUTLIER_EVENTS:
        d = today + timedelta(days=delta)
        if d >= start:
            rows.append({
                "tx_date": d,
                "raw_narration": tpl.format(ref=_ref()),
                "amount": amt,
                "tx_type": "debit",
                "true_category": cat,
                "is_ambiguous": False,
            })

    rows.sort(key=lambda r: r["tx_date"])
    return rows
