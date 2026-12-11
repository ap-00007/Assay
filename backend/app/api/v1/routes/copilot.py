from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.copilot_audit import CopilotAuditLog
from app.providers.llm.copilot_explainer import CopilotExplainer
from app.schemas.financial_health import (
    CopilotInsightItem,
    CopilotQueryRequest,
    CopilotQueryResponse,
)
from app.services.ai_settings import get_ai_preference
from app.services.financial_intelligence.copilot_engine import (
    execute_audited_copilot_query,
    get_proactive_audited_insights,
)

router = APIRouter(prefix="/copilot", tags=["copilot"])


@router.post("/query", response_model=CopilotQueryResponse)
async def query_copilot(
    request: CopilotQueryRequest,
    db: Session = Depends(get_db),
):
    """
    Copilot query endpoint.
    Retrieves authorized financial facts, computes deterministic metrics,
    then phrases the answer with the model selected in Settings.
    """
    if not request.question or not request.question.strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Question must not be empty.",
        )

    result = execute_audited_copilot_query(
        question=request.question,
        db=db,
        user_id=request.user_id,
        context=request.context,
    )
    preference = get_ai_preference(db, user_id=request.user_id)
    if result.get("intent") in {"out_of_scope", "affordability_clarification", "account_help"}:
        result["provider"] = "deterministic"
        result["model_mode"] = preference["mode"]
        result["model_label"] = "Assay Guardrail"
        return CopilotQueryResponse(**result)

    explainer = CopilotExplainer()
    if result.get("intent") in {"open_financial", "general_inquiry"} and explainer.groq_provider.is_configured:
        facts_json = result.get("analysis") or {}
        sys_prompt = (
            "You are Assay, an Indian personal finance copilot. Answer the user's question directly, naturally, and concisely (3-4 sentences max).\n"
            "RULES:\n"
            "1. For the user's own money (balance, income, spending, surplus, EMI, safety buffer), ONLY use the exact INR numbers from VERIFIED USER LEDGER JSON.\n"
            "2. If the user asks about assets without a price (like gold, silver, car, flat, property, loan), state typical indicative Indian market prices/rates clearly as approximate benchmarks (e.g., gold ~₹75,000–₹80,000 per 10g, silver ~₹90,000–₹95,000 per kg; note you don't have a live spot feed) and evaluate whether they can afford it or how much they can allocate safely above their Safety Buffer.\n"
            "3. If the query is non-financial or asks for jokes/poems/unrelated trivia, politely decline and state your personal finance scope."
        )
        usr_prompt = (
            f"User Question: {request.question}\n\n"
            f"VERIFIED USER LEDGER JSON:\n{facts_json}\n"
        )
        cloud_answer = await explainer.groq_provider.generate_grounded(sys_prompt, usr_prompt)
        if cloud_answer:
            result["answer"] = cloud_answer
            result["provider"] = "groq"
            result["model_mode"] = "cloud"
            result["model_label"] = f"Cloud · {explainer.groq_provider.model_id}"
            return CopilotQueryResponse(**result)

    selected_mode = preference["mode"]
    # Auto-route complex queries to Groq Cloud when configured; keep simple queries on Local SLM
    is_complex_query = (
        result.get("intent") in {"general_knowledge", "spending_spike", "savings_opportunity", "reserve_shortfall", "obligations", "merchant_spend"}
        or len(request.question.strip()) > 60
    )
    if selected_mode in {"local", "hybrid"} and is_complex_query and explainer.groq_provider.is_configured:
        effective_mode = "cloud"
    else:
        effective_mode = selected_mode

    phrased = await explainer.phrase_verified_answer(
        question=request.question,
        draft_answer=result["answer"],
        facts={
            "headline": result.get("headline"),
            "analysis": result.get("analysis") or {},
            "what_we_know": result.get("what_we_know") or [],
        },
        mode=effective_mode,
    )
    result["answer"] = phrased["answer"]
    result["provider"] = phrased["provider"]
    result["model_mode"] = effective_mode
    result["model_label"] = phrased["model_label"]
    return CopilotQueryResponse(**result)


@router.get("/insights", response_model=List[CopilotInsightItem])
def get_copilot_insights(
    user_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """
    Retrieve prioritized, proactive audited financial insights for the authenticated user.
    """
    return get_proactive_audited_insights(db=db, user_id=user_id)


@router.get("/audit/{audit_id}")
def get_copilot_audit_record(
    audit_id: str,
    db: Session = Depends(get_db),
):
    """
    Retrieve audit verification record for a specific insight or recommendation.
    """
    record = db.query(CopilotAuditLog).filter(CopilotAuditLog.id == audit_id).first()
    if not record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Audit record '{audit_id}' not found.",
        )
    return {
        "id": record.id,
        "insight_id": record.insight_id,
        "intent": record.intent,
        "query": record.query,
        "model_version": record.model_version,
        "data_snapshot": record.data_snapshot,
        "assumptions": record.assumptions,
        "findings": record.findings,
        "recommendation": record.recommendation,
        "limitations": record.limitations,
        "created_at": record.created_at.isoformat() if record.created_at else None,
    }

