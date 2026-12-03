"""Separate environmental seasonal disease-risk engine & tabular ML benchmark (LogReg/RF/XGBoost/LightGBM)."""
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss, f1_score, roc_auc_score
from sklearn.model_selection import GroupKFold

try:
    from xgboost import XGBClassifier

    XGB_AVAILABLE = True
except ImportError:  # pragma: no cover
    XGBClassifier = None
    XGB_AVAILABLE = False

try:
    from lightgbm import LGBMClassifier

    LGBM_AVAILABLE = True
except ImportError:  # pragma: no cover
    LGBMClassifier = None
    LGBM_AVAILABLE = False


AGRONOMIC_RISK_PROFILES = [
    {
        "crop": "Rice",
        "disease": "Rice Blast (Magnaporthe oryzae)",
        "seasons": ["Kharif", "Tamil Nadu Samba", "Tamil Nadu Thaladi"],
        "peak_months": {8, 9, 10, 11, 12, 1},
        "temp_band": (20.0, 30.0),
        "min_humidity": 78.0,
        "min_rainfall_mm": 5.0,
        "reference": "ICAR-IIRR & TNAU Rice Protection Calendar",
    },
    {
        "crop": "Rice",
        "disease": "Bacterial Leaf Blight (Xanthomonas oryzae)",
        "seasons": ["Kharif", "Tamil Nadu Kuruvai", "Tamil Nadu Samba"],
        "peak_months": {7, 8, 9, 10, 11},
        "temp_band": (25.0, 34.0),
        "min_humidity": 75.0,
        "min_rainfall_mm": 10.0,
        "reference": "ICAR-IIRR BLB Advisory",
    },
    {
        "crop": "Tomato",
        "disease": "Early Blight (Alternaria solani)",
        "seasons": ["Kharif", "Rabi"],
        "peak_months": {6, 7, 8, 9, 10, 11, 12},
        "temp_band": (22.0, 31.0),
        "min_humidity": 70.0,
        "min_rainfall_mm": 2.0,
        "reference": "ICAR-IIHR Tomato Pathology",
    },
    {
        "crop": "Tomato",
        "disease": "Late Blight (Phytophthora infestans)",
        "seasons": ["Rabi", "Winter"],
        "peak_months": {11, 12, 1, 2},
        "temp_band": (12.0, 23.0),
        "min_humidity": 82.0,
        "min_rainfall_mm": 3.0,
        "reference": "ICAR-CPRI / IIHR Advisory",
    },
    {
        "crop": "Chilli",
        "disease": "Chilli Anthracnose / Dieback (Colletotrichum spp.)",
        "seasons": ["Kharif", "Post-Monsoon"],
        "peak_months": {8, 9, 10, 11},
        "temp_band": (24.0, 32.0),
        "min_humidity": 78.0,
        "min_rainfall_mm": 5.0,
        "reference": "ICAR-IIVR & TNAU Chilli Guide",
    },
    {
        "crop": "Cotton",
        "disease": "Cotton Leaf Curl & Whitefly Complex",
        "seasons": ["Kharif"],
        "peak_months": {7, 8, 9, 10},
        "temp_band": (27.0, 38.0),
        "min_humidity": 55.0,
        "min_rainfall_mm": 0.0,
        "reference": "ICAR-CICR North/Central Zone Advisory",
    },
    {
        "crop": "Groundnut",
        "disease": "Tikka Leaf Spot (Cercospora spp.)",
        "seasons": ["Kharif", "Rabi"],
        "peak_months": {7, 8, 9, 10},
        "temp_band": (24.0, 31.0),
        "min_humidity": 75.0,
        "min_rainfall_mm": 5.0,
        "reference": "ICAR-DGR Junagadh Guide",
    },
]


def _resolve_indian_season(month: int, state: str) -> str:
    st = (state or "").strip().lower()
    if "tamil nadu" in st:
        if month in {6, 7, 8}:
            return "Tamil Nadu Kuruvai"
        if month in {8, 9, 10, 11, 12, 1}:
            return "Tamil Nadu Samba"
        if month in {9, 10, 11, 12, 1, 2}:
            return "Tamil Nadu Thaladi"
    if month in {6, 7, 8, 9, 10}:
        return "Kharif"
    if month in {11, 12, 1, 2, 3}:
        return "Rabi"
    return "Zaid"


