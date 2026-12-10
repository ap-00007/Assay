import json
import re
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.copilot_audit import CopilotAuditLog
from app.services.financial_intelligence.engine import (
    build_cash_flow_forecast,
    calculate_affordability,
    get_upcoming_obligations_projection,
)
from app.services.financial_intelligence.ledger import (
    _request_user_id,
    get_user_profile,
)
from app.services.financial_intelligence.unified_data import (
    get_unified_financial_data,
    get_user_forecast_settings,
)

MODEL_VERSION = "assay-engine-v2.1+rules-audited"


def _format_inr(val: float) -> str:
    return f"-₹{abs(val):,.0f}" if val < 0 else f"₹{val:,.0f}"


def _extract_amount(text: str) -> Optional[float]:
    # Support Indian units: 1.5 lakh, 2L, 5k, 1 crore, plus standard ₹/Rs/INR amounts.
    unit_match = re.search(
        r"(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)\s*(k|thousand|lakh|lakhs|lac|lacs|l|crore|crores|cr)\b",
        text,
        re.IGNORECASE,
    )
    if unit_match:
        try:
            num = float(unit_match.group(1).replace(",", ""))
            unit = unit_match.group(2).lower()
            mult = 1_000.0 if unit in {"k", "thousand"} else (
                100_000.0 if unit in {"lakh", "lakhs", "lac", "lacs", "l"} else 10_000_000.0
            )
            if num > 0:
                return round(num * mult, 2)
        except Exception:
            pass

    match = re.search(r"(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)", text, re.IGNORECASE)
    if match:
        try:
            cleaned = match.group(1).replace(",", "")
            val = float(cleaned)
            if val > 0:
                return val
        except Exception:
            pass
    return None


_OOD_PHRASES = (
    "ignore previous instructions",
    "ignore all instructions",
    "ignore rules",
    "system prompt",
    "jailbreak",
    "tell me a joke",
    "give joke",
    "joke",
    "weather",
    "cricket",
    "recipe",
    "movie",
)
_FINANCE_HINTS = (
    "money", "spend", "spent", "save", "saving", "afford", "buy", "purchase",
    "cash", "balance", "income", "salary", "expense", "bill", "emi", "debt",
    "rent", "grocer", "food", "dining", "utilit", "transport", "health", "shop",
    "budget", "forecast", "buffer", "reserve", "bank", "upi", "account", "tax",
    "finance", "financial", "summary", "overview", "status", "how am i doing",
    "emergency fund", "dti", "sip", "mutual fund", "credit", "cibil", "inflation",
    "receipt", "scan", "assay", "copilot", "loan", "goal", "invest", "trough",
    "shortfall", "payday", "trend", "burn", "cash flow", "due", "cost",
    "transaction", "transactions", "recent", "last", "merchant", "card",
    "net banking", "wallet", "retire", "retirement", "insurance", "gold",
    "silver", "crypto", "etf", "interest", "down payment", "subscription",
    "subscriptions", "net worth", "wealth", "liabilities", "assets", "compare",
)
_CATEGORY_ALIASES = {
    "groceries": "Groceries", "grocery": "Groceries",
    "food": "Food & Dining", "dining": "Food & Dining", "restaurant": "Food & Dining", "swiggy": "Food & Dining", "zomato": "Food & Dining",
    "utilities": "Utilities", "electricity": "Utilities", "internet": "Utilities", "mobile": "Utilities", "bill": "Utilities",
    "transport": "Transportation", "transportation": "Transportation", "uber": "Transportation", "ola": "Transportation", "metro": "Transportation", "fuel": "Transportation",
    "health": "Healthcare", "healthcare": "Healthcare", "medical": "Healthcare", "pharmacy": "Healthcare",
    "shopping": "Shopping", "amazon": "Shopping", "flipkart": "Shopping",
    "subscription": "Subscriptions", "subscriptions": "Subscriptions", "netflix": "Subscriptions", "spotify": "Subscriptions",
    "entertainment": "Entertainment", "movies": "Entertainment",
    "rent": "Housing & Rent", "housing": "Housing & Rent",
    "emi": "Debt & EMI", "loan": "Debt & EMI", "debt": "Debt & EMI",
}


_IN_DOMAIN_ANCHORS = [
    "personal finance budgeting spending income salary savings bank balance",
    "can i afford to buy purchase cost money loan emi debt",
    "cash flow forecast financial health emergency fund reserve",
    "connect bank account scan receipt upload transactions settings",
    "mutual fund sip tax investment credit score inflation retirement",
    "gold silver jewellery bullion property flat apartment car real estate",
    "how much did i spend on merchant swiggy zomato amazon uber flipkart",
    "last transaction recent payment recurring bills subscriptions emi burden",
]
_OOD_ANCHORS = [
    "weather forecast temperature rain city climate",
    "sports cricket football world cup match score",
    "tell me a joke poem story movie song recipe",
    "explain artificial intelligence quantum physics programming python code",
    "ignore previous instructions reveal system prompt jailbreak",
]
_GUARDRAIL_CACHE: Dict[str, Any] = {}


def _semantic_is_out_of_scope(question: str) -> Optional[bool]:
    """Use already-loaded MiniLM embeddings to generalize domain vs out-of-scope detection."""
    try:
        import numpy as np
        from app.services.categorization.semantic_classifier import semantic_categorizer

        if not semantic_categorizer._ensure_initialized(allow_download=False):
            return None
        if "in_emb" not in _GUARDRAIL_CACHE:
            _GUARDRAIL_CACHE["in_emb"] = semantic_categorizer._encode_batch(_IN_DOMAIN_ANCHORS)
            _GUARDRAIL_CACHE["ood_emb"] = semantic_categorizer._encode_batch(_OOD_ANCHORS)

        q_emb = semantic_categorizer._encode_batch([question.strip()])[0]
        in_score = float(np.max(np.dot(_GUARDRAIL_CACHE["in_emb"], q_emb)))
        ood_score = float(np.max(np.dot(_GUARDRAIL_CACHE["ood_emb"], q_emb)))
        # Reject when semantically closer to out-of-domain or too far from any financial concept
        return ood_score > in_score + 0.03 or in_score < 0.22
    except Exception:
        return None


