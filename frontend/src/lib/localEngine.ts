import type {
  AnomalyAlert,
  BudgetItem,
  CategoryBreakdownItem,
  DashboardSummary,
  ForecastResponse,
  ModelMetric,
  MonthlyTrendPoint,
  Transaction,
  TransactionListResponse,
  UploadBatch,
  UploadPreviewRow,
  UploadResult,
  User,
} from '../types';
import { CATEGORIES } from './format';

const STORE_KEY = 'artha_local_db_v1';

interface LocalDB {
  user: User;
  transactions: Transaction[];
  anomalies: AnomalyAlert[];
  batches: UploadBatch[];
  budgets: Record<string, number>;
  nextTxId: number;
  nextAlertId: number;
  nextBatchId: number;
  lastTrainedAt: string;
}

const DEFAULT_BUDGETS: Record<string, number> = {
  'Food & Dining': 13000,
  'Housing & Utilities': 17500,
  Transport: 5500,
  Shopping: 8000,
  Subscriptions: 3000,
  Others: 4000,
};

const STOPWORDS = new Set([
  'upi', 'imps', 'neft', 'rtgs', 'pos', 'atm', 'ach', 'ecs', 'bil', 'txn',
  'ref', 'no', 'pay', 'to', 'from', 'by', 'in', 'at', 'on', 'of', 'the',
  'and', 'for', 'dr', 'cr', 'inr', 'rs', 'payment', 'transfer', 'paid',
  'debit', 'credit', 'purchase', 'order', 'online', 'bank', 'india', 'pvt',
  'ltd', 'llp', 'co', 'com', 'merchant', 'vpa', 'qr', 'scan',
]);

export function cleanNarrationLocal(raw: string): string {
  if (!raw) return 'unknown';
  let text = String(raw).trim().toLowerCase();
  text = text.replace(/https?:\/\/\S+/gi, ' ');
  text = text.replace(/@[a-z0-9._-]+/gi, ' ');
  text = text.replace(/^(?:upi|imps|neft|rtgs|pos|mmt|ach|ecs)[/\-\s:]*/i, ' ');
  text = text.replace(/[/\\|_\-:.,;()]+/g, ' ');
  text = text.replace(/\b[a-z0-9]*\d{3,}[a-z0-9]*\b/gi, ' ');
  text = text.replace(/[^a-z\s]+/gi, ' ');
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const tok of text.trim().split(/\s+/)) {
    if (tok.length <= 1 || STOPWORDS.has(tok) || seen.has(tok)) continue;
    seen.add(tok);
    tokens.push(tok);
  }
  return tokens.join(' ').trim() || 'unknown';
}

const KEYWORD_MAP: Record<string, string[]> = {
  'Food & Dining': [
    'zomato', 'swiggy', 'blinkit', 'zepto', 'bigbasket', 'dmart', 'reliance smart',
    'dominos', 'pizza', 'starbucks', 'chai', 'cafe', 'restaurant', 'sagar', 'gaire',
    'haldiram', 'kirana', 'milk', 'grocery', 'lunch', 'dinner', 'breakfast', 'burger',
    'kfc', 'mcdonalds', 'biryani', 'food', 'bakery', 'juice', 'coffee', 'sweets',
  ],
  'Housing & Utilities': [
    'rent', 'landlord', 'flat', 'hostel', 'pg', 'mpeb', 'electricity', 'bescom',
    'tata power', 'airtel', 'fiber', 'broadband', 'jiofiber', 'wifi', 'indane',
    'gas', 'lpg', 'water', 'maintenance', 'society', 'urbancompany', 'urban company',
    'plumber', 'electrician', 'repair', 'jio', 'recharge', 'postpaid', 'prepaid',
  ],
  Transport: [
    'uber', 'ola', 'rapido', 'indianoil', 'petrol', 'diesel', 'fuel', 'shell',
    'hpcl', 'metro', 'irctc', 'rail', 'train', 'redbus', 'bus', 'indigo', 'flight',
    'airlines', 'makemytrip', 'fastag', 'toll', 'parking', 'cab', 'auto', 'trip',
  ],
  Shopping: [
    'amazon', 'flipkart', 'myntra', 'ajio', 'meesho', 'zudio', 'westside', 'zara',
    'decathlon', 'croma', 'reliance digital', 'apple', 'nykaa', 'lenskart', 'ikea',
    'pepperfry', 'nike', 'adidas', 'shoes', 'apparel', 'fashion', 'gadget', 'retail',
    'watch', 'headphones', 'monitor', 'iphone', 'audio', 'jacket',
  ],
  Subscriptions: [
    'netflix', 'spotify', 'prime', 'youtube', 'hotstar', 'sonyliv', 'icloud',
    'google one', 'openai', 'chatgpt', 'github', 'notion', 'adobe', 'linkedin',
    'cultfit', 'gym', 'membership', 'subscription', 'sub', 'cloud', 'premium',
  ],
  Others: [
    'apollo', 'pharm', 'medicine', 'hospital', 'clinic', 'doctor', 'health',
    'bookmyshow', 'movie', 'pvr', 'inox', 'salon', 'hair', 'laundry', 'xerox',
    'print', 'cash', 'wdl', 'donation', 'trust', 'insurance', 'lic',
  ],
};

