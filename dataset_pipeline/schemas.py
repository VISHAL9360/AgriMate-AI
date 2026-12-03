"""Pydantic v2 schemas for AgriMate datasets, taxonomies, annotations, and reports."""
from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator


ConditionCategory = Literal[
    "fungal_disease",
    "bacterial_disease",
    "viral_disease",
    "oomycete_disease",
    "nematode_disease",
    "phytoplasma_disease",
    "pest_damage",
    "nutrient_deficiency",
    "abiotic_stress",
    "healthy",
    "unknown",
]

VerificationStatus = Literal[
    "pending",
    "suspected",
    "expert_verified",
    "adjudicated",
    "needs_adjudication",
    "rejected",
    "unverified",
]

QualityCategory = Literal["Acceptable", "Needs review", "Unusable"]

CoverageStatus = Literal[
    "Not investigated",
    "Investigated",
    "Data unavailable",
    "Data collected",
    "Needs verification",
    "Ready for baseline training",
    "Ready for advanced training",
    "Requires more field data",
]


class WeatherContext(BaseModel):
    temperature: Optional[float] = None
    humidity: Optional[float] = None
    rainfall: Optional[float] = None


class CropRegistryEntry(BaseModel):
    crop_id: str
    crop_name: str
    scientific_name: str
    category: Literal[
        "cereals_and_millets",
        "pulses_and_legumes",
        "oilseed_crops",
        "commercial_and_fibre_crops",
        "vegetables",
        "plantation_and_spice_crops",
        "fruits_and_horticultural_crops",
    ]
    priority_tier: Literal[1, 2, 3] = 2
    varieties: List[str] = Field(default_factory=list)
    agricultural_regions: List[str] = Field(default_factory=list)
    states: List[str] = Field(default_factory=list)
    districts: List[str] = Field(default_factory=list)
    growing_seasons: List[str] = Field(default_factory=list)
    growth_stages: List[str] = Field(default_factory=list)
    disease_classes: List[str] = Field(default_factory=list)
    pest_classes: List[str] = Field(default_factory=list)
    nutrient_deficiencies: List[str] = Field(default_factory=list)
    abiotic_stress_conditions: List[str] = Field(default_factory=list)
    healthy_condition: str
    unknown_condition: str = "unknown_or_unsupported"
    references: List[str] = Field(default_factory=list)


class PlantHealthConditionEntry(BaseModel):
    condition_id: str
    condition_name: str
    scientific_name: Optional[str] = None
    causal_organism: Optional[str] = None
    condition_category: ConditionCategory
    affected_crop: str
    affected_plant_parts: List[str] = Field(default_factory=list)
    visible_symptoms: List[str] = Field(default_factory=list)
    similar_looking_conditions: List[str] = Field(default_factory=list)
    diagnostic_limitations: List[str] = Field(default_factory=list)
    requires_additional_observations: bool = False

    @field_validator("diagnostic_limitations", mode="before")
    @classmethod
    def _coerce_diagnostic_limitations(cls, value):
        if value is None:
            return []
        if isinstance(value, str):
            return [value] if value.strip() else []
        return list(value)
    relevant_indian_regions: List[str] = Field(default_factory=list)
    relevant_seasons: List[str] = Field(default_factory=list)
    growth_stage_relevance: List[str] = Field(default_factory=list)
    authoritative_references: List[str] = Field(default_factory=list)
    verification_status: Literal["verified_reference", "needs_regional_verification"] = "verified_reference"


class ImageMetadataRecord(BaseModel):
    image_id: str
    file_path: str
    crop: Optional[str] = None
    scientific_crop_name: Optional[str] = None
    variety: Optional[str] = None
    condition_type: Optional[ConditionCategory] = None
    condition: Optional[str] = None
    pathogen: Optional[str] = None
    plant_part: Optional[str] = None
    state: Optional[str] = None
    district: Optional[str] = None
    village_or_area: Optional[str] = None  # Anonymized only; never store exact GPS/PII
    season: Optional[str] = None
    growth_stage: Optional[str] = None
    collection_date: Optional[str] = None
    weather: WeatherContext = Field(default_factory=WeatherContext)
    lighting: Optional[Literal["natural", "cloudy", "shade", "flash", "lab_controlled", "unknown"]] = None
    camera_device: Optional[str] = None
    image_quality: QualityCategory = "Needs review"
    quality_issues: List[str] = Field(default_factory=list)
    verification_status: VerificationStatus = "pending"
    annotator: Optional[str] = None
    source_type: Literal["public_dataset", "field_collection", "expert_verified", "unknown"] = "unknown"
    source_reference: Optional[str] = None
    geographic_origin: Optional[str] = None
    license: Optional[str] = None
    consent_status: Literal["obtained", "pending", "not_applicable_public", "denied"] = "pending"
    dataset_version: str = "1.0.0"

    # Provenance & leakage prevention identifiers
    plant_id: Optional[str] = None
    farm_id: Optional[str] = None
    session_id: Optional[str] = None
    sha256: Optional[str] = None
    dhash: Optional[str] = None
    width: Optional[int] = None
    height: Optional[int] = None
    blur_score: Optional[float] = None
    brightness: Optional[float] = None
    contrast_std: Optional[float] = None
    duplicate_cluster_id: Optional[str] = None

    @field_validator("crop", "condition", "state", "district", mode="before")
    @classmethod
    def _empty_to_none(cls, v):
        if isinstance(v, str) and not v.strip():
            return None
        return v


class ExpertAnnotationEvent(BaseModel):
    annotator_id: str
    timestamp: str
    label: str
    condition_type: ConditionCategory
    confidence: float = Field(ge=0.0, le=1.0)
    evidence_reference: Optional[str] = None


class ExpertAnnotationRecord(BaseModel):
    image_id: str
    annotator_id: str
    timestamp: str
    label: str
    condition_type: ConditionCategory
    confidence: float = Field(ge=0.0, le=1.0)
    evidence_reference: Optional[str] = None
    reviewer_status: Literal["pending", "approved", "rejected", "needs_adjudication"] = "pending"
    reviewer_comments: Optional[str] = None
    version: int = 1
    history: List[ExpertAnnotationEvent] = Field(default_factory=list)


class PublicDatasetInventoryEntry(BaseModel):
    dataset_name: str
    source: str
    download_location: str
    license: str
    number_of_images: str
    crop_coverage: List[str]
    disease_coverage: str
    geographic_origin: str
    is_indian_field_data: bool
    image_quality: str
    annotation_quality: str
    known_limitations: List[str]
    duplicate_risk: Literal["Low", "Medium", "High"]
    training_suitability: str
    external_validation_suitability: str
    local_status: Literal["not_downloaded", "downloaded", "unavailable"] = "not_downloaded"


class CoverageMatrixRow(BaseModel):
    crop: str
    scientific_name: str
    disease_or_condition: str
    condition_type: str
    indian_region_relevance: str
    available_image_count: int = 0
    verified_image_count: int = 0
    geographic_diversity: str
    season_diversity: str
    variety_coverage: str
    annotation_quality: str
    dataset_source: str
    training_readiness: CoverageStatus
    known_limitations: str
