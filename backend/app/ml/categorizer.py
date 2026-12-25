import inspect
from pathlib import Path
from typing import Optional

import joblib
import numpy as np
from sklearn.calibration import CalibratedClassifierCV
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import f1_score, precision_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import FeatureUnion


def _make_logistic_regression() -> LogisticRegression:
    params = inspect.signature(LogisticRegression.__init__).parameters
    if "alpha" in params:
        return LogisticRegression(max_iter=1000, alpha=1.0 / 3.0)
    return LogisticRegression(max_iter=1000, C=3.0)

from app.config import CATEGORIES, MODELS_DIR
from app.ml.cleaner import clean_narration

# Bootstrap merchant corpus across all 6 standard categories so cold-start
# narration auto-tagging works immediately even before a user uploads 100s of rows.
BOOTSTRAP_SAMPLES: list[tuple[str, str]] = [
    # Food & Dining
    ("zomato online food order", "Food & Dining"),
    ("swiggy instamart dining", "Food & Dining"),
    ("dominos pizza bhopal", "Food & Dining"),
    ("starbucks coffee cafe", "Food & Dining"),
    ("mcdonalds burger restaurant", "Food & Dining"),
    ("kfc chicken meal", "Food & Dining"),
    ("blinkit grocery vegetables", "Food & Dining"),
    ("zepto fresh milk bread", "Food & Dining"),
    ("bigbasket grocery store", "Food & Dining"),
    ("dmart supermarket grocery", "Food & Dining"),
    ("reliance smart bazaar", "Food & Dining"),
    ("chai point tea snacks", "Food & Dining"),
    ("sagar gaire fast food", "Food & Dining"),
    ("haldiram sweets restaurant", "Food & Dining"),
    ("barbeque nation dinner", "Food & Dining"),
    ("bakery cafe pastries", "Food & Dining"),
    ("bikanervala lunch thali", "Food & Dining"),
    ("local kirana store milk", "Food & Dining"),
    ("burger king fries", "Food & Dining"),
    ("subway sandwich meal", "Food & Dining"),
    ("pizza hut delivery", "Food & Dining"),
    ("juice corner breakfast", "Food & Dining"),
    ("canteen lunch mess", "Food & Dining"),
    ("eatsure ovenstory biryani", "Food & Dining"),
    ("behrouz biryani dinner", "Food & Dining"),
    ("third wave coffee", "Food & Dining"),

    # Housing & Utilities
    ("monthly flat rent landlord", "Housing & Utilities"),
    ("house rent pg hostel", "Housing & Utilities"),
    ("mpeb electricity bill power", "Housing & Utilities"),
    ("bescom tata power electricity", "Housing & Utilities"),
    ("airtel broadband fiber wifi", "Housing & Utilities"),
    ("jiofiber internet bill", "Housing & Utilities"),
    ("act fibernet broadband", "Housing & Utilities"),
    ("indane gas cylinder lpg", "Housing & Utilities"),
    ("hp gas booking refill", "Housing & Utilities"),
    ("bharat gas utility", "Housing & Utilities"),
    ("water bill municipal corp", "Housing & Utilities"),
    ("society maintenance charge", "Housing & Utilities"),
    ("urban company home cleaning", "Housing & Utilities"),
    ("plumber electrician repair", "Housing & Utilities"),
    ("rentomojo furniture rental", "Housing & Utilities"),
    ("jio postpaid mobile recharge", "Housing & Utilities"),
    ("airtel prepaid recharge", "Housing & Utilities"),
    ("vi vodafone mobile bill", "Housing & Utilities"),
    ("nobroker rent deposit", "Housing & Utilities"),
    ("cred rent payment", "Housing & Utilities"),

    # Transport
    ("uber auto cab ride", "Transport"),
    ("ola cabs trip booking", "Transport"),
    ("rapido bike taxi ride", "Transport"),
    ("indianoil petrol pump fuel", "Transport"),
    ("hpcl diesel petrol station", "Transport"),
    ("bharat petroleum fuel", "Transport"),
    ("shell petrol station", "Transport"),
    ("irctc train ticket booking", "Transport"),
    ("metro rail card recharge", "Transport"),
    ("redbus interstate bus", "Transport"),
    ("indigo airlines flight ticket", "Transport"),
    ("air india express flight", "Transport"),
    ("makemytrip flight cab", "Transport"),
    ("fastag toll plaza recharge", "Transport"),
    ("parking fee airport mall", "Transport"),
    ("namma yatri auto", "Transport"),
    ("blusmart ev cab", "Transport"),
    ("bike service oil change", "Transport"),
    ("car wash detailing", "Transport"),
    ("auto rickshaw commute", "Transport"),

    # Shopping
    ("amazon shopping marketplace", "Shopping"),
    ("flipkart retail electronics", "Shopping"),
    ("myntra fashion apparel", "Shopping"),
    ("ajio clothing shoes", "Shopping"),
    ("meesho online order", "Shopping"),
    ("zudio fashion store", "Shopping"),
    ("westside garments", "Shopping"),
    ("h&m zara clothing", "Shopping"),
    ("decathlon sports gear", "Shopping"),
    ("croma electronics gadget", "Shopping"),
    ("reliance digital laptop", "Shopping"),
    ("apple store accessories", "Shopping"),
    ("nykaa cosmetics skincare", "Shopping"),
    ("lenskart eyewear glasses", "Shopping"),
    ("ikea home decor", "Shopping"),
    ("pepperfry furniture", "Shopping"),
    ("nike adidas sneakers", "Shopping"),
    ("tata cliq online store", "Shopping"),
    ("bookmyshow mall shopping", "Shopping"),
    ("stationery books notebook", "Shopping"),

    # Subscriptions
    ("netflix monthly subscription", "Subscriptions"),
    ("spotify premium music", "Subscriptions"),
    ("amazon prime membership", "Subscriptions"),
    ("youtube premium family", "Subscriptions"),
    ("disney hotstar annual", "Subscriptions"),
    ("sonyliv ott plan", "Subscriptions"),
    ("apple icloud storage", "Subscriptions"),
    ("google one cloud storage", "Subscriptions"),
    ("chatgpt openai plus", "Subscriptions"),
    ("github copilot pro", "Subscriptions"),
    ("notion adobe creative cloud", "Subscriptions"),
    ("linkedin premium career", "Subscriptions"),
    ("cultfit gym membership", "Subscriptions"),
    ("audibles kindle unlimited", "Subscriptions"),
    ("swiggy one membership", "Subscriptions"),
    ("zomato gold renewal", "Subscriptions"),
    ("medium substack newsletter", "Subscriptions"),
    ("times prime subscription", "Subscriptions"),
    ("coursera udemy course sub", "Subscriptions"),

    # Others
    ("apollo pharmacy medicine", "Others"),
    ("1mg health checkup lab", "Others"),
    ("hospital clinic doctor fee", "Others"),
    ("atm cash withdrawal", "Others"),
    ("friend personal transfer", "Others"),
    ("gift envelope donation", "Others"),
    ("salon haircut grooming", "Others"),
    ("laundry dry cleaning", "Others"),
    ("courier speed post parcel", "Others"),
    ("college exam tuition fee", "Others"),
    ("bookmyshow movie cinema", "Others"),
    ("pvr inox theatre tickets", "Others"),
    ("temple charity donation", "Others"),
    ("lic insurance premium", "Others"),
    ("bank service charge sms", "Others"),
    ("misc sundry payment", "Others"),
    ("petrol misc petty cash", "Others"),
    ("xerox print photocopy", "Others"),
]


