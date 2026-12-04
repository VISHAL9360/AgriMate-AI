"""Layer 4 tabular ML trainers (Crop NPK, Fertilizer, Weather/Yield Risk) from D:\\AGRIMATE_DATA CSVs."""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import sys
from typing import Any, Dict, List, Optional

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, mean_absolute_error, r2_score
from sklearn.model_selection import StratifiedKFold, cross_val_predict, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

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

try:
    from .env_inspector import load_ml_config, resolve_ml_paths
    from .tabular_wrappers import StringLabelWrapper as _StringLabelWrapper
    from .tabular_wrappers import make_lgbm as _make_lgbm
    from .tabular_wrappers import make_xgb as _make_xgb
except ImportError:  # pragma: no cover
    repo_root = Path(__file__).resolve().parents[1]
    if str(repo_root) not in sys.path:
        sys.path.insert(0, str(repo_root))
    from ml_platform.env_inspector import load_ml_config, resolve_ml_paths
    from ml_platform.tabular_wrappers import StringLabelWrapper as _StringLabelWrapper
    from ml_platform.tabular_wrappers import make_lgbm as _make_lgbm
    from ml_platform.tabular_wrappers import make_xgb as _make_xgb


def _find_csvs(folder: Path) -> List[Path]:
    if not folder.exists():
        return []
    return sorted(
        (p for p in folder.rglob("*.csv") if p.is_file() and p.stat().st_size > 0),
        key=lambda p: p.stat().st_size,
        reverse=True,
    )


