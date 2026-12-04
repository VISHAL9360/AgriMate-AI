"""Importable sklearn-compatible estimator wrappers for tabular joblib serialization."""
from typing import Callable

import numpy as np
from sklearn.base import BaseEstimator, ClassifierMixin
from sklearn.preprocessing import LabelEncoder

try:
    from xgboost import XGBClassifier
except ImportError:  # pragma: no cover
    XGBClassifier = None

try:
    from lightgbm import LGBMClassifier
except ImportError:  # pragma: no cover
    LGBMClassifier = None


class StringLabelWrapper(BaseEstimator, ClassifierMixin):
    """Wrap integer-label gradient boosters so Pipeline.predict() outputs canonical string labels."""

    def __init__(self, estimator_factory: Callable[[int], object]):
        self.estimator_factory = estimator_factory
        self._encoder = LabelEncoder()
        self._estimator = None

    def fit(self, X, y):
        y_enc = self._encoder.fit_transform(np.asarray(y, dtype=str))
        self.classes_ = self._encoder.classes_
        self._estimator = self.estimator_factory(len(self.classes_))
        self._estimator.fit(X, y_enc)
        return self

    def predict(self, X):
        preds = self._estimator.predict(X)
        return self._encoder.inverse_transform(np.asarray(preds, dtype=int))

    def predict_proba(self, X):
        return self._estimator.predict_proba(X)


def make_xgb(num_classes: int):
    if XGBClassifier is None:  # pragma: no cover
        raise RuntimeError("xgboost is not installed")
    return XGBClassifier(
        n_estimators=120,
        max_depth=5,
        learning_rate=0.08,
        subsample=0.9,
        colsample_bytree=0.9,
        eval_metric="mlogloss" if num_classes > 2 else "logloss",
        random_state=42,
        n_jobs=-1,
    )


def make_lgbm(_num_classes: int):
    if LGBMClassifier is None:  # pragma: no cover
        raise RuntimeError("lightgbm is not installed")
    return LGBMClassifier(
        n_estimators=120,
        learning_rate=0.08,
        random_state=42,
        n_jobs=-1,
        verbose=-1,
    )