class ExpenseCategorizer:
    """Char + word n-gram TF-IDF with calibrated Logistic Regression."""

    def __init__(self, model_path: Optional[Path] = None):
        self.model_path = model_path or (MODELS_DIR / "nlp_categorizer.joblib")
        self.vectorizer: Optional[FeatureUnion] = None
        self.classifier: Optional[CalibratedClassifierCV] = None
        self.classes_: list[str] = list(CATEGORIES)
        self.last_metrics: dict = {"macro_f1": 0.0, "precision": 0.0, "sample_count": 0}
        self._load_or_bootstrap()

    def _build_vectorizer(self) -> FeatureUnion:
        return FeatureUnion([
            ("word", TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, min_df=1)),
            ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True, min_df=1)),
        ])

    def _load_or_bootstrap(self) -> None:
        if self.model_path.exists():
            try:
                bundle = joblib.load(self.model_path)
                self.vectorizer = bundle["vectorizer"]
                self.classifier = bundle["classifier"]
                self.classes_ = list(bundle["classes"])
                self.last_metrics = bundle.get("metrics", self.last_metrics)
                return
            except Exception:
                pass
        texts = [t for t, _ in BOOTSTRAP_SAMPLES]
        labels = [y for _, y in BOOTSTRAP_SAMPLES]
        self.fit(texts, labels, persist=True)

    def fit(self, raw_texts: list[str], labels: list[str], persist: bool = True) -> dict:
        # Combine user-confirmed texts with bootstrap anchors for strong generalization
        cleaned_user = [clean_narration(t) for t in raw_texts]
        all_texts = [clean_narration(t) for t, _ in BOOTSTRAP_SAMPLES] + cleaned_user
        all_labels = [y for _, y in BOOTSTRAP_SAMPLES] + list(labels)

        # Ensure only valid categories
        valid_pairs = [(t, y) for t, y in zip(all_texts, all_labels) if y in CATEGORIES]
        texts = [p[0] for p in valid_pairs]
        ys = [p[1] for p in valid_pairs]

        # Honest evaluation on held-out split
        x_tr, x_te, y_tr, y_te = train_test_split(
            texts, ys, test_size=0.2, random_state=42, stratify=ys
        )
        eval_vec = self._build_vectorizer()
        X_tr = eval_vec.fit_transform(x_tr)
        X_te = eval_vec.transform(x_te)

        base_eval = _make_logistic_regression()
        eval_clf = CalibratedClassifierCV(base_eval, cv=3, method="sigmoid")
        eval_clf.fit(X_tr, y_tr)
        preds = eval_clf.predict(X_te)

        metrics = {
            "macro_f1": round(float(f1_score(y_te, preds, average="macro", zero_division=0)), 4),
            "precision": round(float(precision_score(y_te, preds, average="weighted", zero_division=0)), 4),
            "sample_count": len(texts),
        }

        # Refit final model on full dataset
        final_vec = self._build_vectorizer()
        X_all = final_vec.fit_transform(texts)
        final_clf = CalibratedClassifierCV(
            _make_logistic_regression(), cv=3, method="sigmoid"
        )
        final_clf.fit(X_all, ys)

        self.vectorizer = final_vec
        self.classifier = final_clf
        self.classes_ = list(final_clf.classes_)
        self.last_metrics = metrics

        if persist:
            self.model_path.parent.mkdir(parents=True, exist_ok=True)
            joblib.dump(
                {
                    "vectorizer": self.vectorizer,
                    "classifier": self.classifier,
                    "classes": self.classes_,
                    "metrics": self.last_metrics,
                },
                self.model_path,
            )
        return metrics

    def predict_one(self, raw_narration: str) -> tuple[str, float, str]:
        cleaned = clean_narration(raw_narration)
        if not self.vectorizer or not self.classifier:
            return "Others", 0.3, cleaned
        X = self.vectorizer.transform([cleaned])
        probs = self.classifier.predict_proba(X)[0]
        idx = int(np.argmax(probs))
        return str(self.classes_[idx]), round(float(probs[idx]), 4), cleaned

    def predict_batch(self, raw_narrations: list[str]) -> list[tuple[str, float, str]]:
        if not raw_narrations:
            return []
        cleaned_list = [clean_narration(r) for r in raw_narrations]
        if not self.vectorizer or not self.classifier:
            return [("Others", 0.3, c) for c in cleaned_list]
        X = self.vectorizer.transform(cleaned_list)
        probs = self.classifier.predict_proba(X)
        results = []
        for i, row_probs in enumerate(probs):
            idx = int(np.argmax(row_probs))
            results.append((str(self.classes_[idx]), round(float(row_probs[idx]), 4), cleaned_list[i]))
        return results


def get_user_categorizer(user_id: int) -> ExpenseCategorizer:
    return ExpenseCategorizer(model_path=MODELS_DIR / f"nlp_user_{user_id}.joblib")