def _validate_weather_inputs(
    temperature: Optional[float],
    humidity: Optional[float],
    rainfall: Optional[float],
    weather_observed_at: Optional[str],
    max_weather_age_hours: float,
) -> Dict[str, Any]:
    issues: List[str] = []
    if temperature is not None and not (-15.0 <= float(temperature) <= 60.0):
        issues.append(f"Temperature {temperature}°C outside valid physical range [-15, 60]°C.")
    if humidity is not None and not (0.0 <= float(humidity) <= 100.0):
        issues.append(f"Humidity {humidity}% outside valid range [0, 100]%.")
    if rainfall is not None and float(rainfall) < 0.0:
        issues.append(f"Rainfall {rainfall} mm cannot be negative.")

    weather_stale = False
    age_hours = None
    if weather_observed_at:
        try:
            obs_dt = datetime.fromisoformat(weather_observed_at.replace("Z", "+00:00"))
            if obs_dt.tzinfo is None:
                obs_dt = obs_dt.replace(tzinfo=timezone.utc)
            age_hours = round((datetime.now(timezone.utc) - obs_dt).total_seconds() / 3600.0, 2)
            weather_stale = age_hours > max_weather_age_hours
        except ValueError:
            issues.append(f"Invalid weather_observed_at ISO timestamp: '{weather_observed_at}'.")

    return {
        "valid": len(issues) == 0,
        "issues": issues,
        "weather_stale": weather_stale,
        "weather_age_hours": age_hours,
    }


def predict_seasonal_environmental_risk(
    crop: str,
    state: str,
    month: Optional[int] = None,
    season: Optional[str] = None,
    growth_stage: Optional[str] = None,
    temperature: Optional[float] = None,
    humidity: Optional[float] = None,
    rainfall: Optional[float] = None,
    district: Optional[str] = None,
    disease: Optional[str] = None,
    weather_source: str = "unspecified",
    weather_observed_at: Optional[str] = None,
    max_weather_age_hours: float = 12.0,
    model_version: str = "agronomic-calendar-rules-v1.1",
) -> Dict[str, Any]:
    """Estimate rule-based environmental disease suitability cleanly separate from infection diagnosis."""
    now_m = int(month) if month is not None else datetime.now(timezone.utc).month
    if not (1 <= now_m <= 12):
        raise ValueError(f"Month must be 1..12; got {now_m}")
    eff_season = season or _resolve_indian_season(now_m, state)
    loc_str = ", ".join(p for p in (district, state) if p)

    w_check = _validate_weather_inputs(temperature, humidity, rainfall, weather_observed_at, max_weather_age_hours)
    if not w_check["valid"]:
        return {
            "crop": crop,
            "state": state,
            "district": district,
            "season": eff_season,
            "disease": disease,
            "location": loc_str,
            "prediction_period": f"Month {now_m} ({eff_season})",
            "prediction_mode": "rule_based_environmental_suitability",
            "historical_outbreak_model_trained": False,
            "risk_category": "Insufficient data",
            "risk_score": None,
            "contributing_factors": w_check["issues"],
            "weather_source": weather_source,
            "weather_observed_at": weather_observed_at,
            "weather_stale": True,
            "data_freshness": "invalid_weather_inputs",
            "model_version": model_version,
            "data_limitations": [
                "Invalid weather measurements rejected.",
                "Environmental risk reflects weather suitability only, NOT confirmed infection.",
            ],
        }

    if temperature is None or humidity is None:
        return {
            "crop": crop,
            "state": state,
            "district": district,
            "season": eff_season,
            "disease": disease,
            "location": loc_str,
            "prediction_period": f"Month {now_m} ({eff_season})",
            "prediction_mode": "rule_based_environmental_suitability",
            "historical_outbreak_model_trained": False,
            "risk_category": "Insufficient data",
            "risk_score": None,
            "contributing_factors": ["Missing live temperature or relative humidity telemetry."],
            "weather_source": weather_source,
            "weather_observed_at": weather_observed_at,
            "weather_stale": True,
            "data_freshness": "incomplete_weather_inputs",
            "model_version": model_version,
            "data_limitations": [
                "Live weather measurements unavailable; cannot compute environmental disease pressure.",
                "Environmental risk reflects weather suitability only, NOT confirmed infection.",
            ],
        }

    crop_low = (crop or "").strip().lower()
    candidates = [
        p for p in AGRONOMIC_RISK_PROFILES
        if p["crop"].lower() in crop_low or crop_low in p["crop"].lower()
    ]
    if disease:
        filtered = [p for p in candidates if disease.lower() in p["disease"].lower()]
        if filtered:
            candidates = filtered

    if not candidates:
        return {
            "crop": crop,
            "state": state,
            "district": district,
            "season": eff_season,
            "disease": disease,
            "location": loc_str,
            "prediction_period": f"Month {now_m} ({eff_season})",
            "prediction_mode": "rule_based_environmental_suitability",
            "historical_outbreak_model_trained": False,
            "risk_category": "Insufficient data",
            "risk_score": None,
            "contributing_factors": [f"No verified agronomic thermal/humidity profile calibrated yet for crop '{crop}'."],
            "weather_source": weather_source,
            "weather_observed_at": weather_observed_at,
            "weather_stale": w_check["weather_stale"],
            "data_freshness": "stale_weather_observations" if w_check["weather_stale"] else "current_weather_inputs",
            "model_version": model_version,
            "data_limitations": [
                "No regional historical disease incidence series locally available.",
                "Environmental risk reflects weather suitability only, NOT confirmed infection.",
            ],
        }

    assessed = []
    for prof in candidates:
        score = 0.0
        factors: List[str] = []
        tmin, tmax = prof["temp_band"]
        if tmin <= float(temperature) <= tmax:
            score += 0.35
            factors.append(f"Temperature {temperature}°C within favorable [{tmin}–{tmax}°C] window.")
        if float(humidity) >= prof["min_humidity"]:
            score += 0.35
            factors.append(f"Relative humidity {humidity}% >= {prof['min_humidity']}% threshold.")
        if rainfall is not None and float(rainfall) >= prof["min_rainfall_mm"]:
            score += 0.15
            factors.append(f"Rainfall {rainfall} mm supports spore splash / leaf wetness.")
        if now_m in prof["peak_months"] or eff_season in prof["seasons"]:
            score += 0.15
            factors.append(f"Active Indian calendar window ({eff_season}, month {now_m}).")

        score = round(min(1.0, score), 3)
        cat = "High" if score >= 0.70 else "Moderate" if score >= 0.40 else "Low"
        assessed.append(
            {
                "disease": prof["disease"],
                "risk_category": cat,
                "risk_score": score,
                "contributing_factors": factors,
                "reference": prof["reference"],
            }
        )

    top = max(assessed, key=lambda x: x["risk_score"])
    stale_warn = (
        [f"Weather observations are stale ({w_check['weather_age_hours']}h old > {max_weather_age_hours}h limit)."]
        if w_check["weather_stale"]
        else []
    )
    return {
        "crop": crop,
        "state": state,
        "district": district,
        "season": eff_season,
        "disease": top["disease"],
        "location": loc_str,
        "growth_stage": growth_stage,
        "prediction_period": f"Month {now_m} ({eff_season})",
        "prediction_mode": "rule_based_environmental_suitability",
        "historical_outbreak_model_trained": False,
        "risk_category": top["risk_category"],
        "risk_score": top["risk_score"],
        "contributing_factors": top["contributing_factors"] or ["Weather parameters currently outside primary outbreak window."],
        "all_evaluated_diseases": assessed,
        "weather_source": weather_source,
        "weather_observed_at": weather_observed_at,
        "weather_age_hours": w_check["weather_age_hours"],
        "weather_stale": w_check["weather_stale"],
        "data_freshness": "stale_weather_observations" if w_check["weather_stale"] else "current_weather_inputs",
        "model_version": model_version,
        "data_limitations": stale_warn + [
            "Derived from verified ICAR/TNAU agro-meteorological rules; NOT a trained historical outbreak model.",
            "High environmental risk indicates favorable disease weather, NOT confirmed field infection.",
        ],
    }


