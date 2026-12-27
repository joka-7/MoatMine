from datetime import datetime
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.market.fx import BASE_CURRENCY, CURRENCIES


class _Sym(BaseModel):
    @field_validator("symbol", check_fields=False)
    @classmethod
    def _upper(cls, v: str | None) -> str | None:
        return v.strip().upper() if v else v


class _Account(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    broker: str = Field("manual", max_length=60)  # "paper" makes it a practice account (a separate book)
    currency: str = Field(BASE_CURRENCY, max_length=3)
    cash: float = 0.0

    @field_validator("broker")
    @classmethod
    def _normalise_broker(cls, v: str) -> str:
        # "Paper" or " paper" must not silently become a real-money account
        return v.strip().lower() or "manual"


class AccountIn(_Account):
    @field_validator("currency")
    @classmethod
    def _supported_currency(cls, v: str) -> str:
        code = v.strip().upper()
        if code not in CURRENCIES:
            raise ValueError(f"currency must be one of {', '.join(CURRENCIES)}")
        return code


class AccountOut(_Account):
    model_config = ConfigDict(from_attributes=True)
    id: int


class HoldingIn(_Sym):
    account_id: int
    symbol: str = Field(min_length=1, max_length=16)
    quantity: float = Field(gt=0)
    avg_cost: float = Field(ge=0)
    opened_at: datetime | None = None


class HoldingUpdate(BaseModel):
    quantity: float | None = Field(default=None, gt=0)
    avg_cost: float | None = Field(default=None, ge=0)
    opened_at: datetime | None = None


class WatchIn(_Sym):
    symbol: str = Field(min_length=1, max_length=16)
    note: str = Field("", max_length=500)
    alert_above: float | None = None
    alert_below: float | None = None


class WatchOut(WatchIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class WatchListIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=60)


class WatchListOut(WatchListIn):
    id: int
    symbols: list[str]


class NoteIn(BaseModel):
    kind: Literal["note", "news", "thesis", "link"] = "note"
    title: str = Field(min_length=1, max_length=200)
    body: str = Field("", max_length=20_000)
    url: str = Field("", max_length=1_000)


class NoteOut(NoteIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    symbol: str
    created_at: datetime


class TargetIn(_Sym):
    name: str = Field(min_length=1, max_length=120)
    symbol: str | None = Field(None, max_length=16)
    profit_target: float | None = None
    profit_min: float | None = None
    profit_max: float | None = None
    amount_target: float | None = None
    amount_min: float | None = None
    amount_max: float | None = None
    period_target_days: int | None = None
    period_min_days: int | None = None
    period_max_days: int | None = None
    intent: Literal["growth", "income", "speculation", "hedge", "retirement", "custom"] = "growth"
    intent_note: str = Field("", max_length=500)
    risk_target: float | None = None
    risk_min: float | None = None
    risk_max: float | None = None

    @model_validator(mode="after")
    def _min_le_max(self) -> Self:
        for dim, lo, hi in [
            ("profit", self.profit_min, self.profit_max),
            ("amount", self.amount_min, self.amount_max),
            ("period", self.period_min_days, self.period_max_days),
            ("risk", self.risk_min, self.risk_max),
        ]:
            if lo is not None and hi is not None and lo > hi:
                raise ValueError(f"{dim}: min must be <= max")
        return self


class TargetOut(TargetIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class AlertOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    source: str
    symbol: str | None
    message: str
    read: bool
    created_at: datetime


class ChatMessage(BaseModel):
    # no "system": the server owns the system prompt (it carries the user's risk rules)
    role: Literal["user", "assistant"]
    content: str = Field(max_length=20_000)


class ChatIn(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=100)
    # "auto" lets ModelDispatcher route; a vendor id (anthropic|openai|gemini|groq) pins one;
    # "external" uses only the user's external agent endpoint
    model: str = "auto"
    symbol: str | None = None  # optional page context
    language: Literal["en", "he"] = "en"  # the app's display language; the agent answers in it


# ---- response shapes for routes whose bodies are built as dicts (also the source of web/src/lib/api-schema.ts) ----

Verdict = Literal["pass", "warn", "block"]
Grade = Literal["A", "B", "C", "D", "F"]


class FxOut(BaseModel):
    as_of: str
    source: str
    rates: dict[str, float]


class FxDayOut(BaseModel):
    as_of: str
    rates: dict[str, float]


class FxHistoryOut(BaseModel):
    source: str
    days: list[FxDayOut]


class QuoteOut(BaseModel):
    symbol: str
    price: float
    change: float
    change_pct: float
    prev_close: float
    ts: int


class CandleOut(BaseModel):
    t: int
    o: float
    h: float
    l: float  # noqa: E741
    c: float
    v: float


class RatiosOut(BaseModel):
    fundamental: dict[str, float | None]
    price: dict[str, float | None]
    data_source: str


class ModelChoiceOut(BaseModel):
    id: str
    label: str
    available: bool


class ChatOut(BaseModel):
    model: str
    content: str
    tools_used: list[str]


class SafetyFlagOut(BaseModel):
    code: str
    severity: Literal["high", "medium"]
    message: str


class CheckItemOut(BaseModel):
    rule: str
    status: Literal["pass", "warn", "fail"]
    message: str


class CheckSafetyOut(BaseModel):
    score: float | None
    grade: Grade | None
    flags: list[SafetyFlagOut]


class CheckResultOut(BaseModel):
    symbol: str
    amount: float
    price: float | None = None
    # None on plans saved before checks recorded which book they were sized against
    mode: Literal["real", "paper"] | None = None
    verdict: Verdict
    risky: bool
    requires_note: bool
    cooling_off_hours: int
    checks: list[CheckItemOut]
    safety: CheckSafetyOut


class PlanOut(BaseModel):
    id: int
    account_id: int
    symbol: str
    quantity: float
    price: float
    amount: float
    note: str
    verdict: Verdict
    status: Literal["blocked", "cooling_off", "ready", "executing", "executed", "cancelled"]
    available_at: str
    created_at: str
    check: CheckResultOut
    executed_holding_id: int | None
