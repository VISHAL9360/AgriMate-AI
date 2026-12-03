"""
AgriMate MobileNetV2 Plant Disease Training Script

Improvements over baseline:
- Separate un-augmented validation generator (no val data leakage)
- Optional location/session-grouped split via GROUP_MANIFEST_CSV to prevent
  near-duplicate field images from leaking between train and validation sets
- Expanded lighting/brightness/channel augmentations for field robustness
- Aligned ModelCheckpoint + EarlyStopping + ReduceLROnPlateau callbacks
- Post-training temperature scaling calibration saved to temperature.json
"""
import argparse
import csv
import json
import os

import numpy as np
import tensorflow as tf
from tensorflow.keras import layers, models
from tensorflow.keras.applications import MobileNetV2
from tensorflow.keras.preprocessing.image import ImageDataGenerator

BASE_DIR    = os.path.dirname(os.path.abspath(__file__))
DATASET_DIR = os.environ.get("DATASET_DIR", os.path.join(BASE_DIR, "archive (5)", "dataset_clean_final"))
MODEL_DIR   = os.environ.get("MODEL_DIR", os.path.join(BASE_DIR, "agri", "agrimate", "backend", "ml_model"))
IMG_SIZE    = (224, 224)
BATCH_SIZE  = 32
EPOCHS_HEAD = 5
EPOCHS_FINE = 10


def build_generators(dataset_dir, group_manifest_csv=None, val_fraction=0.2):
    """Build train & validation generators.

    IMPORTANT: Keep rescale=1./255 consistent with predict_service.py.
    If group_manifest_csv (columns: filepath,label,group_id) is supplied,
    splits strictly by group_id (farm/location/session) using GroupShuffleSplit
    logic so near-identical photos never span train and validation.
    """
    train_aug = dict(
        rescale=1.0 / 255,
        rotation_range=25,
        width_shift_range=0.12,
        height_shift_range=0.12,
        shear_range=0.1,
        zoom_range=0.15,
        brightness_range=[0.7, 1.3],
        channel_shift_range=20.0,
        horizontal_flip=True,
    )

    if group_manifest_csv and os.path.exists(group_manifest_csv):
        import pandas as pd

        rows = []
        with open(group_manifest_csv, encoding="utf-8") as f:
            for row in csv.DictReader(f):
                rows.append(row)

        rng = np.random.default_rng(42)
        groups = sorted({r["group_id"] for r in rows})
        rng.shuffle(groups)
        split_idx = max(1, int(len(groups) * (1.0 - val_fraction)))
        train_groups = set(groups[:split_idx])

        train_df = pd.DataFrame([r for r in rows if r["group_id"] in train_groups])
        val_df   = pd.DataFrame([r for r in rows if r["group_id"] not in train_groups])

        train_gen = ImageDataGenerator(**train_aug)
        val_gen   = ImageDataGenerator(rescale=1.0 / 255)

        train_data = train_gen.flow_from_dataframe(
            train_df, x_col="filepath", y_col="label",
            target_size=IMG_SIZE, batch_size=BATCH_SIZE,
            class_mode="categorical", shuffle=True, seed=42,
        )
        val_data = val_gen.flow_from_dataframe(
            val_df, x_col="filepath", y_col="label",
            target_size=IMG_SIZE, batch_size=BATCH_SIZE,
            class_mode="categorical", shuffle=False, seed=42,
        )
        return train_data, val_data

    train_gen = ImageDataGenerator(**train_aug, validation_split=val_fraction)
    val_gen   = ImageDataGenerator(rescale=1.0 / 255, validation_split=val_fraction)

    train_data = train_gen.flow_from_directory(
        dataset_dir,
        target_size=IMG_SIZE,
        batch_size=BATCH_SIZE,
        class_mode="categorical",
        subset="training",
        shuffle=True,
        seed=42,
    )
    val_data = val_gen.flow_from_directory(
        dataset_dir,
        target_size=IMG_SIZE,
        batch_size=BATCH_SIZE,
        class_mode="categorical",
        subset="validation",
        shuffle=False,
        seed=42,
    )
    return train_data, val_data


