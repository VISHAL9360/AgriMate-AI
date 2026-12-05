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
    gpu_name: Optional[str] = None
    models_ready: bool = False
    active_backend: Optional[str] = None
    models_loaded: Dict[str, Any]
    telemetry_summary: Dict[str, Any]
    error: Optional[str] = None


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
    calibrated: bool = False
    gradcam_overlay: Optional[str] = None
    gradcam_available: bool = False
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


class CropRecommendRequest(BaseModel):
    nitrogen: float = Field(ge=0.0, le=500.0)
    phosphorus: float = Field(ge=0.0, le=500.0)
    potassium: float = Field(ge=0.0, le=500.0)
    temperature: float = Field(ge=-15.0, le=60.0)
    humidity: float = Field(ge=0.0, le=100.0)
    ph: float = Field(ge=0.0, le=14.0)
    rainfall: float = Field(ge=0.0, le=5000.0)
    soil_type: Optional[str] = Field(default=None, max_length=60)
    season: Optional[str] = Field(default=None, max_length=40)
    top_k: int = Field(default=3, ge=1, le=10)


class FertilizerRecommendRequest(BaseModel):
    temperature: float = Field(ge=-15.0, le=60.0)
    humidity: float = Field(ge=0.0, le=100.0)
    moisture: float = Field(ge=0.0, le=100.0)
    soil_type: str = Field(min_length=1, max_length=60)
    crop_type: str = Field(min_length=1, max_length=60)
    nitrogen: float = Field(ge=0.0, le=500.0)
    potassium: float = Field(ge=0.0, le=500.0)
    phosphorus: float = Field(ge=0.0, le=500.0)
    top_k: int = Field(default=3, ge=1, le=10)


class YieldPredictRequest(BaseModel):
    crop: str = Field(min_length=1, max_length=80)
    season: str = Field(default="Kharif", min_length=1, max_length=60)
    state: str = Field(default="Tamil Nadu", min_length=1, max_length=80)
    crop_year: int = Field(default=2024, ge=1960, le=2050)
    area: float = Field(default=1.0, gt=0.0, le=10_000_000.0)
    production: Optional[float] = Field(default=None, ge=0.0, le=100_000_000.0)
    annual_rainfall: Optional[float] = Field(default=None, ge=0.0, le=10000.0)
    fertilizer: Optional[float] = Field(default=None, ge=0.0, le=100_000_000.0)
    pesticide: Optional[float] = Field(default=None, ge=0.0, le=100_000_000.0)
