import re

STOPWORDS = {
    "upi", "imps", "neft", "rtgs", "pos", "atm", "ach", "ecs", "bil", "txn",
    "ref", "no", "pay", "to", "from", "by", "in", "at", "on", "of", "the",
    "and", "for", "dr", "cr", "inr", "rs", "payment", "transfer", "paid",
    "debit", "credit", "purchase", "order", "online", "bank", "india", "pvt",
    "ltd", "llp", "co", "com", "merchant", "vpa", "qr", "scan",
}

VPA_HANDLE_RE = re.compile(r"@[a-z0-9._-]+", re.IGNORECASE)
URL_RE = re.compile(r"https?://\S+", re.IGNORECASE)
UPI_PREFIX_RE = re.compile(r"^(?:upi|imps|neft|rtgs|pos|mmt|ach|ecs)[/\-\s:]*", re.IGNORECASE)
LONG_DIGITS_RE = re.compile(r"\b[a-z0-9]*\d{3,}[a-z0-9]*\b", re.IGNORECASE)
NON_ALPHA_RE = re.compile(r"[^a-z\s]+", re.IGNORECASE)
MULTI_SPACE_RE = re.compile(r"\s+")


def clean_narration(raw: str) -> str:
    """Sanitize noisy Indian UPI/bank narrations into normalized merchant tokens.

    Example:
        'UPI/329104882/ZOMATO@OKAXIS/ORDER-9921' -> 'zomato'
        'POS 4412XX9812 RELIANCE SMART BAZAAR BLR' -> 'reliance smart bazaar blr'
    """
    if not raw:
        return "unknown"

    text = str(raw).strip().lower()
    text = URL_RE.sub(" ", text)
    # Remove VPA handles (@okicici, @ybl, @okaxis, @paytm, etc.) but keep username before @
    text = VPA_HANDLE_RE.sub(" ", text)
    # Strip standard payment rail prefixes
    text = UPI_PREFIX_RE.sub(" ", text)
    # Replace delimiters with spaces so tokens split cleanly
    text = re.sub(r"[/\\|_\-:.,;()]+", " ", text)
    # Strip alphanumeric reference IDs containing 3+ digits (e.g., 329104, txn99218)
    text = LONG_DIGITS_RE.sub(" ", text)
    # Keep only alphabetic characters and spaces
    text = NON_ALPHA_RE.sub(" ", text)

    tokens = []
    for tok in MULTI_SPACE_RE.sub(" ", text).strip().split():
        if len(tok) <= 1:
            continue
        if tok in STOPWORDS:
            continue
        if tok not in tokens:
            tokens.append(tok)

    cleaned = " ".join(tokens).strip()
    if cleaned:
        return cleaned

    # Fallback: keep letters without stopword removal if everything got stripped
    fallback = MULTI_SPACE_RE.sub(" ", NON_ALPHA_RE.sub(" ", raw.lower())).strip()
    return fallback if fallback else "unknown"
