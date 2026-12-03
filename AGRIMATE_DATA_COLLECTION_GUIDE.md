# AgriMate Field Image Collection Guide for Indian Agriculture

> **Objective:** Build an authentic Indian smartphone field dataset capable of generalizing across varied sunlight, cloudy skies, weed/soil backgrounds, local crop varieties, and real pest/nutrient co-occurrences — **not** clean lab-sheet cutouts.

---

## 1. Priority Geography & Seasonal Coverage

Collect balanced samples across Indian agro-climatic zones rather than a single research station:
- **Southern Peninsula:** Tamil Nadu (Thanjavur, Coimbatore, Erode, Madurai, Tirunelveli), Karnataka (Mandya, Raichur, Hassan, Belagavi), Kerala (Palakkad, Wayanad, Idukki), Andhra Pradesh (Guntur, Krishna, Kurnool), Telangana (Nalgonda, Warangal).
- **West & Central:** Maharashtra (Nashik, Nagpur, Yavatmal, Pune), Gujarat (Anand, Junagadh, Rajkot), Madhya Pradesh (Indore, Sehore, Jabalpur).
- **North & Indo-Gangetic Plains:** Punjab (Ludhiana, Bathinda), Haryana (Karnal, Hisar), Uttar Pradesh (Varanasi, Agra, Meerut), Bihar (Patna, Samastipur), Rajasthan (Kota, Jaipur).
- **East & Northeast:** West Bengal (Nadia, Hooghly, Burdwan), Odisha (Cuttack, Sambalpur), Assam & Meghalaya.

Cover **Kharif** (June–October monsoon humidity), **Rabi** (November–March cool/dew), **Zaid** (April–June summer stress), and **Perennial** plantations year-round.

---

## 2. Multi-Angle Smartphone Photography Protocol

Do **NOT** collect only single cropped top-down leaf shots. For every symptomatic plant (`plant_id`), capture a **session set (`session_id`)**:

1. **Close-up Lesion / Symptom Shot (15–25 cm):** Fill 50–70% of frame while retaining crisp focus on concentric rings, halos, pustules, ooze, or insect frass.
2. **Upper & Underside Leaf Pair:** Required for downy mildew, powdery mildew, whiteflies, red spider mites, and thrips.
3. **Stem / Collar / Sheath / Panicle / Boll / Fruit Shot:** Mandatory when symptoms involve sheath blight, neck blast, bacterial/Fusarium wilt, pink bollworm, fall armyworm whorl damage, or fruit rot.
4. **Whole-Plant Canopy View:** Captures stunting, lodging, chlorosis gradients (lower old leaves vs upper young leaves), and healthy neighbors.
5. **Natural Field Background:** Keep soil, weeds, water glare, and sky visible — **never place plucked leaves on white A4 paper**.

### Camera & Lighting Discipline
- Capture under natural morning/afternoon daylight, overcast clouds, and partial canopy shade; avoid direct camera LED flash reflection on wet leaves.
- Avoid extreme motion blur (`Laplacian variance < 25` is automatically flagged `Unusable`) and extreme overexposure (`brightness > 235`).
- Keep raw images >= `1024 px` (pipeline rejects `< 64 px`, flags `< 128 px`).

---

## 3. Edge Cases & Controls to Explicitly Collect

1. **Healthy Controls Across Stages:** Seedling, vegetative/tillering, flowering, fruiting, and natural senescence leaves of Indian cultivars.
2. **Visual Look-Alikes Side-by-Side:** Paddy Brown Spot vs Zinc Deficiency (`Khaira`); Chilli Thrips vs Mite `Murda` curl vs Leaf Curl Virus; Tomato Early Blight vs Septoria Leaf Spot.
3. **Abiotic Stress & Toxicity:** Waterlogging chlorosis, drought rolling, sunscald, cold chilling, herbicide drift.
4. **Out-of-Scope / Unusable Controls (separate bucket):** Heavy blur, shadowed backlight, multiple diseases on one leaf (label both if verified or `unknown` for triage).

---

## 4. Sidecar Metadata Schema (`<image>.meta.json` or `metadata.csv`)

Every field collection batch should provide a sidecar file with known fields (unknown fields left `null` — **never guessed**):
```json
{
  "crop": "Paddy",
  "variety": "CR Dhan 310",
  "condition_id": null,
  "plant_part": "leaf_and_sheath",
  "state": "Tamil Nadu",
  "district": "Thanjavur",
  "village_or_area": "Orathanadu block",
  "season": "Kharif",
  "growth_stage": "tillering",
  "collection_date": "2026-09-14",
  "lighting": "cloudy",
  "weather": {"temperature": 31.0, "humidity": 84.0, "rainfall": 12.5},
  "plant_id": "tn_thj_farm04_p012",
  "farm_id": "tn_thj_farm04",
  "session_id": "sess_20260914_04",
  "consent_status": "obtained"
}
```

---

## 5. Farmer Privacy & Informed Consent

1. **Consent First:** Obtain verbal or written consent from the farmer/KVK coordinator before photographing any plot; record `consent_status: "obtained"`. Exclude any `"denied"` batch from release splits.
2. **PII & Exact GPS Stripping:** Never store farmer names, phone numbers, Aadhaar IDs, house photos, or exact latitude/longitude GPS coordinates in `AGRIMATE_DATA/metadata/images_metadata.jsonl`. Store only anonymized `farm_id` hashes and `state` / `district` / generalized block name.
3. **Keep EXIF Non-Location Tags Only:** `dataset_pipeline/quality.py` only inspects camera Make/Model and discards GPS tags automatically.
