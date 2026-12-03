"""Unified Pydantic v2 API contracts across all AgriMate FastAPI prediction endpoints."""
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: str
    service: str = "agrimate-fastapi-ml"
    version: str = "1.0.0"
    environment: str
    api_key_configured: bool
    device: str
    models_loaded: Dict[str, Any]
    telemetry_summary: Dict[str, Any]


class StandardPredictionResponse(BaseModel):
    """Consistent contract returned across /predict/crop, /predict/disease, /predict/complete, /predict/severity."""
    request_id: str
    status: str
    prediction_status: str
    crop: Optional[str] = None
    crop_confidence: Optional[float] = None
    condition_type: Optional[str] = None
    predicted_condition: Optional[str] = None
    confidence: Optional[float] = None
    top3: List[Dict[str, Any]] = Field(default_factory=list)
    evidence_tier: Optional[str] = None
    image_quality: str
    quality_details: Dict[str, Any] = Field(default_factory=dict)
    severity: Optional[str] = None
    severity_status: str = "Severity unavailable"
    affected_area_pct: Optional[float] = None
    localization_status: str = "Localization unavailable"
    expert_review_required: bool = True
    supported_class_status: str = "unknown"
    model_version: str
    dataset_version: str
    latency_ms: float
    limitations: List[str] = Field(default_factory=list)
    error: Optional[str] = None


class SeasonalRiskRequest(BaseModel):
    crop: str = Field(min_length=1, max_length=80)
    state: str = Field(default="Tamil Nadu", max_length=80)
    district: Optional[str] = Field(default=None, max_length=80)
    month: Optional[int] = Field(default=None, ge=1, le=12)
    season: Optional[str] = Field(default=None, max_length=60)
    growth_stage: Optional[str] = Field(default=None, max_length=60)
    temperature: Optional[float] = None
    humidity: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    rainfall: Optional[float] = Field(default=None, ge=0.0)
    disease: Optional[str] = Field(default=None, max_length=120)
    weather_source: str = Field(default="unspecified", max_length=80)
    weather_observed_at: Optional[str] = Field(default=None, max_length=64)