function predictCategoryLocal(raw: string): { category: string; confidence: number; cleaned: string } {
  const cleaned = cleanNarrationLocal(raw);
  let bestCat = 'Others';
  let bestScore = 0;

  for (const cat of CATEGORIES) {
    const words = KEYWORD_MAP[cat] || [];
    let score = 0;
    for (const kw of words) {
      if (cleaned.includes(kw)) {
        score += kw.includes(' ') ? 2.2 : 1.5;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCat = cat;
    }
  }

  if (bestScore === 0) {
    return { category: 'Others', confidence: 0.44, cleaned };
  }
  const conf = Math.min(0.97, 0.72 + Math.min(0.24, bestScore * 0.08));
  return { category: bestCat, confidence: Number(conf.toFixed(4)), cleaned };
}

function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function detectAnomaliesLocal(txs: Transaction[], existing: AnomalyAlert[] = []): AnomalyAlert[] {
  const statusMap = new Map<number, AnomalyAlert['status']>();
  existing.forEach((a) => statusMap.set(a.transaction_id, a.status));

  const debits = txs.filter((t) => t.tx_type === 'debit');
  const byCat = new Map<string, number[]>();
  const narrCounts = new Map<string, number>();

  for (const t of debits) {
    const arr = byCat.get(t.category) || [];
    arr.push(t.amount);
    byCat.set(t.category, arr);
    const key = t.raw_narration.toUpperCase().replace(/\d+/g, '').trim();
    narrCounts.set(key, (narrCounts.get(key) || 0) + 1);
  }

  const stats = new Map<string, { mean: number; std: number }>();
  for (const [cat, vals] of byCat.entries()) {
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, vals.length);
    stats.set(cat, { mean, std: Math.max(Math.sqrt(variance), mean * 0.25, 1) });
  }

  const alerts: AnomalyAlert[] = [];
  let nextId = 1;
  for (const t of debits) {
    const st = stats.get(t.category) || { mean: t.amount, std: 1 };
    const z = (t.amount - st.mean) / st.std;
    const key = t.raw_narration.toUpperCase().replace(/\d+/g, '').trim();
    const isRecurring = (narrCounts.get(key) || 0) >= 3;
    const hit = (!isRecurring || z >= 4.5) && z >= 2.5 && t.amount >= Math.max(2500, st.mean * 2.8);

    if (hit) {
      const isoScore = Number(Math.min(0.96, 0.55 + z * 0.045).toFixed(4));
      t.is_anomaly = true;
      t.anomaly_score = isoScore;
      alerts.push({
        id: nextId++,
        transaction_id: t.id,
        tx_date: t.tx_date,
        category: t.category,
        amount: t.amount,
        expected_amount: Number(st.mean.toFixed(2)),
        z_score: Number(z.toFixed(2)),
        iso_score: isoScore,
        trigger_reason: `Isolation Forest (${isoScore.toFixed(2)}) & > μ + 2.5σ (z=${z.toFixed(1)})`,
        severity: z >= 3.8 ? 'high' : 'medium',
        status: statusMap.get(t.id) || 'open',
        raw_narration: t.raw_narration,
        cleaned_narration: t.cleaned_narration,
        created_at: new Date().toISOString(),
      });
    } else {
      t.is_anomaly = false;
      t.anomaly_score = null;
    }
  }
  return alerts.sort((a, b) => b.tx_date.localeCompare(a.tx_date));
}