def _train_classification_csv(
    csv_paths: List[Path],
    out_model_path: Path,
    task_name: str,
    target_candidates: List[str],
) -> Dict[str, Any]:
    if not csv_paths:
        return {"task": task_name, "status": "no_csv_found"}

    chosen = None
    for candidate in csv_paths:
        try:
            df_cand = pd.read_csv(candidate).dropna()
            cols_low = {c.strip().lower(): c for c in df_cand.columns}
            t_col = next((cols_low[c] for c in target_candidates if c in cols_low), None)
            if t_col is not None and len(df_cand) >= 20 and df_cand[t_col].nunique() >= 2:
                chosen = (candidate, df_cand, t_col)
                break
        except Exception:
            continue

    if chosen is None:
        csv_file = csv_paths[0]
        df = pd.read_csv(csv_file).dropna()
        target_col = df.columns[-1]
    else:
        csv_file, df, target_col = chosen

    if len(df) < 20 or df[target_col].nunique() < 2:
        return {
            "task": task_name,
            "status": "insufficient_rows_or_classes",
            "csv": str(csv_file),
            "rows": int(len(df)),
        }

    X = df.drop(columns=[target_col])
    y = df[target_col].astype(str)
    num_cols = [c for c in X.columns if pd.api.types.is_numeric_dtype(X[c])]
    cat_cols = [c for c in X.columns if c not in num_cols]

    def _build_pre() -> ColumnTransformer:
        return ColumnTransformer(
            transformers=[
                ("num", StandardScaler(), num_cols),
                ("cat", OneHotEncoder(handle_unknown="ignore"), cat_cols),
            ],
            remainder="drop",
        )

    min_cls_all = int(y.value_counts().min())
    has_holdout = len(df) >= 40 and min_cls_all >= 6
    if has_holdout:
        X_cv, X_te, y_cv, y_te = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
    else:
        X_cv, y_cv = X, y
        X_te, y_te = None, None

    candidates: Dict[str, Pipeline] = {
        "logistic_regression": Pipeline([("pre", _build_pre()), ("clf", LogisticRegression(max_iter=600))]),
        "random_forest": Pipeline([("pre", _build_pre()), ("clf", RandomForestClassifier(n_estimators=150, random_state=42, n_jobs=-1))]),
    }
    if XGB_AVAILABLE and len(df) >= 30:
        candidates["xgboost"] = Pipeline([("pre", _build_pre()), ("clf", _StringLabelWrapper(_make_xgb))])
    if LGBM_AVAILABLE and len(df) >= 30:
        candidates["lightgbm"] = Pipeline([("pre", _build_pre()), ("clf", _StringLabelWrapper(_make_lgbm))])

    min_cls_cv = int(y_cv.value_counts().min())
    n_splits = max(2, min(5, min_cls_cv))
    cv = StratifiedKFold(n_splits=n_splits, shuffle=True, random_state=42)

    metrics: Dict[str, Any] = {}
    best_name = None
    best_f1 = -1.0
    best_pipe = None
    for name, pipe in candidates.items():
        try:
            preds = cross_val_predict(pipe, X_cv, y_cv, cv=cv)
            acc = round(float(accuracy_score(y_cv, preds)), 4)
            mf1 = round(float(f1_score(y_cv, preds, average="macro", zero_division=0)), 4)
            metrics[name] = {"cv_accuracy": acc, "cv_macro_f1": mf1}
            if mf1 > best_f1:
                best_f1 = mf1
                best_name = name
                best_pipe = pipe
        except Exception as exc:
            metrics[name] = {"error": f"{type(exc).__name__}: {exc}"}

    assert best_pipe is not None
    test_metrics: Optional[Dict[str, Any]] = None
    if has_holdout and X_te is not None and y_te is not None:
        best_pipe.fit(X_cv, y_cv)
        te_preds = best_pipe.predict(X_te)
        test_metrics = {
            "test_rows": int(len(y_te)),
            "test_accuracy": round(float(accuracy_score(y_te, te_preds)), 4),
            "test_macro_f1": round(float(f1_score(y_te, te_preds, average="macro", zero_division=0)), 4),
        }

    # Final refit on all rows after honest CV + holdout evaluation
    best_pipe.fit(X, y)
    num_medians = {c: round(float(pd.to_numeric(X[c], errors="coerce").median()), 4) for c in num_cols}
    out_model_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {
            "pipeline": best_pipe,
            "feature_columns": list(X.columns),
            "numeric_columns": num_cols,
            "numeric_medians": num_medians,
            "categorical_columns": cat_cols,
            "target_column": target_col,
            "classes": sorted(y.unique().tolist()),
            "source_csv": str(csv_file),
            "best_model": best_name,
        },
        out_model_path,
    )
    return {
        "task": task_name,
        "status": "trained",
        "csv": str(csv_file),
        "rows": int(len(df)),
        "feature_schema": {"numeric": num_cols, "categorical": cat_cols},
        "target_column": target_col,
        "num_classes": int(y.nunique()),
        "classes": sorted(y.unique().tolist()),
        "cv_folds": n_splits,
        "best_model": best_name,
        "metrics": metrics,
        "holdout_test_metrics": test_metrics,
        "artifact_path": str(out_model_path),
        "known_limitations": [
            "Tabular recommendations depend on accurate lab/sensor NPK and weather inputs; regional micro-climate shifts not in training CSVs require local agronomy validation."
        ],
    }