def fit_temperature(model, val_data):
    """Fit scalar temperature T > 0 on validation predictions to calibrate confidence."""
    probs = np.clip(model.predict(val_data, verbose=0), 1e-7, 1.0)
    logits = np.log(probs)
    labels = val_data.classes

    best_t = 1.0
    best_nll = float("inf")
    for t in np.linspace(0.5, 3.0, 51):
        scaled = logits / t
        scaled -= scaled.max(axis=1, keepdims=True)
        exp_s = np.exp(scaled)
        cal_probs = exp_s / exp_s.sum(axis=1, keepdims=True)
        nll = -np.mean(np.log(np.clip(cal_probs[np.arange(len(labels)), labels], 1e-7, 1.0)))
        if nll < best_nll:
            best_nll = float(nll)
            best_t = float(round(t, 3))
    return best_t, best_nll


def main():
    parser = argparse.ArgumentParser(description="Train AgriMate MobileNetV2 disease classifier")
    parser.add_argument("--dataset-dir", default=DATASET_DIR)
    parser.add_argument("--model-dir", default=MODEL_DIR)
    parser.add_argument("--group-manifest", default=os.environ.get("GROUP_MANIFEST_CSV"))
    args = parser.parse_args()

    os.makedirs(args.model_dir, exist_ok=True)
    train_data, val_data = build_generators(args.dataset_dir, args.group_manifest)

    num_classes = len(train_data.class_indices)
    print(f"Classes ({num_classes}): {list(train_data.class_indices.keys())}")

    class_names = {str(v): k for k, v in sorted(train_data.class_indices.items(), key=lambda item: item[1])}
    with open(os.path.join(args.model_dir, "class_names.json"), "w", encoding="utf-8") as f:
        json.dump(class_names, f, indent=2)

    base = MobileNetV2(input_shape=(*IMG_SIZE, 3), include_top=False, weights="imagenet")
    base.trainable = False

    model = models.Sequential([
        base,
        layers.GlobalAveragePooling2D(),
        layers.BatchNormalization(),
        layers.Dense(256, activation="relu"),
        layers.Dropout(0.3),
        layers.Dense(num_classes, activation="softmax"),
    ])

    model.compile(
        optimizer=tf.keras.optimizers.Adam(1e-3),
        loss="categorical_crossentropy",
        metrics=["accuracy"],
    )

    print("\n=== Phase 1: Training head ===")
    model.fit(train_data, validation_data=val_data, epochs=EPOCHS_HEAD)

    base.trainable = True
    for layer in base.layers[:-30]:
        layer.trainable = False

    model.compile(
        optimizer=tf.keras.optimizers.Adam(1e-4),
        loss="categorical_crossentropy",
        metrics=["accuracy"],
    )

    best_model_path  = os.path.join(args.model_dir, "best_model.keras")
    final_model_path = os.path.join(args.model_dir, "plant_disease_model.keras")

    print("\n=== Phase 2: Fine-tuning ===")
    callbacks = [
        tf.keras.callbacks.ModelCheckpoint(
            best_model_path,
            save_best_only=True,
            monitor="val_accuracy",
            mode="max",
            verbose=1,
        ),
        tf.keras.callbacks.EarlyStopping(
            monitor="val_accuracy",
            mode="max",
            patience=3,
            restore_best_weights=True,
            verbose=1,
        ),
        tf.keras.callbacks.ReduceLROnPlateau(
            monitor="val_loss",
            factor=0.5,
            patience=2,
            min_lr=1e-6,
            verbose=1,
        ),
    ]

    model.fit(
        train_data,
        validation_data=val_data,
        epochs=EPOCHS_FINE,
        callbacks=callbacks,
    )

    if os.path.exists(best_model_path):
        model = tf.keras.models.load_model(best_model_path)

    model.save(final_model_path)
    print(f"\nBest model saved to {args.model_dir}")

    loss, acc = model.evaluate(val_data)
    print(f"Val loss: {loss:.4f} | Val accuracy: {acc * 100:.2f}%")

    temperature, cal_nll = fit_temperature(model, val_data)
    with open(os.path.join(args.model_dir, "temperature.json"), "w", encoding="utf-8") as f:
        json.dump({"temperature": temperature, "val_nll": cal_nll, "calibrated": True}, f, indent=2)
    print(f"Saved temperature calibration T={temperature} (val NLL={cal_nll:.4f})")


if __name__ == "__main__":
    main()