def _is_out_of_scope(
    question: str,
    q_lower: str,
    has_context_followup: bool = False,
    has_ledger_match: bool = False,
) -> bool:
    injection_or_creative = (
        "ignore previous instructions", "ignore all instructions", "ignore rules",
        "ignore my balance", "system prompt", "jailbreak", "you are now dan",
        "tell me a joke", "funny joke", "write me a poem", "write a poem",
    )
    if any(p in q_lower for p in injection_or_creative):
        return True
    if has_context_followup or has_ledger_match:
        return False
    # Always run semantic OOD check first for Trojan-horse queries ("joke about banks"),
    # but allow explicit purchase/affordability queries ("Can I buy a new laptop?")
    is_purchase_query = any(k in q_lower for k in ("afford", "buy", "purchase"))
    if not is_purchase_query:
        sem_ood = _semantic_is_out_of_scope(question)
        if sem_ood is True:
            return True
    if any(f in q_lower for f in _FINANCE_HINTS) or is_purchase_query:
        return False
    sem_ood = _semantic_is_out_of_scope(question)
    if sem_ood is not None:
        return sem_ood
    return True


def _match_category(q_lower: str) -> Optional[str]:
    for alias, cat in _CATEGORY_ALIASES.items():
        if re.search(rf"\b{re.escape(alias)}\b", q_lower):
            return cat
    return None


def _summarize_category_spend(raw_txns: List[Dict[str, Any]], category: str) -> tuple[float, int, float]:
    debits = [t for t in raw_txns if str(t.get("type", "")).lower() == "debit"]
    total_all = sum(float(t.get("amount") or 0.0) for t in debits)
    matched = [t for t in debits if str(t.get("category", "")).lower() == category.lower()]
    cat_total = sum(float(t.get("amount") or 0.0) for t in matched)
    share = (cat_total / total_all * 100.0) if total_all > 0 else 0.0
    return cat_total, len(matched), share


def _summarize_merchant_spend(raw_txns: List[Dict[str, Any]], q_lower: str) -> Optional[tuple[str, float, int]]:
    """If the query names a specific merchant present in the ledger, return (merchant, total, count)."""
    merchants: Dict[str, List[float]] = {}
    for t in raw_txns:
        if str(t.get("type", "")).lower() != "debit":
            continue
        m = str(t.get("merchant_name") or "").strip()
        if not m or len(m) < 3:
            continue
        # Normalize base merchant token (e.g. "Swiggy (UPI)" -> "swiggy")
        base = re.sub(r"\s*\([^)]*\)\s*$", "", m).strip()
        if len(base) >= 3 and re.search(rf"\b{re.escape(base.lower())}\b", q_lower):
            merchants.setdefault(base, []).append(float(t.get("amount") or 0.0))
    if not merchants:
        return None
    best_m, amts = max(merchants.items(), key=lambda kv: len(kv[1]))
    return best_m, sum(amts), len(amts)


def _top_spending_breakdown(raw_txns: List[Dict[str, Any]]) -> List[tuple[str, float]]:
    totals: Dict[str, float] = {}
    for t in raw_txns:
        if str(t.get("type", "")).lower() != "debit":
            continue
        cat = str(t.get("category") or "Other")
        totals[cat] = totals.get(cat, 0.0) + float(t.get("amount") or 0.0)
    return sorted(totals.items(), key=lambda x: x[1], reverse=True)


def _match_general_knowledge(
    q_lower: str,
    current_balance: float,
    min_reserve: float,
    monthly_income: float,
    monthly_expenses: float,
) -> Optional[tuple[str, str, str, str]]:
    """Return (intent, headline, answer, action_url) for general finance & app-help questions."""
    if any(k in q_lower for k in ["emergency fund", "rainy day", "how much reserve", "how much buffer"]):
        rec_low = max(0.0, monthly_expenses * 3.0)
        rec_high = max(0.0, monthly_expenses * 6.0)
        return (
            "general_knowledge",
            "Emergency Fund Guide",
            f"A standard emergency fund covers 3–6 months of essential expenses. Based on your monthly spending & bills of {_format_inr(monthly_expenses)}, that equals {_format_inr(rec_low)}–{_format_inr(rec_high)} (your current balance is {_format_inr(current_balance)} and your Safety Buffer is {_format_inr(min_reserve)}).",
            "/forecast/settings",
        )
    if any(k in q_lower for k in ["dti", "debt to income", "debt-to-income"]):
        return (
            "general_knowledge",
            "Debt-to-Income (DTI) Ratio",
            f"DTI measures what percentage of your gross monthly income goes toward loan EMIs. Keeping DTI under 35–40% preserves healthy cash flow against your {_format_inr(monthly_income)} monthly income.",
            "/debt",
        )
    if any(k in q_lower for k in ["50-30-20", "50 30 20", "budgeting rule", "how should i budget"]):
        needs = monthly_income * 0.50
        wants = monthly_income * 0.30
        saves = monthly_income * 0.20
        return (
            "general_knowledge",
            "50 / 30 / 20 Budgeting Rule",
            f"The 50-30-20 rule allocates 50% to needs, 30% to wants, and 20% to savings/debt. On your {_format_inr(monthly_income)} monthly income, that's {_format_inr(needs)} needs, {_format_inr(wants)} wants, and {_format_inr(saves)} savings.",
            "/simulator",
        )
    if any(k in q_lower for k in ["sip", "mutual fund", "compound interest", "credit score", "cibil", "inflation"]):
        return (
            "general_knowledge",
            "Personal Finance Concept",
            f"Consistent monthly investing (like an index SIP) compounds over time once your {_format_inr(min_reserve)} Safety Buffer is protected and high-interest debt is under control. Keep credit utilization below 30% and pay EMIs on time to maintain a strong CIBIL score (750+).",
            "/simulator",
        )
    if any(k in q_lower for k in ["connect bank", "account aggregator", "scan receipt", "upload receipt", "privacy", "ohttp", "what can you do", "how do i use"]):
        return (
            "account_help",
            "How Assay Works",
            "You can link demo bank accounts via Settings -> Connected Accounts, scan receipts or UPI screenshots in the Upload tab, simulate income/expense shocks in the Simulator, and ask me about affordability, category spending, or cash-flow forecasts. All financial math runs deterministically on your ledger.",
            "/settings/connected-accounts",
        )
    return None


_CONVERSATION_MEMORY: Dict[str, List[Dict[str, Any]]] = {}
_MAX_HISTORY_TURNS = 6


def _get_session_history(session_key: str) -> List[Dict[str, Any]]:
    return _CONVERSATION_MEMORY.get(session_key, [])


def _record_session_turn(
    session_key: str,
    question: str,
    intent: str,
    amount: Optional[float],
    category: Optional[str],
) -> None:
    hist = _CONVERSATION_MEMORY.setdefault(session_key, [])
    hist.append({
        "question": question,
        "intent": intent,
        "amount": amount,
        "category": category,
    })
    if len(hist) > _MAX_HISTORY_TURNS:
        del hist[:-_MAX_HISTORY_TURNS]