def _train_yield_regression_csv(
    csv_paths: List[Path],
    out_model_path: Path,
) -> Dict[str, Any]:
    if not csv_paths:
        return {"task": "weather_yield_risk", "status": "no_csv_found"}
    chosen = None
    for candidate in csv_paths:
        try:
            df_cand = pd.read_csv(candidate).dropna()
            cols_low = {c.strip().lower(): c for c in df_cand.columns}
            t_col = next(
                (cols_low[c] for c in ("yield", "production", "outbreak", "target", "crop_yield_tons_per_hectare") if c in cols_low),
                None,
            )
            if t_col is not None and pd.api.types.is_numeric_dtype(df_cand[t_col]) and len(df_cand) >= 30:
                chosen = (candidate, df_cand, t_col)
                break
        except Exception:
            continue

    if chosen is None:
        csv_file = csv_paths[0]
        return {
            "task": "weather_yield_risk",
            "status": "schema_unrecognized_or_small",
            "csv": str(csv_file),
            "rows": int(len(pd.read_csv(csv_file))),
        }
    csv_file, df, target_col = chosen

    # Cap training size safely for fast CPU execution while preserving chronological/random split integrity
    if len(df) > 25000:
        df = df.sample(n=25000, random_state=42)

    X = df.drop(columns=[target_col])
    y = df[target_col].astype(float)
    num_cols = [c for c in X.columns if pd.api.types.is_numeric_dtype(X[c])]
    cat_cols = [c for c in X.columns if c not in num_cols]
    pre = ColumnTransformer(
        transformers=[
            ("num", StandardScaler(), num_cols),
            ("cat", OneHotEncoder(handle_unknown="ignore"), cat_cols),
        ],
        remainder="drop",
    )
    X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.2, random_state=42)
    pipe = Pipeline([("pre", pre), ("reg", RandomForestRegressor(n_estimators=60, max_depth=14, random_state=42, n_jobs=-1))])
    pipe.fit(X_tr, y_tr)
    preds = pipe.predict(X_te)
    out_model_path.parent.mkdir(parents=True, exist_ok=True)
    num_medians = {c: round(float(pd.to_numeric(X[c], errors="coerce").median()), 4) for c in num_cols}
    q = y.quantile([0.25, 0.5, 0.75]).to_dict()
    joblib.dump(
        {
            "pipeline": pipe,
            "feature_columns": list(X.columns),
            "numeric_columns": num_cols,
            "numeric_medians": num_medians,
            "categorical_columns": cat_cols,
            "target_column": target_col,
            "yield_quantiles": {str(round(k, 2)): round(float(v), 4) for k, v in q.items()},
            "source_csv": str(csv_file),
        },
        out_model_path,
    )
    return {
        "task": "weather_yield_risk",
        "status": "trained",
        "csv": str(csv_file),
        "rows_used": int(len(df)),
        "feature_schema": {"numeric": num_cols, "categorical": cat_cols},
        "target_column": target_col,
        "test_mae": round(float(mean_absolute_error(y_te, preds)), 4),
        "test_r2": round(float(r2_score(y_te, preds)), 4),
        "artifact_path": str(out_model_path),
        "known_limitations": [
            "State/season yield regression captures historical macro-averages and does not model extreme localized pest/hail shocks."
        ],
    }


def run_all_tabular_trainers(tabular_root: Path, models_root: Path) -> Dict[str, Any]:
    """Train tabular ML artifacts for every verified CSV module found under D:\\AGRIMATE_DATA\\tabular_and_other."""
    tab_out_dir = models_root / "tabular"
    results = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "tabular_root": str(tabular_root),
        "crop_soil_npk": _train_classification_csv(
            _find_csvs(tabular_root / "crop_soil_npk"),
            tab_out_dir / "crop_recommender.joblib",
            "crop_soil_npk",
            ["label", "crop", "crop_name"],
        ),
        "fertilizer": _train_classification_csv(
            _find_csvs(tabular_root / "fertilizer"),
            tab_out_dir / "fertilizer_recommender.joblib",
            "fertilizer",
            ["fertilizer name", "fertilizer", "label"],
        ),
        "weather_yield_risk": _train_yield_regression_csv(
            _find_csvs(tabular_root / "weather_yield_risk"),
            tab_out_dir / "seasonal_yield_risk.joblib",
        ),
        "mandi_market_prices_files": [str(p) for p in _find_csvs(tabular_root / "mandi_market_prices")],
    }
    report_path = models_root / "reports" / "tabular_models_report.json"
    report_path.parent.mkdir(parents=True, exist_ok=True)
    with open(report_path, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2)
    results["report_path"] = str(report_path)
    return results


def main() -> int:
    parser = argparse.ArgumentParser(description="Train AgriMate Layer 4 tabular ML models from D:\\ CSV datasets.")
    parser.add_argument("--ml-config", type=Path, default=Path(__file__).resolve().parent / "config.d_drive.yaml")
    parser.add_argument("--tabular-root", type=Path, default=Path("D:/AGRIMATE_DATA/tabular_and_other"))
    args = parser.parse_args()

    cfg = load_ml_config(args.ml_config.resolve())
    paths = resolve_ml_paths(cfg, args.ml_config.resolve())
    report = run_all_tabular_trainers(args.tabular_root.resolve(), paths["models_root"])
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