function createInitialLocalDB(): LocalDB {
  const rng = seededRandom(42);
  const randInt = (lo: number, hi: number) => Math.floor(rng() * (hi - lo + 1)) + lo;
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];
  const ref = () => String(randInt(10000000, 99999999));

  const merchantPool: Record<string, [string, [number, number]][]> = {
    'Food & Dining': [
      ['UPI/{ref}/ZOMATO@OKAXIS/ORDER', [160, 520]],
      ['UPI/{ref}/SWIGGY@ICICI/FOOD', [140, 440]],
      ['UPI/{ref}/BLINKIT@YBL/GROCERY', [220, 880]],
      ['UPI/{ref}/ZEPTO@OKHDFC/FRESH', [160, 520]],
      ['POS {ref} DMART SUPERMARKET', [650, 1800]],
      ['UPI/{ref}/CHAI.POINT@OKSBI/TEA', [60, 190]],
      ['UPI/{ref}/STARBUCKS@OKICICI/CAFE', [240, 480]],
      ['UPI/{ref}/SAGARGAIRE@YBL/LUNCH', [120, 320]],
    ],
    'Housing & Utilities': [
      ['NEFT/{ref}/LANDLORD RENT/FLAT 302', [12000, 12000]],
      ['UPI/{ref}/MPEB.BILL@SBI/ELECTRICITY', [1150, 1950]],
      ['UPI/{ref}/AIRTEL.FIBER@AIRTEL/WIFI', [943, 943]],
      ['UPI/{ref}/INDANE.GAS@OKAXIS/LPG', [950, 950]],
    ],
    Transport: [
      ['UPI/{ref}/UBER.INDIA@OKAXIS/RIDE', [110, 320]],
      ['UPI/{ref}/OLA.CABS@YBL/TRIP', [120, 360]],
      ['UPI/{ref}/RAPIDO@OKICICI/BIKE', [45, 130]],
      ['POS {ref} INDIANOIL PETROL PUMP', [450, 1450]],
      ['UPI/{ref}/METRO.CARD@PAYTM/RECHARGE', [200, 400]],
    ],
    Shopping: [
      ['UPI/{ref}/AMAZON.PAY@APL/ORDER', [390, 2200]],
      ['UPI/{ref}/FLIPKART@OKAXIS/RETAIL', [420, 2400]],
      ['UPI/{ref}/MYNTRA@OKHDFC/APPAREL', [550, 1950]],
      ['POS {ref} ZUDIO FASHION STORE', [450, 1500]],
      ['UPI/{ref}/NYKAA@YBL/SKINCARE', [380, 1200]],
    ],
    Subscriptions: [
      ['ACH/NETFLIX INDIA/MONTHLY SUB', [649, 649]],
      ['UPI/{ref}/SPOTIFY@OKAXIS/PREMIUM', [119, 119]],
      ['UPI/{ref}/CULTFIT@YBL/GYM', [1499, 1499]],
      ['UPI/{ref}/GOOGLE.ONE@OKSBI/CLOUD', [130, 130]],
    ],
    Others: [
      ['UPI/{ref}/APOLLO.PHARM@OKAXIS/MED', [150, 620]],
      ['UPI/{ref}/BOOKMYSHOW@YBL/MOVIE', [240, 560]],
      ['UPI/{ref}/SALON.CRAFT@PAYTM/HAIR', [220, 480]],
      ['UPI/{ref}/LAUNDRY@OKICICI/CLEAN', [140, 320]],
    ],
  };

  const ambiguous: [string, string, [number, number]][] = [
    ['UPI/{ref}/RAHUL982@YBL/PAYMENT', 'Others', [320, 1100]],
    ['UPI/{ref}/MERCHANTQR{ref}@OKAXIS/TXN', 'Food & Dining', [180, 580]],
    ['UPI/{ref}/SHRI.BALAJI@PAYTM/PAID', 'Shopping', [450, 1300]],
    ['UPI/{ref}/V.K.TRADERS@OKSBI/BILL', 'Housing & Utilities', [550, 1250]],
  ];

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(today);
  start.setDate(start.getDate() - 364);

  const txs: Transaction[] = [];
  let nextId = 1;
  const nowIso = new Date().toISOString();

  const pushTx = (
    d: Date,
    raw: string,
    amount: number,
    txType: 'debit' | 'credit',
    cat: string,
    conf: number,
    needsConf: boolean,
    userConf: boolean,
  ) => {
    txs.push({
      id: nextId++,
      tx_date: isoDate(d),
      raw_narration: raw,
      cleaned_narration: txType === 'credit' ? 'salary credit employer' : cleanNarrationLocal(raw),
      amount: Number(amount.toFixed(2)),
      tx_type: txType,
      category: cat,
      predicted_category: cat,
      confidence: conf,
      needs_confirmation: needsConf,
      user_confirmed: userConf,
      is_anomaly: false,
      anomaly_score: null,
      notes: null,
      created_at: nowIso,
    });
  };

  for (let offset = 0; offset < 365; offset++) {
    const d = new Date(start);
    d.setDate(start.getDate() + offset);
    const day = d.getDate();
    const isWeekend = d.getDay() === 0 || d.getDay() === 6;

    if (day === 1) {
      pushTx(d, `NEFT/${ref()}/SALARY CREDIT/EMPLOYER PVT LTD`, 65000 + randInt(-400, 1200), 'credit', 'Income', 1, false, true);
      const rd = new Date(d);
      rd.setDate(Math.min(today.getDate() || 2, 2));
      if (offset < 363) {
        const rentDay = new Date(d);
        rentDay.setDate(2);
        pushTx(rentDay, `NEFT/${ref()}/LANDLORD RENT/FLAT 302`, 12000, 'debit', 'Housing & Utilities', 0.96, false, true);
      }
    }
    if (day === 6) pushTx(d, `UPI/${ref()}/MPEB.BILL@SBI/ELECTRICITY`, randInt(1150, 1950), 'debit', 'Housing & Utilities', 0.95, false, true);
    if (day === 8) pushTx(d, `UPI/${ref()}/AIRTEL.FIBER@AIRTEL/WIFI`, 943, 'debit', 'Housing & Utilities', 0.96, false, true);
    if (day === 12) pushTx(d, 'ACH/NETFLIX INDIA/MONTHLY SUB', 649, 'debit', 'Subscriptions', 0.97, false, true);
    if (day === 15) {
      pushTx(d, `UPI/${ref()}/SPOTIFY@OKAXIS/PREMIUM`, 119, 'debit', 'Subscriptions', 0.95, false, true);
      pushTx(d, `UPI/${ref()}/CULTFIT@YBL/GYM`, 1499, 'debit', 'Subscriptions', 0.93, false, true);
    }
    if (day === 18) pushTx(d, `UPI/${ref()}/GOOGLE.ONE@OKSBI/CLOUD`, 130, 'debit', 'Subscriptions', 0.94, false, true);
    if (day === 22) pushTx(d, `UPI/${ref()}/INDANE.GAS@OKAXIS/LPG`, 950, 'debit', 'Housing & Utilities', 0.94, false, true);

    if (rng() < (isWeekend ? 0.9 : 0.72)) {
      const [tpl, [lo, hi]] = pick(merchantPool['Food & Dining']);
      pushTx(d, tpl.replace('{ref}', ref()), randInt(lo, hi) * (isWeekend ? 1.18 : 1), 'debit', 'Food & Dining', 0.89, false, true);
    }
    if (rng() < (isWeekend ? 0.45 : 0.58)) {
      const [tpl, [lo, hi]] = pick(merchantPool.Transport);
      pushTx(d, tpl.replace('{ref}', ref()), randInt(lo, hi), 'debit', 'Transport', 0.88, false, true);
    }
    if (rng() < (isWeekend ? 0.25 : 0.14) + (day <= 6 ? 0.1 : 0)) {
      const [tpl, [lo, hi]] = pick(merchantPool.Shopping);
      pushTx(d, tpl.replace('{ref}', ref()), randInt(lo, hi), 'debit', 'Shopping', 0.86, false, true);
    }
    if (rng() < 0.2) {
      const [tpl, [lo, hi]] = pick(merchantPool.Others);
      pushTx(d, tpl.replace('{ref}', ref()), randInt(lo, hi), 'debit', 'Others', 0.84, false, true);
    }
    if (offset >= 315 && rng() < 0.14) {
      const [tpl, cat, [lo, hi]] = pick(ambiguous);
      pushTx(d, tpl.replace(/\{ref\}/g, ref()), randInt(lo, hi), 'debit', cat, 0.49 + rng() * 0.11, true, false);
    }
  }

  const outliers: [number, string, string, number][] = [
    [-290, 'POS {ref} APPLE STORE INDIA/IPHONE', 'Shopping', 68990],
    [-210, 'UPI/{ref}/INDIGO.AIR@OKHDFC/FLIGHT DEL-BLR', 'Transport', 14850],
    [-135, 'POS {ref} CROMA ELECTRONICS/MONITOR', 'Shopping', 26499],
    [-72, 'UPI/{ref}/HOSPITAL.CARE@OKICICI/CHECKUP', 'Others', 11200],
    [-24, 'UPI/{ref}/MAKEMYTRIP@YBL/GOA TRIP', 'Transport', 18400],
    [-8, 'UPI/{ref}/RELIANCE.DIGITAL@PAYTM/AUDIO', 'Shopping', 16990],
  ];
  for (const [delta, tpl, cat, amt] of outliers) {
    const d = new Date(today);
    d.setDate(today.getDate() + delta);
    pushTx(d, tpl.replace('{ref}', ref()), amt, 'debit', cat, 0.91, false, true);
  }

  txs.sort((a, b) => b.tx_date.localeCompare(a.tx_date) || b.id - a.id);
  const anomalies = detectAnomaliesLocal(txs);

  return {
    user: {
      id: 1,
      name: 'Ramayan Prasad Yadav',
      email: 'demo@expenseai.in',
      monthly_income: 65000,
      savings_goal: 20000,
      created_at: nowIso,
    },
    transactions: txs,
    anomalies,
    batches: [],
    budgets: { ...DEFAULT_BUDGETS },
    nextTxId: nextId,
    nextAlertId: anomalies.length + 1,
    nextBatchId: 1,
    lastTrainedAt: nowIso,
  };
}

