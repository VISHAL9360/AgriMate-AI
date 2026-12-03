# AgriMate Dataset Split & Leakage Verification Report

> **Total Usable Images:** `64725` | **Excluded Unusable:** `2345` | **Total Atomic Groups:** `47487`

## 1. Split Distribution

| Split | Image Count | Group Scope | Output CSV |
|---|---|---|---|
| `train` | `45307` | Development pool (`~70%`) | `AGRIMATE_DATA/splits/train.csv` |
| `validation` | `9709` | Development pool (`~15%`) | `AGRIMATE_DATA/splits/validation.csv` |
| `test` | `9709` | Held-out development pool (`~15%`) | `AGRIMATE_DATA/splits/test.csv` |
| `external_test` | `0` | Independent Indian field / expert-verified pool | `AGRIMATE_DATA/splits/external_test.csv` |

## 2. Leakage Prevention Guarantees

- **Grouping Keys Enforced:** `duplicate_cluster_id`, exact `sha256`, `plant_id`, `farm_id`, `session_id`, and `(source_reference, state, district, collection_date)`.
- **Near-Duplicate Isolation:** All images within Hamming distance `<= 6` on 64-bit `dHash` are merged into one atomic Union-Find group before splitting.
- **Post-Split Leakage Check Result:** `passed=True`, `violations=0`.