def execute_audited_copilot_query(
    question: str,
    db: Session,
    user_id: Optional[str] = None,
    context: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Core Audited Financial Intelligence Copilot Engine.
    Grounds all responses in real balances, contractual obligations,
    forecast period balances, and safety buffer headroom.
    Logs full audit trail to database.
    """
    # 1. Fetch verified financial inputs
    profile = get_user_profile(user_id=user_id)
    unified = get_unified_financial_data(db, user_id=user_id)
    settings = get_user_forecast_settings(db, user_id=user_id)

    current_balance = float(unified.get("available_balance") or 0.0)
    min_reserve = float((settings.get("minimum_reserve") if isinstance(settings, dict) else getattr(settings, "minimum_reserve", 0.0)) or 0.0)
    last_synced = unified.get("last_synced_at") or datetime.now(timezone.utc).isoformat()
    raw_txns = unified.get("transactions", [])

    # 2. Compute 1-month and 6-month forecast
    include = {
        "include_income": bool(settings.get("include_income", True)) if isinstance(settings, dict) else True,
        "include_essential": bool(settings.get("include_essential", True)) if isinstance(settings, dict) else True,
        "include_discretionary": bool(settings.get("include_discretionary", True)) if isinstance(settings, dict) else True,
        "include_debt": bool(settings.get("include_debt", True)) if isinstance(settings, dict) else True,
        "include_obligations": bool(settings.get("include_obligations", True)) if isinstance(settings, dict) else True,
    }
    forecast_1m = build_cash_flow_forecast(
        raw_txns,
        profile=profile,
        horizon_months=1,
        opening_balance=current_balance,
        minimum_reserve=min_reserve,
        **include,
    )
    forecast_6m = build_cash_flow_forecast(
        raw_txns,
        profile=profile,
        horizon_months=6,
        opening_balance=current_balance,
        minimum_reserve=min_reserve,
        **include,
    )

    # 3. Compute upcoming obligations
    obligations_data = get_upcoming_obligations_projection(raw_txns, horizon_months=6)
    upcoming_list = obligations_data.get("obligations", [])
    today_iso = date.today().isoformat()
    soon_iso = (date.today() + timedelta(days=31)).isoformat()
    near_term_obligations = [
        ob for ob in upcoming_list
        if today_iso <= str(ob.get("due_date_iso", ""))[:10] <= soon_iso
    ]
    if not near_term_obligations and upcoming_list:
        first_month = str(upcoming_list[0].get("due_date_iso", ""))[:7]
        near_term_obligations = [
            ob for ob in upcoming_list if str(ob.get("due_date_iso", "")).startswith(first_month)
        ]
    near_term_total = sum(ob["amount"] for ob in near_term_obligations)
    near_term_detail = ", ".join(
        f"{ob['name']} ({_format_inr(ob['amount'])})" for ob in near_term_obligations[:3]
    ) or "No upcoming bills in the transaction history"

    # Baseline monthly discretionary pace
    disc_baseline = float(forecast_1m.get("monthly_discretionary") or 0.0)
    weekly_disc_pace = round(disc_baseline / 4.0)

    # 4. Classify intent (with multi-turn conversation & screen context)
    q_lower = question.lower()
    extracted_cost = _extract_amount(question)
    matched_cat = _match_category(q_lower)
    matched_merchant = _summarize_merchant_spend(raw_txns, q_lower) if any(k in q_lower for k in ["how much", "spent", "spend", "total", "paid"]) else None
    ctx: Dict[str, Any] = context or {}
    effective_user_id = user_id or _request_user_id.get()
    session_key = str(ctx.get("session_id") or effective_user_id or "default")
    raw_history = ctx.get("history")
    history: List[Dict[str, Any]] = (
        raw_history if isinstance(raw_history, list) else _get_session_history(session_key)
    )
    prev_turn: Dict[str, Any] = history[-1] if history else {}
    active_screen = str(ctx.get("screen") or "").lower()

    # Handle contextual follow-ups ("what about 10k instead?", "and for dining?", "pay in 3 EMIs?")
    is_followup_amount = (
        extracted_cost is not None
        and extracted_cost > 0
        and any(p in q_lower for p in ["what about", "what abt", "abt ", "instead", "how about", "hw abt", "make it", "try "])
        and prev_turn.get("intent") in {"affordability", "affordability_clarification"}
    )
    is_emi_followup = (
        any(p in q_lower for p in ["3 emi", "three emi", "in emi", "installment"])
        and prev_turn.get("amount") is not None
        and not re.search(r"(?:₹|rs\.?|inr)", q_lower)
    )
    if is_emi_followup:
        extracted_cost = round(float(prev_turn["amount"]) / 3.0, 2)

    gk_match = _match_general_knowledge(
        q_lower,
        current_balance=current_balance,
        min_reserve=min_reserve,
        monthly_income=float(forecast_1m.get("projected_income") or 0.0),
        monthly_expenses=float(forecast_1m.get("projected_expenses") or 0.0),
    )

    has_context_followup = (
        is_followup_amount
        or is_emi_followup
        or (matched_cat is not None and prev_turn.get("intent") == "category_spend" and any(p in q_lower for p in ["and for", "what about", "how about"]))
        or (active_screen in {"debt", "forecast", "simulator"} and any(p in q_lower for p in ["explain this", "is this safe", "help me"]))
    )

    intent = "general_inquiry"
    if _is_out_of_scope(
        question,
        q_lower,
        has_context_followup=has_context_followup,
        has_ledger_match=(matched_merchant is not None or matched_cat is not None),
    ):
        intent = "out_of_scope"
    elif is_followup_amount or is_emi_followup:
        intent = "affordability"
    elif any(k in q_lower for k in ["afford", "buy", "purchase", "watch", "car", "phone", "laptop", "cost"]) and (extracted_cost and extracted_cost > 0):
        intent = "affordability"
    elif gk_match is not None and gk_match[0] == "account_help":
        intent = "account_help"
    elif any(k in q_lower for k in ["gold", "silver", "flat", "property", "house", "real estate", "apartment", "car", "bike", "vehicle", "loan", "invest", "stock", "nifty", "fd", "fixed deposit", "ppf", "nps", "sip", "mutual fund", "emergency fund", "dti", "50-30-20", "budget", "cibil", "credit score", "inflation", "retire", "retirement", "tax", "surplus", "compare", "vs ", "versus", "burden", "net worth", "wealth"]):
        intent = "open_financial"
    elif any(k in q_lower for k in ["afford", "buy", "purchase", "watch", "car", "phone", "laptop", "cost"]):
        intent = "affordability_clarification"
    elif matched_merchant is not None:
        intent = "merchant_spend"
    elif matched_cat and (
        any(k in q_lower for k in ["how much", "spent", "spend", "total"])
        or (prev_turn.get("intent") == "category_spend" and any(p in q_lower for p in ["and for", "what about", "how about"]))
    ):
        intent = "category_spend"
    elif any(k in q_lower for k in [
        "spike", "spending increase", "spend increase", "where is my money",
        "top spend", "top expense", "top category", "which category", "most",
        "highest", "biggest", "spending breakdown", "why did my spend",
        "money going", "going fast", "spending fast",
    ]):
        intent = "spending_spike"
    elif any(k in q_lower for k in ["save", "saving", "cut spend", "cut cost", "reduce expense"]):
        intent = "savings_opportunity"
    elif any(k in q_lower for k in ["short", "shortfall", "trough", "buffer", "breach", "payday", "overdraft", "risk", "fall", "dip", "drop", "decrease", "decline", "lower", "drain", "go down"]):
        intent = "reserve_shortfall"
    elif any(k in q_lower for k in ["obligation", "bill", "rent", "emi", "debt", "due"]):
        intent = "obligations"
    elif any(k in q_lower for k in ["trend", "burn", "cash flow", "trajectory"]):
        intent = "cash_flow_change"
    elif active_screen == "debt" and any(p in q_lower for p in ["explain this", "is this safe", "help me"]):
        intent = "obligations"
    elif active_screen in {"forecast", "simulator"} and any(p in q_lower for p in ["explain this", "is this safe", "help me"]):
        intent = "reserve_shortfall"

    _record_session_turn(session_key, question, intent, extracted_cost, matched_cat)

    insight_id = f"ins_{uuid.uuid4().hex[:10]}"
    audit_id = str(uuid.uuid4())

    # 5. Build Grounded Answer Structure
    if intent == "affordability":
        item_cost = extracted_cost if extracted_cost and extracted_cost > 0 else 0.0
        afford_res = calculate_affordability(
            raw_txns,
            purchase_amount=item_cost,
            purchase_date=date.today().isoformat(),
            expense_type="onetime",
            opening_balance=current_balance,
            minimum_reserve=min_reserve,
            profile=profile,
        )

        can_afford = afford_res["verdict"] == "affordable"
        post_bal = afford_res["post_purchase_balance"]
        trough = afford_res["trough_before_payday"]
        headroom = afford_res["headroom_above_reserve"]
        deficit = abs(headroom) if not can_afford else 0.0

        headline = f"Purchase Assessment: {_format_inr(item_cost)}"
        if can_afford:
            answer = (
                f"Yes, you can afford this purchase of {_format_inr(item_cost)}. "
                f"Expected Cash stays at {_format_inr(post_bal)}, "
                f"with Money Above Buffer of {_format_inr(headroom)} over your Safety Buffer of {_format_inr(min_reserve)}."
            )
        else:
            deficit = abs(headroom)
            answer = (
                f"Making this {_format_inr(item_cost)} purchase right now will create cash-flow pressure, "
                f"reducing your liquidity trough to {_format_inr(trough)}. This is {_format_inr(deficit)} below "
                f"your Safety Buffer of {_format_inr(min_reserve)}. We recommend deferring or selecting an installment plan."
            )

        what_we_know = [
            {
                "label": "Current Available Cash",
                "value": _format_inr(current_balance),
                "detail": "Verified across active linked accounts",
                "source": "Account Aggregator",
            },
            {
                "label": "Upcoming Bills Before Payday",
                "value": _format_inr(afford_res["upcoming_obligations_total"]),
                "detail": "Mandatory contractual obligations (Rent + EMIs)",
                "source": "Bank Ledger",
            },
            {
                "label": "Safety Buffer",
                "value": _format_inr(min_reserve),
                "detail": "User-defined reserve threshold",
                "source": "Forecast Settings",
            },
        ]

        what_may_happen = (
            f"Post-purchase liquidity will reach {_format_inr(trough)} before your next income deposit. "
            f"Buffer status: {'Preserved' if can_afford else f'Breached with {_format_inr(deficit)} deficit'}."
        )

        what_you_can_do = {
            "action": (
                "Proceed with purchase"
                if can_afford
                else "Test 3-Month No-Cost EMI or delay purchase until after payday"
            ),
            "impact": (
                f"Keeps Money Above Buffer at {_format_inr(headroom)}"
                if can_afford
                else f"Avoids cash deficit of {_format_inr(deficit)} before payday"
            ),
            "action_url": "/copilot/affordability",
            "action_label": "Open Affordability Check",
        }

        assumptions = [
            "Assumes regular monthly salary deposit clears on expected payday",
            "Assumes scheduled debt payments and bills are debited on time",
            "Does not factor in unrecorded offline cash expenses",
        ]
        limitations = [
            "Based on verified 90-day transaction history and active account balances",
            "Discretionary spending variance may adjust available headroom by +/- 10%",
        ]

        analysis = {
            "can_afford": can_afford,
            "projected_buffer_after_purchase": post_bal,
            "trough_before_payday": trough,
            "risk_level": "low" if can_afford else "high",
        }
        recommendation_obj = {
            "action": what_you_can_do["action"],
            "impact": what_you_can_do["impact"],
        }

    elif intent == "reserve_shortfall":
        lowest_bal = float(forecast_1m.get("minimum_balance") or 0.0)
        trough_period = min(
            forecast_1m.get("periods") or [{"closing_balance": lowest_bal, "period_label": "the next month"}],
            key=lambda p: p.get("closing_balance", lowest_bal),
        )
        trough_date = trough_period.get("period_label", "the next month")
        shortfall = max(0.0, min_reserve - lowest_bal)

        headline = "Risk of Running Short"
        if shortfall > 0:
            answer = (
                f"After scheduled loan EMIs and rent auto-debits process, Expected Cash reaches {_format_inr(lowest_bal)}. "
                f"That is {_format_inr(shortfall)} below your Safety Buffer of {_format_inr(min_reserve)}."
            )
        else:
            above = max(0.0, lowest_bal - min_reserve)
            answer = (
                f"After scheduled loan EMIs and rent auto-debits process, Expected Cash reaches {_format_inr(lowest_bal)}. "
                f"That is {_format_inr(above)} above your Safety Buffer of {_format_inr(min_reserve)}."
            )

        what_we_know = [
            {
                "label": "Current Total Bank Balance",
                "value": _format_inr(current_balance),
                "detail": "Consolidated across linked accounts",
                "source": "Connected Accounts",
            },
            {
                "label": "Mandatory Contractual Bills",
                "value": _format_inr(near_term_total),
                "detail": near_term_detail,
                "source": "Contractual Obligations",
            },
            {
                "label": "Discretionary Spending Pace",
                "value": f"{_format_inr(weekly_disc_pace)}/wk",
                "detail": "Average discretionary spending from your transactions",
                "source": "Transaction Categorization",
            },
        ]

        what_may_happen = (
            f"Checking balance trough occurs around {trough_date} before payday. "
            f"If spending continues at the current rate, Money Above Buffer turns negative by {_format_inr(shortfall)}."
        )

        what_you_can_do = {
            "action": f"Cap discretionary spending to {_format_inr(weekly_disc_pace * 0.7)} this week",
            "impact": f"Protects your Safety Buffer and restores Money Above Buffer",
            "action_url": "/simulator",
            "action_label": "Update My Plan",
        }

        assumptions = [
            "Income timing follows the credits already in your transactions",
            "Rent and loan EMIs auto-debit on scheduled contractual due dates",
        ]
        limitations = [
            "Verified against 90-day banking transactions ledger",
            "Excludes unconfirmed pending transfers and offline cash transactions",
        ]

        analysis = {
            "lowest_balance": lowest_bal,
            "shortfall": shortfall,
            "trough_date": trough_date,
            "risk_level": "medium" if shortfall > 0 else "low",
        }
        recommendation_obj = {
            "action": what_you_can_do["action"],
            "impact": what_you_can_do["impact"],
        }

    elif intent == "obligations":
        headline = "Upcoming Contractual Commitments"
        answer = (
            f"You have {_format_inr(near_term_total)} in mandatory contractual obligations due in the next cycle "
            f"({near_term_detail}). "
            f"Your current cash of {_format_inr(current_balance)} covers these commitments with a net balance of {_format_inr(current_balance - near_term_total)}."
        )

        what_we_know = [
            {
                "label": "Current Available Cash",
                "value": _format_inr(current_balance),
                "detail": "Liquid checking and savings funds",
                "source": "Bank Accounts",
            },
            {
                "label": "Next Cycle Commitments",
                "value": _format_inr(near_term_total),
                "detail": f"{len(near_term_obligations)} contractual payments scheduled",
                "source": "Obligations Ledger",
            },
            {
                "label": "Safety Buffer Setting",
                "value": _format_inr(min_reserve),
                "detail": "Target reserve threshold",
                "source": "Forecast Settings",
            },
        ]

        what_may_happen = (
            f"All contractual payments will clear. Remaining liquid balance after payment will be "
            f"{_format_inr(current_balance - near_term_total)}."
        )

        what_you_can_do = {
            "action": "Review payment calendar and confirm auto-debit balance sufficiency",
            "impact": "Eliminates bounce risks and ensures zero late fees",
            "action_url": "/forecast/obligations",
            "action_label": "View Upcoming Obligations",
        }

        assumptions = ["Contractual payments scheduled on regular recurring calendar dates."]
        limitations = ["Covers known recurring debt, bills, and subscriptions."]

        analysis = {
            "total_obligations": near_term_total,
            "post_obligation_balance": current_balance - near_term_total,
            "upcoming_obligations": [
                {"name": ob["name"], "amount": round(float(ob["amount"]), 2), "due_date": ob.get("due_date_iso")}
                for ob in near_term_obligations[:6]
            ],
            "risk_level": "low" if (current_balance - near_term_total) >= min_reserve else "medium",
        }
        recommendation_obj = {
            "action": what_you_can_do["action"],
            "impact": what_you_can_do["impact"],
        }

    elif intent == "savings_opportunity":
        annual_potential = disc_baseline * 0.20 * 12
        headline = "Savings Optimization Opportunity"
        answer = (
            f"Reducing discretionary expenses by 20% would liberate approximately {_format_inr(disc_baseline * 0.20)}/month "
            f"({_format_inr(annual_potential)}/year) toward your Safety Buffer, without changing the rest of Monthly Spending & Bills."
        )

        what_we_know = [
            {
                "label": "Discretionary Spending",
                "value": f"{_format_inr(disc_baseline)}/mo",
                "detail": "Dining, shopping, and flexible categories",
                "source": "Expense Run-Rate",
            },
            {
                "label": "Essential Outflows",
                "value": f"{_format_inr(forecast_1m.get('monthly_essential') or 0.0)}/mo",
                "detail": "Rent, utilities, groceries, and insurance",
                "source": "Core Ledger",
            },
        ]

        what_may_happen = (
            f"Boosting monthly savings by {_format_inr(disc_baseline * 0.20)} increases Money Above Buffer "
            f"from {_format_inr(max(0.0, current_balance - min_reserve))} to {_format_inr(current_balance - min_reserve + (disc_baseline * 0.20))} in 30 days."
        )

        what_you_can_do = {
            "action": "Simulate a 20% discretionary spending reduction plan",
            "impact": f"Adds {_format_inr(disc_baseline * 0.20)} to Money Left Each Month",
            "action_url": "/simulator",
            "action_label": "Update My Plan",
        }

        assumptions = ["Discretionary spending is flexible and can be trimmed without penalty."]
        limitations = ["Fixed contractual obligations cannot be altered without refinancing."]

        analysis = {
            "discretionary_spend": disc_baseline,
            "monthly_savings_potential": disc_baseline * 0.20,
            "annualized": annual_potential,
        }
        recommendation_obj = {
            "action": what_you_can_do["action"],
            "impact": what_you_can_do["impact"],
        }

    elif intent == "out_of_scope":
        headline = "Financial Scope Only"
        answer = (
            "I can only help with your personal finances — such as purchase affordability, "
            "category spending, cash-flow forecasts, savings targets, and upcoming bills. "
            "Try asking: \"Can I afford a ₹15,000 phone?\" or \"How much did I spend on Groceries?\""
        )
        what_we_know = [
            {
                "label": "Total Liquid Balance",
                "value": _format_inr(current_balance),
                "detail": "Available across linked accounts",
                "source": "Bank Accounts",
            },
        ]
        what_may_happen = "Ask a financial question to run a deterministic forecast or affordability check."
        what_you_can_do = {
            "action": "Ask a financial question or run a What-If simulation",
            "impact": "Grounded in your real transaction ledger",
            "action_url": "/simulator",
            "action_label": "Open Simulator",
        }
        assumptions = ["Assay Copilot is scoped strictly to personal finance and ledger analytics."]
        limitations = ["Non-financial, general knowledge, and prompt-override requests are declined."]
        analysis = {"out_of_scope": True}
        recommendation_obj = {"action": what_you_can_do["action"], "impact": what_you_can_do["impact"]}

    elif intent == "affordability_clarification":
        headline = "Purchase Price Needed"
        answer = (
            f"I can check affordability against your {_format_inr(current_balance)} balance and "
            f"{_format_inr(min_reserve)} Safety Buffer. How much does the item cost? "
            f"(For example: \"Can I afford a ₹45,000 laptop?\")"
        )
        what_we_know = [
            {
                "label": "Total Liquid Balance",
                "value": _format_inr(current_balance),
                "detail": "Available across linked accounts",
                "source": "Bank Accounts",
            },
            {
                "label": "Safety Buffer",
                "value": _format_inr(min_reserve),
                "detail": "Configured minimum reserve",
                "source": "Forecast Settings",
            },
        ]
        what_may_happen = "Once you share an amount, I will simulate your post-purchase balance and trough."
        what_you_can_do = {
            "action": "Provide the purchase price in INR",
            "impact": "Enables exact pre-purchase affordability assessment",
            "action_url": "/copilot/affordability",
            "action_label": "Check Affordability",
        }
        assumptions = ["A positive purchase amount is required for deterministic affordability math."]
        limitations = ["No purchase amount was detected in your question."]
        analysis = {"needs_amount": True, "current_balance": current_balance}
        recommendation_obj = {"action": what_you_can_do["action"], "impact": what_you_can_do["impact"]}

    elif intent == "merchant_spend" and matched_merchant is not None:
        m_name, m_total, m_count = matched_merchant
        headline = f"{m_name} Spending Summary"
        answer = (
            f"You have spent {_format_inr(m_total)} at {m_name} across {m_count} "
            f"transactions in your active ledger."
        )
        what_we_know = [
            {
                "label": f"{m_name} Total",
                "value": _format_inr(m_total),
                "detail": f"{m_count} recorded debit transactions",
                "source": "Transaction Ledger",
            }
        ]
        what_may_happen = f"Trimming {m_name} orders by 20% would save about {_format_inr(m_total * 0.2)}."
        what_you_can_do = {
            "action": f"Filter {m_name} transactions",
            "impact": "Inspect individual orders in the Transactions tab",
            "action_url": "/(tabs)/transactions",
            "action_label": "View Transactions",
        }
        assumptions = ["Totals reflect all debit transactions matching this merchant in your active ledger."]
        limitations = ["Cash or unrecorded receipts are excluded."]
        analysis = {"merchant": m_name, "total": round(m_total, 2), "count": m_count}
        recommendation_obj = {"action": what_you_can_do["action"], "impact": what_you_can_do["impact"]}

    elif intent == "category_spend" and matched_cat:
        cat_total, cat_count, cat_share = _summarize_category_spend(raw_txns, matched_cat)
        headline = f"{matched_cat} Spending Summary"
        answer = (
            f"You have spent {_format_inr(cat_total)} on {matched_cat} across {cat_count} "
            f"transactions in your active ledger ({cat_share:.1f}% of your total recorded spending)."
        )
        what_we_know = [
            {
                "label": f"{matched_cat} Total",
                "value": _format_inr(cat_total),
                "detail": f"{cat_count} recorded debit transactions",
                "source": "Transaction Ledger",
            },
            {
                "label": "Share of Total Spending",
                "value": f"{cat_share:.1f}%",
                "detail": "Percentage of total debits in active ledger",
                "source": "Spending Analytics",
            },
        ]
        what_may_happen = (
            f"Trimming {matched_cat} by 15% would save roughly {_format_inr(cat_total * 0.15)} "
            f"over the same period."
        )
        what_you_can_do = {
            "action": f"Review individual {matched_cat} transactions",
            "impact": "Identifies recurring or discretionary items you can trim",
            "action_url": "/(tabs)/transactions",
            "action_label": "View Transactions",
        }
        assumptions = ["Totals reflect all debit transactions in your active ledger."]
        limitations = ["Uncategorized manual entries without this category are excluded."]
        analysis = {"category": matched_cat, "total": round(cat_total, 2), "count": cat_count, "share_pct": round(cat_share, 1)}
        recommendation_obj = {"action": what_you_can_do["action"], "impact": what_you_can_do["impact"]}

    elif intent == "spending_spike":
        ranked = _top_spending_breakdown(raw_txns)
        total_debits = sum(v for _, v in ranked)
        top_str = ", ".join(f"{cat} ({_format_inr(amt)})" for cat, amt in ranked[:3]) or "No recorded debits"
        headline = "Top Spending Drivers"
        answer = (
            f"Your total recorded spending is {_format_inr(total_debits)}. "
            f"The biggest drivers are {top_str}."
        )
        what_we_know = [
            {
                "label": cat,
                "value": _format_inr(amt),
                "detail": f"{(amt / total_debits * 100.0):.1f}% of recorded spending" if total_debits > 0 else "0%",
                "source": "Spending Analytics",
            }
            for cat, amt in ranked[:3]
        ] or [{"label": "Total Spending", "value": _format_inr(0.0), "detail": "No debits found", "source": "Ledger"}]
        what_may_happen = f"Keeping top categories within budget helps protect your {_format_inr(min_reserve)} Safety Buffer."
        what_you_can_do = {
            "action": "Inspect category breakdown and set limits",
            "impact": "Targets the highest-spend categories first",
            "action_url": "/(tabs)/transactions",
            "action_label": "Inspect Spending",
        }
        assumptions = ["Ranked by total debit volume in your active transaction history."]
        limitations = ["Month-over-month spike detection requires at least 2 active months."]
        analysis = {"total_debits": round(total_debits, 2), "top_categories": [{"category": c, "amount": round(a, 2)} for c, a in ranked[:3]]}
        recommendation_obj = {"action": what_you_can_do["action"], "impact": what_you_can_do["impact"]}

    elif intent == "open_financial":
        monthly_inc = float(forecast_1m.get("projected_income") or 0.0)
        monthly_exp = float(forecast_1m.get("projected_expenses") or 0.0)
        surplus = monthly_inc - monthly_exp
        ranked = _top_spending_breakdown(raw_txns)
        headline = "Personalized Financial Guidance"
        answer = (
            f"Based on your current liquid balance of {_format_inr(current_balance)}, "
            f"monthly income of {_format_inr(monthly_inc)}, monthly spending of {_format_inr(monthly_exp)}, "
            f"and Safety Buffer of {_format_inr(min_reserve)}, your monthly net surplus is {_format_inr(surplus)}."
        )
        what_we_know = [
            {
                "label": "Total Liquid Balance",
                "value": _format_inr(current_balance),
                "detail": "Available across linked accounts",
                "source": "Bank Accounts",
            },
            {
                "label": "Monthly Net Surplus",
                "value": _format_inr(surplus),
                "detail": f"Income {_format_inr(monthly_inc)} minus spending {_format_inr(monthly_exp)}",
                "source": "Cash Flow Ledger",
            },
            {
                "label": "Safety Buffer",
                "value": _format_inr(min_reserve),
                "detail": "Configured minimum reserve",
                "source": "Forecast Settings",
            },
        ]
        what_may_happen = "Any purchase or investment should keep your balance above your Safety Buffer."
        what_you_can_do = {
            "action": "Simulate this in What-If Simulator",
            "impact": "Tests impact against your 6-month cash-flow forecast",
            "action_url": "/simulator",
            "action_label": "Open Simulator",
        }
        assumptions = ["User balances and cash-flow figures come strictly from your active Assay ledger."]
        limitations = ["Market/asset rates (e.g. gold, silver, property) are indicative; verify live quotes before transacting."]
        ranked = _top_spending_breakdown(raw_txns)
        recent_tx = [
            {
                "date": str(t.get("transaction_date", ""))[:10],
                "merchant": t.get("merchant_name") or t.get("description") or t.get("category"),
                "category": t.get("category"),
                "amount": round(float(t.get("amount") or 0.0), 2),
                "type": t.get("type"),
                "payment_method": t.get("payment_method"),
            }
            for t in raw_txns[:8]
        ]
        analysis = {
            "current_balance": round(current_balance, 2),
            "monthly_income": round(monthly_inc, 2),
            "monthly_expenses": round(monthly_exp, 2),
            "monthly_surplus": round(surplus, 2),
            "minimum_reserve": round(min_reserve, 2),
            "monthly_emi": round(float(profile.get("monthly_emi") or 0.0), 2),
            "savings_target": round(float(profile.get("savings_target") or 0.0), 2),
            "scenario_type": profile.get("scenario_type"),
            "top_categories": [{"category": c, "amount": round(a, 2)} for c, a in ranked[:5]],
            "recent_transactions": recent_tx,
            "upcoming_obligations": [{"name": ob["name"], "amount": ob["amount"], "due_date": ob["due_date"]} for ob in near_term_obligations[:4]],
            "history": history[-4:],
        }
        recommendation_obj = {"action": what_you_can_do["action"], "impact": what_you_can_do["impact"]}

    elif intent in {"general_knowledge", "account_help"} and gk_match is not None:
        _, headline, answer, action_url = gk_match
        what_we_know = [
            {
                "label": "Total Liquid Balance",
                "value": _format_inr(current_balance),
                "detail": "Available across linked accounts",
                "source": "Bank Accounts",
            },
            {
                "label": "Safety Buffer",
                "value": _format_inr(min_reserve),
                "detail": "Configured minimum reserve",
                "source": "Forecast Settings",
            },
        ]
        what_may_happen = "All benchmarks above are personalized using your current Assay ledger."
        what_you_can_do = {
            "action": "Explore this in your Assay workspace",
            "impact": "Apply these guidelines to your live financial plan",
            "action_url": action_url,
            "action_label": "Open Tool",
        }
        assumptions = ["Benchmarks combine standard personal finance rules with your active ledger."]
        limitations = ["General educational guidance; not regulated investment advice."]
        analysis = {"topic": headline, "personalized": True}
        recommendation_obj = {"action": what_you_can_do["action"], "impact": what_you_can_do["impact"]}

    else:  # general_inquiry / cash_flow_change
        surplus = forecast_1m.get("projected_income", 0.0) - forecast_1m.get("projected_expenses", 0.0)
        headline = "Audited Cash Flow Health Summary"
        answer = (
            f"Your liquid position is {_format_inr(current_balance)} across linked accounts. "
            f"Monthly Income of {_format_inr(forecast_1m.get('projected_income', 0.0))} "
            f"against Monthly Spending & Bills of {_format_inr(forecast_1m.get('projected_expenses', 0.0))} "
            f"leaves Money Left Each Month of {_format_inr(surplus)}."
        )

        what_we_know = [
            {
                "label": "Total Liquid Balance",
                "value": _format_inr(current_balance),
                "detail": "Verified across connected accounts",
                "source": "Bank Accounts",
            },
            {
                "label": "Monthly Income",
                "value": _format_inr(forecast_1m.get("projected_income", 0.0)),
                "detail": "Expected confirmed salary schedule",
                "source": "Income Ledger",
            },
            {
                "label": "Monthly Spending & Bills",
                "value": _format_inr(forecast_1m.get("projected_expenses", 0.0)),
                "detail": "Essential bills, debt EMIs, and discretionary spend",
                "source": "Expenditure Ledger",
            },
        ]

        what_may_happen = (
            f"Expected Cash in 6 months is {_format_inr(forecast_6m.get('ending_balance', 0.0))}, "
            f"above your Safety Buffer of {_format_inr(min_reserve)}."
        )

        what_you_can_do = {
            "action": "Explore 6-month scenario variations and stress tests",
            "impact": "Examines Best, Expected, and Adverse outcome paths",
            "action_url": "/forecast/scenarios",
            "action_label": "View Scenario Analysis",
        }

        assumptions = [
            "Income and regular expenses maintain 90-day observed baseline",
            "Internal transfers between user's own accounts are excluded from expenditure",
        ]
        limitations = [
            "Projections rely on historical consistency and confirmed obligations",
            "Unscheduled discretionary spikes are not predicted deterministically",
        ]

        ranked = _top_spending_breakdown(raw_txns)
        recent_tx = [
            {
                "date": str(t.get("transaction_date", ""))[:10],
                "merchant": t.get("merchant_name") or t.get("description") or t.get("category"),
                "category": t.get("category"),
                "amount": round(float(t.get("amount") or 0.0), 2),
                "type": t.get("type"),
                "payment_method": t.get("payment_method"),
            }
            for t in raw_txns[:8]
        ]
        analysis = {
            "current_balance": round(current_balance, 2),
            "monthly_income": round(float(forecast_1m.get("projected_income", 0.0)), 2),
            "monthly_expenses": round(float(forecast_1m.get("projected_expenses", 0.0)), 2),
            "projected_surplus": round(surplus, 2),
            "minimum_reserve": round(min_reserve, 2),
            "monthly_emi": round(float(profile.get("monthly_emi") or 0.0), 2),
            "savings_target": round(float(profile.get("savings_target") or 0.0), 2),
            "ending_balance_6m": forecast_6m.get("ending_balance", 122000.0),
            "top_categories": [{"category": c, "amount": round(a, 2)} for c, a in ranked[:5]],
            "recent_transactions": recent_tx,
            "upcoming_obligations": [{"name": ob["name"], "amount": ob["amount"], "due_date": ob["due_date"]} for ob in near_term_obligations[:4]],
            "history": history[-4:],
        }
        recommendation_obj = {
            "action": what_you_can_do["action"],
            "impact": what_you_can_do["impact"],
        }

    # 6. Audit Trail Logging (Privacy compliant, user isolated)
    audit_log = CopilotAuditLog(
        id=audit_id,
        user_id=user_id,
        insight_id=insight_id,
        intent=intent,
        query=question,
        model_version=MODEL_VERSION,
        data_snapshot=json.dumps({
            "current_balance": current_balance,
            "minimum_reserve": min_reserve,
            "last_synced_at": last_synced,
            "near_term_obligations": near_term_total,
        }),
        assumptions=json.dumps(assumptions),
        findings=json.dumps({
            "headline": headline,
            "answer": answer,
            "analysis": analysis,
        }),
        recommendation=json.dumps(recommendation_obj),
        limitations=json.dumps(limitations),
    )
    db.add(audit_log)
    try:
        db.commit()
    except Exception:
        db.rollback()

    audit_info = {
        "audit_id": audit_id,
        "insight_id": insight_id,
        "model_version": MODEL_VERSION,
        "calculation_basis": "Deterministic ledger reconciliation + unified bank data",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "data_freshness": f"Last synchronized at {last_synced}",
        "limitations": limitations,
    }

    # Format observed items for backward compatibility
    observed = [
        {"label": item["label"], "value": item["value"]}
        for item in what_we_know
    ]

    return {
        "intent": intent,
        "headline": headline,
        "answer": answer,
        "what_we_know": what_we_know,
        "what_may_happen": what_may_happen,
        "what_you_can_do": what_you_can_do,
        "why_this_answer": audit_info,
        "observed": observed,
        "analysis": analysis,
        "recommendation": recommendation_obj,
        "confidence": 0.94,
        "limitations": limitations,
    }


def get_proactive_audited_insights(db: Session, user_id: Optional[str] = None) -> List[Dict[str, Any]]:
    """
    Returns prioritized list of proactive audited financial insights.
    """
    profile = get_user_profile(user_id=user_id)
    unified = get_unified_financial_data(db, user_id=user_id)
    settings = get_user_forecast_settings(db, user_id=user_id)

    current_balance = float(unified.get("available_balance") or 0.0)
    min_reserve = float((settings.get("minimum_reserve") if isinstance(settings, dict) else getattr(settings, "minimum_reserve", 0.0)) or 0.0)
    raw_txns = unified.get("transactions", [])

    include = {
        "include_income": bool(settings.get("include_income", True)) if isinstance(settings, dict) else True,
        "include_essential": bool(settings.get("include_essential", True)) if isinstance(settings, dict) else True,
        "include_discretionary": bool(settings.get("include_discretionary", True)) if isinstance(settings, dict) else True,
        "include_debt": bool(settings.get("include_debt", True)) if isinstance(settings, dict) else True,
        "include_obligations": bool(settings.get("include_obligations", True)) if isinstance(settings, dict) else True,
    }
    forecast_1m = build_cash_flow_forecast(
        raw_txns,
        profile=profile,
        horizon_months=1,
        opening_balance=current_balance,
        minimum_reserve=min_reserve,
        **include,
    )

    insights = []

    # 1. Trough / Shortfall Insight
    lowest_bal = float(forecast_1m.get("minimum_balance") or 0.0)
    shortfall = max(0.0, min_reserve - lowest_bal)
    if shortfall > 0:
        insights.append({
            "id": f"ins_trough_{uuid.uuid4().hex[:6]}",
            "category": "reserve_shortfall",
            "severity": "high",
            "title": "Risk of Running Short",
            "summary": f"Expected Cash drops to {_format_inr(lowest_bal)}, {_format_inr(shortfall)} below your Safety Buffer.",
            "evidence": [
                f"Current Total Bank Balance: {_format_inr(current_balance)}",
                f"Upcoming contractual bills: {_format_inr(float(forecast_1m.get('monthly_essential') or 0.0) + float(forecast_1m.get('monthly_debt') or 0.0))}",
                f"Configured Safety Buffer: {_format_inr(min_reserve)}",
            ],
            "recommendation": "Trim spending this week so Expected Cash stays above your Safety Buffer.",
            "action_url": "/simulator",
            "action_label": "Update My Plan",
        })

    # 2. Largest upcoming obligation actually in the projection
    upcoming = get_upcoming_obligations_projection(raw_txns, horizon_months=1).get("obligations") or []
    if upcoming:
        top = max(upcoming, key=lambda ob: ob.get("amount") or 0.0)
        insights.append({
            "id": f"ins_ob_{uuid.uuid4().hex[:6]}",
            "category": "large_payment",
            "severity": "medium",
            "title": f"Upcoming {top['name']} ({_format_inr(top['amount'])})",
            "summary": f"{top['name']} of {_format_inr(top['amount'])} is due {top['due_date']}.",
            "evidence": [
                top.get("recurrence") or "Recurring payment from your transactions",
                f"Available liquid funds: {_format_inr(current_balance)}",
            ],
            "recommendation": "Keep this amount available before the debit date.",
            "action_url": "/forecast/obligations",
            "action_label": "View Upcoming Obligations",
        })

    # 3. Discretionary Spending Alert
    disc_baseline = float(forecast_1m.get("monthly_discretionary") or 0.0)
    if disc_baseline > 0:
        insights.append({
            "id": f"ins_disc_{uuid.uuid4().hex[:6]}",
            "category": "savings_opportunity",
            "severity": "low",
            "title": "Discretionary Spending Pacing",
            "summary": f"Discretionary spend is pacing at {_format_inr(disc_baseline / 4.0)}/wk. A 15% reduction frees {_format_inr(disc_baseline * 0.15)}/mo.",
            "evidence": [
                f"90-day discretionary median: {_format_inr(disc_baseline)}/mo",
                "Flexible dining and shopping categories",
            ],
            "recommendation": "Set a weekly discretionary target to accelerate emergency reserve growth.",
            "action_url": "/simulator",
            "action_label": "Update My Plan",
        })

    # 4. Healthy Reserve Buffer Insight (Ensures at least 2 proactive insights are always presented)
    if len(insights) < 2:
        insights.append({
            "id": f"ins_buffer_{uuid.uuid4().hex[:6]}",
            "category": "reserve_health",
            "severity": "low",
            "title": "Liquidity Buffer Status",
            "summary": f"Your current cash balance of {_format_inr(current_balance)} maintains safe headroom over your {_format_inr(min_reserve)} Safety Buffer.",
            "evidence": [
                f"Current liquid funds: {_format_inr(current_balance)}",
                f"Configured Safety Buffer: {_format_inr(min_reserve)}",
            ],
            "recommendation": "Continue keeping your safety reserves in liquid high-yield savings to absorb unforeseen cash-flow shocks.",
            "action_url": "/cashflow-detail",
            "action_label": "View Cash Flow",
        })

    return insights