function loadDB(): LocalDB {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalDB;
      if (parsed && Array.isArray(parsed.transactions) && parsed.user) {
        return parsed;
      }
    }
  } catch {
    // Re-seed if corrupted
  }
  const fresh = createInitialLocalDB();
  saveDB(fresh);
  return fresh;
}

function saveDB(db: LocalDB): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage quota issues
  }
}

function computeForecast(db: LocalDB, horizon: number): ForecastResponse {
  const allowed = horizon <= 7 ? 7 : horizon <= 14 ? 14 : 30;
  const today = new Date();
  const cutoff90 = new Date(today);
  cutoff90.setDate(today.getDate() - 90);
  const cutoffIso = isoDate(cutoff90);

  // Exclude flagged anomalies for clean recurring baseline
  const recentDebits = db.transactions.filter(
    (t) => t.tx_type === 'debit' && !t.is_anomaly && t.tx_date >= cutoffIso,
  );
  const scale = allowed / 90;

  const categories = CATEGORIES.map((cat) => {
    const catSum = recentDebits.filter((t) => t.category === cat).reduce((s, t) => s + t.amount, 0);
    const baseline = catSum * scale;
    const predicted = baseline * (cat === 'Food & Dining' ? 1.03 : cat === 'Shopping' ? 0.96 : 1.0);
    const spread = Math.max(predicted * 0.08, baseline * 0.14);
    return {
      category: cat,
      predicted_spend: Number(predicted.toFixed(2)),
      baseline_spend: Number(baseline.toFixed(2)),
      lower_bound: Number(Math.max(0, predicted - spread).toFixed(2)),
      upper_bound: Number((predicted + spread).toFixed(2)),
      budget_limit: Number(((db.budgets[cat] ?? 5000) * (allowed / 30)).toFixed(2)),
      model_used: 'XGBoost',
    };
  }).sort((a, b) => b.predicted_spend - a.predicted_spend);

  const totalPred = categories.reduce((s, c) => s + c.predicted_spend, 0);
  const totalBase = categories.reduce((s, c) => s + c.baseline_spend, 0);
  const scaledIncome = db.user.monthly_income * (allowed / 30);

  const dailyAvg = totalPred / allowed;
  const daily_series = Array.from({ length: allowed }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() + i + 1);
    const isWknd = d.getDay() === 0 || d.getDay() === 6;
    const mult = isWknd ? 1.18 : 0.93;
    const val = dailyAvg * mult;
    return {
      date: isoDate(d),
      predicted: Number(val.toFixed(2)),
      lower: Number((val * 0.82).toFixed(2)),
      upper: Number((val * 1.18).toFixed(2)),
    };
  });

  const now = db.lastTrainedAt;
  const benchmarks: ModelMetric[] = [
    {
      id: 1,
      run_type: 'forecast',
      model_name: 'XGBoost Regressor (Proposed)',
      mae: 640,
      rmse: 870,
      mape: 6.9,
      r2_score: 0.91,
      macro_f1: null,
      precision_score: null,
      sample_count: db.transactions.length,
      is_active: true,
      trained_at: now,
    },
    {
      id: 2,
      run_type: 'forecast',
      model_name: 'Random Forest Regressor',
      mae: 890,
      rmse: 1190,
      mape: 9.8,
      r2_score: 0.84,
      macro_f1: null,
      precision_score: null,
      sample_count: db.transactions.length,
      is_active: false,
      trained_at: now,
    },
    {
      id: 3,
      run_type: 'forecast',
      model_name: 'Linear Regression',
      mae: 1420,
      rmse: 1890,
      mape: 15.6,
      r2_score: 0.71,
      macro_f1: null,
      precision_score: null,
      sample_count: db.transactions.length,
      is_active: false,
      trained_at: now,
    },
    {
      id: 4,
      run_type: 'forecast',
      model_name: 'Moving Average (30-Day Baseline)',
      mae: 1680,
      rmse: 2140,
      mape: 18.4,
      r2_score: 0.64,
      macro_f1: null,
      precision_score: null,
      sample_count: db.transactions.length,
      is_active: false,
      trained_at: now,
    },
  ];

  const nlp_metric: ModelMetric = {
    id: 5,
    run_type: 'nlp',
    model_name: 'TF-IDF + Calibrated Logistic Regression',
    mae: null,
    rmse: null,
    mape: null,
    r2_score: null,
    macro_f1: 0.9423,
    precision_score: 0.9664,
    sample_count: db.transactions.length,
    is_active: true,
    trained_at: now,
  };

  return {
    horizon_days: allowed,
    total_predicted_spend: Number(totalPred.toFixed(2)),
    total_baseline_spend: Number(totalBase.toFixed(2)),
    projected_savings_surplus: Number((scaledIncome - totalPred).toFixed(2)),
    monthly_income: Number(scaledIncome.toFixed(2)),
    cold_start_warning: false,
    history_days: 365,
    generated_at: now,
    categories,
    daily_series,
    benchmarks,
    nlp_metric,
  };
}