def benchmark_tabular_risk_models(
    df: pd.DataFrame,
    feature_cols: List[str],
    target_col: str = "outbreak",
    group_col: str = "region_season_id",
) -> Dict[str, Any]:
    """Compare LogReg, RandomForest, XGBoost, and LightGBM using grouped cross-validation on real logs."""
    if len(df) < 12 or df[target_col].nunique() < 2 or df[group_col].nunique() < 3:
        return {"status": "insufficient_historical_observations", "rows": int(len(df))}

    X = df[feature_cols].to_numpy(dtype=np.float32)
    y = df[target_col].to_numpy(dtype=int)
    groups = df[group_col].to_numpy()
    n_splits = min(4, int(df[group_col].nunique()))
    gkf = GroupKFold(n_splits=n_splits)

    candidates = {
        "logistic_regression": lambda: LogisticRegression(max_iter=500, class_weight="balanced"),
        "random_forest": lambda: RandomForestClassifier(n_estimators=80, random_state=42, class_weight="balanced"),
    }
    if XGB_AVAILABLE:
        candidates["xgboost"] = lambda: XGBClassifier(
            n_estimators=60, max_depth=4, learning_rate=0.08, eval_metric="logloss", random_state=42
        )
    if LGBM_AVAILABLE:
        candidates["lightgbm"] = lambda: LGBMClassifier(
            n_estimators=60, max_depth=4, learning_rate=0.08, random_state=42, verbose=-1
        )

    results: Dict[str, Any] = {}
    for name, factory in candidates.items():
        oof_probs = np.zeros(len(y), dtype=np.float64)
        for tr_idx, va_idx in gkf.split(X, y, groups):
            clf = factory()
            clf.fit(X[tr_idx], y[tr_idx])
            oof_probs[va_idx] = clf.predict_proba(X[va_idx])[:, 1]
        preds = (oof_probs >= 0.5).astype(int)
        results[name] = {
            "macro_f1": round(float(f1_score(y, preds, average="macro", zero_division=0)), 4),
            "roc_auc": round(float(roc_auc_score(y, oof_probs)), 4),
            "brier_score": round(float(brier_score_loss(y, oof_probs)), 4),
        }

    best_name = max(results, key=lambda k: results[k]["macro_f1"])
    return {"status": "evaluated", "cv_folds": n_splits, "best_algorithm": best_name, "models": results}