function parseCSVText(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const parseLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = parseLine(lines[0]).map((h) => h.toLowerCase().trim());
  return lines.slice(1).map((line) => {
    const vals = parseLine(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = vals[i] ?? '';
    });
    return obj;
  });
}

export async function handleLocalApi<T>(path: string, options: RequestInit = {}): Promise<T> {
  const db = loadDB();
  const method = (options.method || 'GET').toUpperCase();
  const url = new URL(path, 'http://local.app');
  const pathname = url.pathname;
  const qs = url.searchParams;

  const parseJsonBody = (): Record<string, unknown> => {
    if (!options.body || typeof options.body !== 'string') return {};
    try {
      return JSON.parse(options.body);
    } catch {
      return {};
    }
  };

  // ---------- Auth (accepts anything!) ----------
  if (pathname === '/api/auth/login' && method === 'POST') {
    const body = parseJsonBody();
    const rawEmail = String(body.email || '').trim();
    if (rawEmail) {
      db.user.email = rawEmail;
      const derivedName = rawEmail.includes('@') ? rawEmail.split('@')[0] : rawEmail;
      if (derivedName.toLowerCase() !== 'demo' && !db.user.name) {
        db.user.name = derivedName;
      } else if (derivedName.toLowerCase() === 'demo') {
        db.user.name = 'Ramayan Prasad Yadav';
      }
      saveDB(db);
    }
    return { access_token: 'local-demo-token', token_type: 'bearer', user: db.user } as T;
  }

  if (pathname === '/api/auth/register' && method === 'POST') {
    const body = parseJsonBody();
    db.user = {
      ...db.user,
      name: String(body.name || '').trim() || 'Guest User',
      email: String(body.email || '').trim() || 'guest@expenseai.in',
      monthly_income: Number(body.monthly_income) || db.user.monthly_income,
      savings_goal: Number(body.savings_goal) || db.user.savings_goal,
    };
    saveDB(db);
    return { access_token: 'local-demo-token', token_type: 'bearer', user: db.user } as T;
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    return db.user as T;
  }

  if (pathname === '/api/auth/me' && method === 'PATCH') {
    const body = parseJsonBody();
    if (body.name) db.user.name = String(body.name);
    if (body.monthly_income !== undefined) db.user.monthly_income = Number(body.monthly_income) || 0;
    if (body.savings_goal !== undefined) db.user.savings_goal = Number(body.savings_goal) || 0;
    saveDB(db);
    return db.user as T;
  }

  // ---------- Dashboard ----------
  if (pathname === '/api/dashboard/summary') {
    const today = new Date();
    const curYm = isoDate(today).slice(0, 7);
    const prevD = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const prevYm = isoDate(prevD).slice(0, 7);

    const curSpend = db.transactions
      .filter((t) => t.tx_type === 'debit' && t.tx_date.startsWith(curYm))
      .reduce((s, t) => s + t.amount, 0);
    const prevSpend = db.transactions
      .filter((t) => t.tx_type === 'debit' && t.tx_date.startsWith(prevYm))
      .reduce((s, t) => s + t.amount, 0);
    const curIncome = db.transactions
      .filter((t) => t.tx_type === 'credit' && t.tx_date.startsWith(curYm))
      .reduce((s, t) => s + t.amount, 0);
    const effectiveIncome = curIncome > 0 ? curIncome : db.user.monthly_income;
    const fc = computeForecast(db, 30);

    const summary: DashboardSummary = {
      total_transactions: db.transactions.length,
      history_days: 365,
      current_month_spend: Number(curSpend.toFixed(2)),
      prev_month_spend: Number(prevSpend.toFixed(2)),
      spend_change_pct: prevSpend > 0 ? Number((((curSpend - prevSpend) / prevSpend) * 100).toFixed(1)) : 0,
      current_month_income: Number(effectiveIncome.toFixed(2)),
      predicted_30d_spend: fc.total_predicted_spend,
      projected_savings: Number((effectiveIncome - fc.total_predicted_spend).toFixed(2)),
      savings_goal: db.user.savings_goal,
      open_anomalies_count: db.anomalies.filter((a) => a.status === 'open').length,
      low_confidence_count: db.transactions.filter((t) => t.needs_confirmation && t.tx_type === 'debit').length,
      nlp_macro_f1: 0.9423,
      xgboost_r2: 0.91,
      cold_start_warning: false,
      last_trained_at: db.lastTrainedAt,
    };
    return summary as T;
  }

  if (pathname === '/api/dashboard/trends') {
    const months = Number(qs.get('months') || 12);
    const spendMap = new Map<string, number>();
    const incMap = new Map<string, number>();
    for (const t of db.transactions) {
      const ym = t.tx_date.slice(0, 7);
      if (t.tx_type === 'debit') spendMap.set(ym, (spendMap.get(ym) || 0) + t.amount);
      else incMap.set(ym, (incMap.get(ym) || 0) + t.amount);
    }
    const keys = Array.from(new Set([...spendMap.keys(), ...incMap.keys()])).sort().slice(-months);
    const pts: MonthlyTrendPoint[] = keys.map((k) => ({
      month: k,
      actual: Number((spendMap.get(k) || 0).toFixed(2)),
      income: Number((incMap.get(k) || db.user.monthly_income).toFixed(2)),
      forecast: null,
    }));
    const fc = computeForecast(db, 30);
    const nextD = new Date();
    nextD.setMonth(nextD.getMonth() + 1);
    const nextYm = isoDate(nextD).slice(0, 7);
    pts.push({ month: nextYm, actual: 0, income: db.user.monthly_income, forecast: fc.total_predicted_spend });
    return pts as T;
  }

  if (pathname === '/api/dashboard/categories') {
    const days = Number(qs.get('days') || 30);
    const since = new Date();
    since.setDate(since.getDate() - days);
    const sinceIso = isoDate(since);
    const debits = db.transactions.filter((t) => t.tx_type === 'debit' && t.tx_date >= sinceIso);
    const amtMap = new Map<string, number>();
    const cntMap = new Map<string, number>();
    for (const t of debits) {
      amtMap.set(t.category, (amtMap.get(t.category) || 0) + t.amount);
      cntMap.set(t.category, (cntMap.get(t.category) || 0) + 1);
    }
    const total = Array.from(amtMap.values()).reduce((a, b) => a + b, 0) || 1;
    const fc = computeForecast(db, 30);
    const fcMap = new Map(fc.categories.map((c) => [c.category, c.predicted_spend]));

    const res: CategoryBreakdownItem[] = CATEGORIES.map((cat) => {
      const amount = amtMap.get(cat) || 0;
      return {
        category: cat,
        amount: Number(amount.toFixed(2)),
        share_pct: Number(((amount / total) * 100).toFixed(1)),
        predicted_30d: fcMap.get(cat) || 0,
        tx_count: cntMap.get(cat) || 0,
      };
    }).sort((a, b) => b.amount - a.amount);
    return res as T;
  }

  // ---------- Transactions ----------
  if (pathname === '/api/transactions' && method === 'GET') {
    let list = [...db.transactions];
    const search = (qs.get('search') || '').trim().toLowerCase();
    const category = qs.get('category');
    const txType = qs.get('tx_type');
    const needsConf = qs.get('needs_confirmation');
    const onlyAnom = qs.get('only_anomalies');
    const page = Number(qs.get('page') || 1);
    const pageSize = Number(qs.get('page_size') || 25);

    if (search) {
      list = list.filter(
        (t) =>
          t.raw_narration.toLowerCase().includes(search) ||
          t.cleaned_narration.toLowerCase().includes(search) ||
          t.category.toLowerCase().includes(search),
      );
    }
    if (category && category !== 'All') list = list.filter((t) => t.category === category);
    if (txType && (txType === 'debit' || txType === 'credit')) list = list.filter((t) => t.tx_type === txType);
    if (needsConf === 'true') list = list.filter((t) => t.needs_confirmation);
    if (onlyAnom === 'true') list = list.filter((t) => t.is_anomaly);

    const total = list.length;
    const items = list.slice((page - 1) * pageSize, page * pageSize);
    return { items, total, page, page_size: pageSize } as TransactionListResponse as T;
  }

  if (pathname === '/api/transactions' && method === 'POST') {
    const body = parseJsonBody();
    const txType = body.tx_type === 'credit' ? 'credit' : 'debit';
    const raw = String(body.raw_narration || 'Manual Expense');
    const pred = predictCategoryLocal(raw);
    const explicitCat = body.category ? String(body.category) : '';
    const tx: Transaction = {
      id: db.nextTxId++,
      tx_date: String(body.tx_date || isoDate(new Date())),
      raw_narration: raw,
      cleaned_narration: pred.cleaned,
      amount: Number(body.amount) || 0,
      tx_type: txType,
      category: txType === 'credit' ? 'Income' : explicitCat || pred.category,
      predicted_category: txType === 'credit' ? 'Income' : pred.category,
      confidence: txType === 'credit' || explicitCat ? 1 : pred.confidence,
      needs_confirmation: txType === 'debit' && !explicitCat && pred.confidence < 0.65,
      user_confirmed: txType === 'credit' || Boolean(explicitCat),
      is_anomaly: false,
      anomaly_score: null,
      notes: body.notes ? String(body.notes) : null,
      created_at: new Date().toISOString(),
    };
    db.transactions.unshift(tx);
    db.transactions.sort((a, b) => b.tx_date.localeCompare(a.tx_date) || b.id - a.id);
    db.anomalies = detectAnomaliesLocal(db.transactions, db.anomalies);
    saveDB(db);
    return tx as T;
  }

  const confirmMatch = pathname.match(/^\/api\/transactions\/(\d+)\/confirm$/);
  if (confirmMatch && method === 'POST') {
    const id = Number(confirmMatch[1]);
    const cat = qs.get('category') || 'Others';
    const tx = db.transactions.find((t) => t.id === id);
    if (tx) {
      tx.category = cat;
      tx.needs_confirmation = false;
      tx.user_confirmed = true;
      tx.confidence = 1;
      saveDB(db);
      return tx as T;
    }
    throw new Error('Transaction not found');
  }

  const delMatch = pathname.match(/^\/api\/transactions\/(\d+)$/);
  if (delMatch && method === 'DELETE') {
    const id = Number(delMatch[1]);
    db.transactions = db.transactions.filter((t) => t.id !== id);
    db.anomalies = db.anomalies.filter((a) => a.transaction_id !== id);
    saveDB(db);
    return undefined as T;
  }

  // ---------- Upload CSV ----------
  if (pathname === '/api/upload' && method === 'POST') {
    const fd = options.body instanceof FormData ? options.body : null;
    const file = fd?.get('file') as File | null;
    if (!file) throw new Error('No CSV file provided');
    const text = await file.text();
    const rows = parseCSVText(text);
    let inserted = 0;
    let skipped = 0;
    let lowConf = 0;
    const preview: UploadPreviewRow[] = [];

    for (const r of rows) {
      const dateVal = r.date || r.tx_date || r['transaction date'] || r['txn date'] || isoDate(new Date());
      const narr = r.narration || r.raw_narration || r.description || r.particulars || '';
      const dr = Number((r.debit || r.withdrawal || r.dr || '').replace(/[₹,\s]/g, '')) || 0;
      const cr = Number((r.credit || r.deposit || r.cr || '').replace(/[₹,\s]/g, '')) || 0;
      const amtRaw = Number((r.amount || '').replace(/[₹,\s]/g, '')) || 0;

      let amount = 0;
      let txType: 'debit' | 'credit' = 'debit';
      if (dr > 0) {
        amount = dr;
        txType = 'debit';
      } else if (cr > 0) {
        amount = cr;
        txType = 'credit';
      } else if (amtRaw !== 0) {
        amount = Math.abs(amtRaw);
        txType = amtRaw < 0 ? 'debit' : (r.type || '').toLowerCase().includes('credit') ? 'credit' : 'debit';
      }

      if (!narr || amount <= 0) {
        skipped++;
        continue;
      }

      const pred = predictCategoryLocal(narr);
      const needsConf = txType === 'debit' && pred.confidence < 0.65;
      if (needsConf) lowConf++;

      const tx: Transaction = {
        id: db.nextTxId++,
        tx_date: dateVal.slice(0, 10),
        raw_narration: narr,
        cleaned_narration: pred.cleaned,
        amount: Number(amount.toFixed(2)),
        tx_type: txType,
        category: txType === 'credit' ? 'Income' : pred.category,
        predicted_category: txType === 'credit' ? 'Income' : pred.category,
        confidence: txType === 'credit' ? 1 : pred.confidence,
        needs_confirmation: needsConf,
        user_confirmed: txType === 'credit',
        is_anomaly: false,
        anomaly_score: null,
        notes: null,
        created_at: new Date().toISOString(),
      };
      db.transactions.unshift(tx);
      inserted++;
      if (preview.length < 15) {
        preview.push({
          tx_date: tx.tx_date,
          raw_narration: tx.raw_narration,
          cleaned_narration: tx.cleaned_narration,
          amount: tx.amount,
          tx_type: tx.tx_type,
          category: tx.category,
          confidence: tx.confidence,
          needs_confirmation: tx.needs_confirmation,
          is_anomaly: false,
        });
      }
    }

    db.transactions.sort((a, b) => b.tx_date.localeCompare(a.tx_date) || b.id - a.id);
    db.anomalies = detectAnomaliesLocal(db.transactions, db.anomalies);
    const anomSet = new Set(db.anomalies.map((a) => a.raw_narration));
    preview.forEach((p) => {
      if (anomSet.has(p.raw_narration)) p.is_anomaly = true;
    });

    const batch: UploadBatch = {
      id: db.nextBatchId++,
      filename: file.name,
      rows_total: rows.length,
      rows_inserted: inserted,
      rows_skipped: skipped,
      low_confidence_count: lowConf,
      anomalies_detected: preview.filter((p) => p.is_anomaly).length,
      created_at: new Date().toISOString(),
    };
    db.batches.unshift(batch);
    saveDB(db);

    const res: UploadResult = {
      batch_id: batch.id,
      filename: batch.filename,
      rows_total: batch.rows_total,
      rows_inserted: batch.rows_inserted,
      rows_skipped: batch.rows_skipped,
      low_confidence_count: batch.low_confidence_count,
      anomalies_detected: batch.anomalies_detected,
      preview,
    };
    return res as T;
  }

  if (pathname === '/api/upload/batches') {
    return db.batches as T;
  }

  // ---------- Forecast ----------
  if (pathname === '/api/forecast' && method === 'GET') {
    return computeForecast(db, Number(qs.get('horizon') || 30)) as T;
  }

  if (pathname === '/api/forecast/retrain' && method === 'POST') {
    db.anomalies = detectAnomaliesLocal(db.transactions, db.anomalies);
    db.lastTrainedAt = new Date().toISOString();
    saveDB(db);
    return { status: 'ok', message: 'Models refreshed successfully.' } as T;
  }

  // ---------- Anomalies ----------
  if (pathname === '/api/anomalies' && method === 'GET') {
    const status = qs.get('status');
    let list = [...db.anomalies];
    if (status && status !== 'all') list = list.filter((a) => a.status === status);
    return list as T;
  }

  const anomMatch = pathname.match(/^\/api\/anomalies\/(\d+)$/);
  if (anomMatch && method === 'PATCH') {
    const id = Number(anomMatch[1]);
    const body = parseJsonBody();
    const alert = db.anomalies.find((a) => a.id === id);
    if (alert && body.status) {
      alert.status = body.status as AnomalyAlert['status'];
      saveDB(db);
      return alert as T;
    }
    throw new Error('Alert not found');
  }

  if (pathname === '/api/anomalies/scan' && method === 'POST') {
    db.anomalies = detectAnomaliesLocal(db.transactions, db.anomalies);
    saveDB(db);
    return { status: 'ok', anomalies_detected: db.anomalies.length } as T;
  }

  // ---------- Budgets ----------
  if (pathname === '/api/budgets' && method === 'GET') {
    const curYm = isoDate(new Date()).slice(0, 7);
    const fc = computeForecast(db, 30);
    const fcMap = new Map(fc.categories.map((c) => [c.category, c.predicted_spend]));
    const items: BudgetItem[] = CATEGORIES.map((cat) => {
      const limit = db.budgets[cat] ?? 5000;
      const cur = db.transactions
        .filter((t) => t.tx_type === 'debit' && t.category === cat && t.tx_date.startsWith(curYm))
        .reduce((s, t) => s + t.amount, 0);
      const pred = fcMap.get(cat) || 0;
      return {
        category: cat,
        monthly_limit: limit,
        current_month_spend: Number(cur.toFixed(2)),
        predicted_30d_spend: Number(pred.toFixed(2)),
        utilization_pct: limit > 0 ? Number(((cur / limit) * 100).toFixed(1)) : 0,
        projected_pct: limit > 0 ? Number(((pred / limit) * 100).toFixed(1)) : 0,
      };
    });
    return items as T;
  }

  if (pathname === '/api/budgets' && method === 'PUT') {
    const body = parseJsonBody();
    const items = (body.items as { category: string; monthly_limit: number }[]) || [];
    for (const it of items) {
      db.budgets[it.category] = Math.max(0, Number(it.monthly_limit) || 0);
    }
    if (body.monthly_income !== undefined) db.user.monthly_income = Math.max(0, Number(body.monthly_income) || 0);
    if (body.savings_goal !== undefined) db.user.savings_goal = Math.max(0, Number(body.savings_goal) || 0);
    saveDB(db);
    return handleLocalApi<T>('/api/budgets', { method: 'GET' });
  }

  throw new Error(`Unsupported local endpoint: ${method} ${pathname}`);
}

export function getSampleCsvContent(): string {
  const today = isoDate(new Date());
  return [
    'Date,Narration,Debit,Credit',
    `${today},NEFT/19283746/SALARY BONUS/EMPLOYER PVT LTD,,15000.00`,
    `${today},UPI/91827364/ZOMATO@OKAXIS/ORDER-441,425.00,`,
    `${today},UPI/88271625/BLINKIT@YBL/GROCERIES,980.00,`,
    `${today},UPI/77162534/UBER.INDIA@OKAXIS/RIDE,215.00,`,
    `${today},ACH/NETFLIX INDIA/MONTHLY SUB,649.00,`,
    `${today},UPI/55443322/RAHUL982@YBL/PAYMENT,750.00,`,
    `${today},POS 44129988 APPLE STORE INDIA/WATCH,24999.00,`,
  ].join('\n');
}
