"""Verified label mapping presets across all 5 AgriMate dataset layers (diseases, pests, stress, unknown)."""
import json
from pathlib import Path
from typing import Any, Dict


DEFAULT_LAYER_LABEL_MAPPINGS: Dict[str, Any] = {
    # --- Layer 1: Unknown / Non-Crop Negatives (OOD gate) ---
    "unknown_non_crop": {"crop": "Unknown", "condition_type": "unknown", "condition": "Unknown or Unverified Condition"},
    "background": {"crop": "Unknown", "condition_type": "unknown", "condition": "Unknown or Unverified Condition"},
    "soil_only": {"crop": "Unknown", "condition_type": "unknown", "condition": "Unknown or Unverified Condition"},

    # --- Layer 1 & 3: Paddy Doctor + Indian Rice Field Datasets ---
    "blast": {"condition_id": "rice_blast"},
    "leaf_blast": {"condition_id": "rice_blast"},
    "Leaf Blast": {"condition_id": "rice_blast"},
    "bacterial_leaf_blight": {"condition_id": "rice_bacterial_leaf_blight"},
    "Bacterial leaf blight": {"condition_id": "rice_bacterial_leaf_blight"},
    "BacterialBlight": {"condition_id": "rice_bacterial_leaf_blight"},
    "brown_spot": {"condition_id": "rice_brown_spot"},
    "Brown spot": {"condition_id": "rice_brown_spot"},
    "BrownSpot": {"condition_id": "rice_brown_spot"},
    "tungro": {"condition_id": "rice_tungro"},
    "Tungro": {"condition_id": "rice_tungro"},
    "hispa": {"condition_id": "rice_hispa_damage"},
    "dead_heart": {"condition_id": "rice_stem_borer_damage"},
    "bacterial_leaf_streak": {"crop": "Rice / Paddy", "condition_type": "bacterial_disease", "condition": "Rice Bacterial Leaf Streak"},
    "bacterial_panicle_blight": {"crop": "Rice / Paddy", "condition_type": "bacterial_disease", "condition": "Rice Bacterial Panicle Blight"},
    "downy_mildew": {"crop": "Rice / Paddy", "condition_type": "oomycete_disease", "condition": "Rice Downy Mildew"},
    "Leaf smut": {"crop": "Rice / Paddy", "condition_type": "fungal_disease", "condition": "Rice Leaf Smut"},
    "normal": {"crop": "Rice / Paddy", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Rice___Healthy": {"crop": "Rice / Paddy", "condition_type": "healthy", "condition": "Healthy Plant"},

    # --- Dataset-scoped mappings for generic folder names (prevents Healthy/Rust/Blight collisions across crops) ---
    "tomato_village/Healthy": {"crop": "Tomato", "condition_type": "healthy", "condition": "Healthy Plant"},
    "tomato_village/Early_blight": {"condition_id": "tomato_early_blight"},
    "tomato_village/Late_blight": {"condition_id": "tomato_late_blight"},
    "tomato_village/Leaf Miner": {"crop": "Tomato", "condition_type": "pest_damage", "condition": "Tomato Leaf Miner Damage"},
    "tomato_village/Spotted Wilt Virus": {"crop": "Tomato", "condition_type": "viral_disease", "condition": "Tomato Spotted Wilt Virus"},
    "tomato_village/Nitrogen Deficiency": {"crop": "Tomato", "condition_type": "nutrient_deficiency", "condition": "Nitrogen (N) Deficiency"},
    "tomato_village/Pottassium Deficiency": {"crop": "Tomato", "condition_type": "nutrient_deficiency", "condition": "Potassium (K) Deficiency"},
    "tomato_village/Magnesium Deficiency": {"crop": "Tomato", "condition_type": "nutrient_deficiency", "condition": "Magnesium (Mg) Deficiency"},
    "sugarcane_leaf/Healthy": {"crop": "Sugarcane", "condition_type": "healthy", "condition": "Healthy Plant"},
    "sugarcane_leaf/Mosaic": {"crop": "Sugarcane", "condition_type": "viral_disease", "condition": "Sugarcane Mosaic Virus"},
    "sugarcane_leaf/RedRot": {"condition_id": "sugarcane_red_rot"},
    "sugarcane_leaf/Rust": {"condition_id": "sugarcane_rust"},
    "sugarcane_leaf/Yellow": {"crop": "Sugarcane", "condition_type": "viral_disease", "condition": "Sugarcane Yellow Leaf Disease"},
    "banana_lsd/Healthy": {"crop": "Banana", "condition_type": "healthy", "condition": "Healthy Plant"},
    "banana_lsd/sigatoka": {"condition_id": "banana_sigatoka_leaf_spot"},
    "banana_lsd/cordana": {"crop": "Banana", "condition_type": "fungal_disease", "condition": "Banana Cordana Leaf Spot"},
    "banana_lsd/pestalotiopsis": {"crop": "Banana", "condition_type": "fungal_disease", "condition": "Banana Pestalotiopsis Leaf Spot"},
    "maize_leaf/Healthy": {"crop": "Maize", "condition_type": "healthy", "condition": "Healthy Plant"},
    "maize_leaf/Blight": {"condition_id": "maize_turcicum_leaf_blight"},
    "maize_leaf/Common_Rust": {"condition_id": "maize_common_rust"},
    "maize_leaf/Gray_Leaf_Spot": {"crop": "Maize", "condition_type": "fungal_disease", "condition": "Maize Gray Leaf Spot"},
    "cotton_disease/fresh cotton leaf": {"crop": "Cotton", "condition_type": "healthy", "condition": "Healthy Plant"},
    "cotton_disease/fresh cotton plant": {"crop": "Cotton", "condition_type": "healthy", "condition": "Healthy Plant"},
    "cotton_disease/diseased cotton leaf": {"crop": "Cotton", "condition_type": "unknown", "condition": "Cotton Leaf Disease"},
    "cotton_disease/diseased cotton plant": {"crop": "Cotton", "condition_type": "unknown", "condition": "Cotton Plant Disease"},
    "chilli_diseases/Chilli __Whitefly": {"crop": "Chilli", "condition_type": "pest_damage", "condition": "Chilli Whitefly Infestation"},
    "chilli_diseases/Chilli __Yellowish": {"crop": "Chilli", "condition_type": "nutrient_deficiency", "condition": "Chilli Leaf Yellowing / Chlorosis"},
    "chilli_diseases/Chilli__Anthracnos": {"condition_id": "chilli_anthracnose_dieback"},
    "chilli_diseases/Chilli__Damping_Off": {"condition_id": "chilli_damping_off"},
    "chilli_diseases/Chilli__Leaf_Curl_Virus": {"condition_id": "chilli_leaf_curl_virus"},
    "chilli_diseases/Chilli__Leaf_Spot": {"condition_id": "chilli_bacterial_leaf_spot"},
    "chilli_diseases/Chilli__Veinal_Mottle_Virus": {"crop": "Chilli", "condition_type": "viral_disease", "condition": "Chilli Veinal Mottle Virus"},
    "chilli_diseases/Chilli___healthy": {"crop": "Chilli", "condition_type": "healthy", "condition": "Healthy Plant"},
    "eggplant_brinjal/Healthy Leaf": {"crop": "Brinjal / Eggplant", "condition_type": "healthy", "condition": "Healthy Plant"},
    "eggplant_brinjal/Eggplant Healthy Leaf": {"crop": "Brinjal / Eggplant", "condition_type": "healthy", "condition": "Healthy Plant"},
    "eggplant_brinjal/Insect Pest Disease": {"crop": "Brinjal / Eggplant", "condition_type": "pest_damage", "condition": "Brinjal Insect Pest Damage"},
    "eggplant_brinjal/Eggplant Insect Pest Disease": {"crop": "Brinjal / Eggplant", "condition_type": "pest_damage", "condition": "Brinjal Insect Pest Damage"},
    "eggplant_brinjal/Leaf Spot Disease": {"condition_id": "brinjal_phomopsis_blight"},
    "eggplant_brinjal/Eggplant Leaf Spot Disease": {"condition_id": "brinjal_phomopsis_blight"},
    "eggplant_brinjal/Mosaic Virus Disease": {"crop": "Brinjal / Eggplant", "condition_type": "viral_disease", "condition": "Brinjal Mosaic Virus Disease"},
    "eggplant_brinjal/Eggplant Mosaic Virus Disease": {"crop": "Brinjal / Eggplant", "condition_type": "viral_disease", "condition": "Brinjal Mosaic Virus Disease"},
    "eggplant_brinjal/Small Leaf Disease": {"condition_id": "brinjal_little_leaf"},
    "eggplant_brinjal/Eggplant Small Leaf Disease": {"condition_id": "brinjal_little_leaf"},
    "eggplant_brinjal/White Mold Disease": {"crop": "Brinjal / Eggplant", "condition_type": "fungal_disease", "condition": "Brinjal White Mold Disease"},
    "eggplant_brinjal/Wilt Disease": {"condition_id": "brinjal_bacterial_wilt"},
    "groundnut_leaf/early_leaf_spot": {"condition_id": "groundnut_tikka_early_leaf_spot"},
    "groundnut_leaf/late leaf spot": {"condition_id": "groundnut_tikka_late_leaf_spot"},
    "groundnut_leaf/rust": {"condition_id": "groundnut_rust"},
    "groundnut_leaf/healthy leaf": {"crop": "Groundnut", "condition_type": "healthy", "condition": "Healthy Plant"},
    "groundnut_leaf/nutrition deficiency": {"crop": "Groundnut", "condition_type": "nutrient_deficiency", "condition": "Groundnut Nutrient Deficiency"},

    # --- Layer 3: Crop-Specific Nutrient Deficiencies (Rice & Banana) ---
    "rice_plant_lacks_nutrients/Nitrogen(N)": {"crop": "Rice / Paddy", "condition_type": "nutrient_deficiency", "condition": "Nitrogen (N) Deficiency"},
    "rice_plant_lacks_nutrients/Phosphorus(P)": {"crop": "Rice / Paddy", "condition_type": "nutrient_deficiency", "condition": "Phosphorus (P) Deficiency"},
    "rice_plant_lacks_nutrients/Potassium(K)": {"crop": "Rice / Paddy", "condition_type": "nutrient_deficiency", "condition": "Potassium (K) Deficiency"},
    "Nutrient Deficient RAW Images of Banana Leaves/boron": {"crop": "Banana", "condition_type": "nutrient_deficiency", "condition": "Boron (B) Deficiency"},
    "Nutrient Deficient RAW Images of Banana Leaves/calcium": {"crop": "Banana", "condition_type": "nutrient_deficiency", "condition": "Calcium (Ca) Deficiency"},
    "Nutrient Deficient RAW Images of Banana Leaves/healthy": {"crop": "Banana", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Nutrient Deficient RAW Images of Banana Leaves/iron": {"crop": "Banana", "condition_type": "nutrient_deficiency", "condition": "Iron (Fe) Deficiency Chlorosis"},
    "Nutrient Deficient RAW Images of Banana Leaves/magnesium": {"crop": "Banana", "condition_type": "nutrient_deficiency", "condition": "Magnesium (Mg) Deficiency"},
    "Nutrient Deficient RAW Images of Banana Leaves/manganese": {"crop": "Banana", "condition_type": "nutrient_deficiency", "condition": "Manganese (Mn) Deficiency"},
    "Nutrient Deficient RAW Images of Banana Leaves/potassium": {"crop": "Banana", "condition_type": "nutrient_deficiency", "condition": "Potassium (K) Deficiency"},
    "Nutrient Deficient RAW Images of Banana Leaves/sulphur": {"crop": "Banana", "condition_type": "nutrient_deficiency", "condition": "Sulphur (S) Deficiency"},
    "Nutrient Deficient RAW Images of Banana Leaves/zinc": {"crop": "Banana", "condition_type": "nutrient_deficiency", "condition": "Zinc (Zn) Deficiency"},

    # --- Layer 3: Multi-Crop Pests (agricultural_pests_12) ---
    "agricultural_pests_12/beetle": {"crop": "Multi-crop Pests", "condition_type": "pest_damage", "condition": "Beetle Pest Infestation"},
    "agricultural_pests_12/catterpillar": {"crop": "Multi-crop Pests", "condition_type": "pest_damage", "condition": "Caterpillar / Larvae Feeding"},
    "agricultural_pests_12/grasshopper": {"crop": "Multi-crop Pests", "condition_type": "pest_damage", "condition": "Grasshopper / Locust Damage"},
    "agricultural_pests_12/moth": {"crop": "Multi-crop Pests", "condition_type": "pest_damage", "condition": "Moth Pest"},
    "agricultural_pests_12/slug": {"crop": "Multi-crop Pests", "condition_type": "pest_damage", "condition": "Slug Damage"},
    "agricultural_pests_12/snail": {"crop": "Multi-crop Pests", "condition_type": "pest_damage", "condition": "Snail Damage"},
    "agricultural_pests_12/weevil": {"crop": "Multi-crop Pests", "condition_type": "pest_damage", "condition": "Weevil Infestation"},
    "agricultural_pests_12/earwig": {"crop": "Multi-crop Pests", "condition_type": "pest_damage", "condition": "Earwig Damage"},
    "agricultural_pests_12/ants": {"crop": "Multi-crop Pests", "condition_type": "pest_damage", "condition": "Ant Colony Activity"},
    "agricultural_pests_12/bees": {"crop": "Multi-crop Pests", "condition_type": "healthy", "condition": "Beneficial Pollinator (Bee)"},
    "agricultural_pests_12/earthworms": {"crop": "Multi-crop Pests", "condition_type": "healthy", "condition": "Beneficial Soil Fauna (Earthworm)"},
    "agricultural_pests_12/wasp": {"crop": "Multi-crop Pests", "condition_type": "healthy", "condition": "Beneficial / Wasp"},

    # --- Layer 1 & 3: Tomato (PlantDoc / Tomato-Village / PlantVillage) ---
    "Tomato leaf": {"crop": "Tomato", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Tomato___healthy": {"crop": "Tomato", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Tomato Early blight leaf": {"condition_id": "tomato_early_blight"},
    "Tomato___Early_blight": {"condition_id": "tomato_early_blight"},
    "Tomato leaf late blight": {"condition_id": "tomato_late_blight"},
    "Tomato___Late_blight": {"condition_id": "tomato_late_blight"},
    "Tomato leaf bacterial spot": {"condition_id": "tomato_bacterial_spot"},
    "Tomato___Bacterial_spot": {"condition_id": "tomato_bacterial_spot"},
    "Tomato mold leaf": {"condition_id": "tomato_leaf_mold"},
    "Tomato___Leaf_Mold": {"condition_id": "tomato_leaf_mold"},
    "Tomato Septoria leaf spot": {"condition_id": "tomato_septoria_leaf_spot"},
    "Tomato___Septoria_leaf_spot": {"condition_id": "tomato_septoria_leaf_spot"},
    "Tomato leaf yellow virus": {"condition_id": "tomato_yellow_leaf_curl_virus"},
    "Tomato___Tomato_Yellow_Leaf_Curl_Virus": {"condition_id": "tomato_yellow_leaf_curl_virus"},
    "Tomato leaf mosaic virus": {"condition_id": "tomato_mosaic_disease"},
    "Tomato___Tomato_mosaic_virus": {"condition_id": "tomato_mosaic_disease"},
    "Tomato two spotted spider mites leaf": {"crop": "Tomato", "condition_type": "pest_damage", "condition": "Tomato Spider Mite Damage"},
    "Tomato___Spider_mites Two-spotted_spider_mite": {"crop": "Tomato", "condition_type": "pest_damage", "condition": "Tomato Spider Mite Damage"},
    "Tomato___Target_Spot": {"crop": "Tomato", "condition_type": "fungal_disease", "condition": "Tomato Target Spot"},

    # --- Layer 1 & 3: Chilli / Capsicum / Bell Pepper ---
    "Bell_pepper leaf": {"crop": "Chilli", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Pepper,_bell___healthy": {"crop": "Chilli", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Bell_pepper leaf spot": {"condition_id": "chilli_bacterial_leaf_spot"},
    "Pepper,_bell___Bacterial_spot": {"condition_id": "chilli_bacterial_leaf_spot"},
    "Chilli__Healthy": {"crop": "Chilli", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Chilli__Powdery_Mildew": {"condition_id": "chilli_powdery_mildew"},
    "Chilli__Mites_&_Thrips": {"condition_id": "chilli_thrips_damage"},
    "Chilli__Nutritional_Deficiency": {"crop": "Chilli", "condition_type": "nutrient_deficiency", "condition": "Chilli Nutritional Deficiency"},

    # --- Layer 1 & 3: Stage 2 Priority Crops ---
    "Corn leaf blight": {"condition_id": "maize_turcicum_leaf_blight"},
    "Corn rust leaf": {"condition_id": "maize_common_rust"},
    "Corn Gray leaf spot": {"crop": "Maize", "condition_type": "fungal_disease", "condition": "Maize Gray Leaf Spot"},
    "Corn_(maize)___Cercospora_leaf_spot Gray_leaf_spot": {"crop": "Maize", "condition_type": "fungal_disease", "condition": "Maize Gray Leaf Spot"},
    "Corn_(maize)___Common_rust_": {"condition_id": "maize_common_rust"},
    "Corn_(maize)___Northern_Leaf_Blight": {"condition_id": "maize_turcicum_leaf_blight"},
    "Corn_(maize)___healthy": {"crop": "Maize", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Potato leaf early blight": {"condition_id": "potato_early_blight"},
    "Potato___Early_blight": {"condition_id": "potato_early_blight"},
    "Potato leaf late blight": {"condition_id": "potato_late_blight"},
    "Potato___Late_blight": {"condition_id": "potato_late_blight"},
    "Potato leaf": {"crop": "Potato", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Potato___healthy": {"crop": "Potato", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Apple___Apple_scab": {"condition_id": "apple_scab"},
    "Apple___Black_rot": {"condition_id": "apple_black_rot"},
    "Apple___Cedar_apple_rust": {"condition_id": "apple_cedar_rust"},
    "Apple___healthy": {"crop": "Apple", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Cherry_(including_sour)___Powdery_mildew": {"condition_id": "cherry_powdery_mildew"},
    "Cherry_(including_sour)___healthy": {"crop": "Cherry", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Apple leaf": {"crop": "Apple", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Apple rust leaf": {"condition_id": "apple_cedar_rust"},
    "Apple Scab Leaf": {"condition_id": "apple_scab"},
    "Sugarcane__Healthy": {"crop": "Sugarcane", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Sugarcane__RedRot": {"condition_id": "sugarcane_red_rot"},
    "Sugarcane__Rust": {"condition_id": "sugarcane_rust"},
    "RedRot": {"condition_id": "sugarcane_red_rot"},
    "Rust": {"condition_id": "sugarcane_rust"},
    "Healthy": {"crop": "Sugarcane", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Cherry leaf": {"crop": "Cherry", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Peach leaf": {"crop": "Peach", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Soyabean leaf": {"crop": "Soybean", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Strawberry leaf": {"crop": "Strawberry", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Blueberry leaf": {"crop": "Blueberry", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Raspberry leaf": {"crop": "Raspberry", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Squash Powdery mildew leaf": {"crop": "Squash", "condition_type": "fungal_disease", "condition": "Squash Powdery Mildew"},
    "grape leaf": {"crop": "Grape", "condition_type": "healthy", "condition": "Healthy Plant"},
    "grape leaf black rot": {"crop": "Grape", "condition_type": "fungal_disease", "condition": "Grape Black Rot"},
    "Grape___healthy": {"crop": "Grape", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Grape___Black_rot": {"crop": "Grape", "condition_type": "fungal_disease", "condition": "Grape Black Rot"},
    "Grape___Esca_(Black_Measles)": {"crop": "Grape", "condition_type": "fungal_disease", "condition": "Grape Esca (Black Measles)"},
    "Grape___Leaf_blight_(Isariopsis_Leaf_Spot)": {"crop": "Grape", "condition_type": "fungal_disease", "condition": "Grape Isariopsis Leaf Spot"},
    "Orange___Haunglongbing_(Citrus_greening)": {"crop": "Citrus / Orange", "condition_type": "bacterial_disease", "condition": "Citrus Greening (HLB)"},
    "Peach___Bacterial_spot": {"crop": "Peach", "condition_type": "bacterial_disease", "condition": "Peach Bacterial Spot"},
    "Peach___healthy": {"crop": "Peach", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Blueberry___healthy": {"crop": "Blueberry", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Raspberry___healthy": {"crop": "Raspberry", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Soybean___healthy": {"crop": "Soybean", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Squash___Powdery_mildew": {"crop": "Squash", "condition_type": "fungal_disease", "condition": "Squash Powdery Mildew"},
    "Strawberry___healthy": {"crop": "Strawberry", "condition_type": "healthy", "condition": "Healthy Plant"},
    "Strawberry___Leaf_scorch": {"crop": "Strawberry", "condition_type": "fungal_disease", "condition": "Strawberry Leaf Scorch"},
    # Wheat leaf disease dataset
    "wheat_leaf/Healthy": {"crop": "Wheat", "condition_type": "healthy", "condition": "Healthy Plant"},
    "wheat_leaf/septoria": {"crop": "Wheat", "condition_type": "fungal_disease", "condition": "Wheat Septoria Leaf Blotch"},
    "wheat_leaf/stripe_rust": {"crop": "Wheat", "condition_type": "fungal_disease", "condition": "Wheat Yellow Stripe Rust", "condition_id": "wheat_yellow_stripe_rust"},
    # Citrus / Orange disease & deficiency dataset
    "citrus_leaf/Citrus_Canker_Diseases_Leaf_Orange": {"crop": "Citrus / Orange", "condition_type": "bacterial_disease", "condition": "Citrus Canker"},
    "citrus_leaf/Citrus_Nutrient_Deficiency_Yellow_Leaf_Orange": {"crop": "Citrus / Orange", "condition_type": "nutrient_deficiency", "condition": "Citrus Nutrient Deficiency"},
    "citrus_leaf/Healthy_Leaf_Orange": {"crop": "Citrus / Orange", "condition_type": "healthy", "condition": "Healthy Plant"},
    "citrus_leaf/Multiple_Diseases_Leaf_Orange": {"crop": "Citrus / Orange", "condition_type": "unknown", "condition": "Citrus Multiple Diseases"},
    "citrus_leaf/Young_Healthy_Leaf_Orange": {"crop": "Citrus / Orange", "condition_type": "healthy", "condition": "Healthy Plant"},
    # Coconut pest & root-wilt dataset
    "coconut_diseases/CCI_Caterpillars": {"crop": "Coconut", "condition_type": "pest_damage", "condition": "Coconut Leaf Caterpillar Infestation"},
    "coconut_diseases/CCI_Leaflets": {"crop": "Coconut", "condition_type": "pest_damage", "condition": "Coconut Caterpillar Leaflet Damage"},
    "coconut_diseases/Healthy_Leaves": {"crop": "Coconut", "condition_type": "healthy", "condition": "Healthy Plant"},
    "coconut_diseases/WCLWD_DryingofLeaflets": {"crop": "Coconut", "condition_type": "phytoplasma_disease", "condition": "Coconut Root Wilt Drying of Leaflets"},
    "coconut_diseases/WCLWD_Flaccidity": {"crop": "Coconut", "condition_type": "phytoplasma_disease", "condition": "Coconut Root Wilt Flaccidity"},
    "coconut_diseases/WCLWD_Yellowing": {"crop": "Coconut", "condition_type": "phytoplasma_disease", "condition": "Coconut Root Wilt Yellowing"},
    # Mustard harvest readiness dataset
    "mustard_leaf/BELUM SIAP": {"crop": "Mustard", "condition_type": "healthy", "condition": "Mustard Pre-Harvest Vegetative Stage"},
    "mustard_leaf/SIAP PANEN": {"crop": "Mustard", "condition_type": "healthy", "condition": "Mustard Harvest-Ready Stage"},
    # South Asian Crop Diseases (Corn, Potato, Rice, Wheat + Invalid/OOD)
    "south_asian_crop_diseases/Corn___Common_Rust": {"crop": "Maize", "condition_type": "fungal_disease", "condition": "Maize Common Rust", "condition_id": "maize_common_rust"},
    "south_asian_crop_diseases/Corn___Gray_Leaf_Spot": {"crop": "Maize", "condition_type": "fungal_disease", "condition": "Maize Gray Leaf Spot"},
    "south_asian_crop_diseases/Corn___Healthy": {"crop": "Maize", "condition_type": "healthy", "condition": "Healthy Plant"},
    "south_asian_crop_diseases/Corn___Northern_Leaf_Blight": {"crop": "Maize", "condition_type": "fungal_disease", "condition": "Maize Turcicum Leaf Blight", "condition_id": "maize_turcicum_leaf_blight"},
    "south_asian_crop_diseases/Potato___Early_Blight": {"crop": "Potato", "condition_type": "fungal_disease", "condition": "Potato Early Blight", "condition_id": "potato_early_blight"},
    "south_asian_crop_diseases/Potato___Healthy": {"crop": "Potato", "condition_type": "healthy", "condition": "Healthy Plant"},
    "south_asian_crop_diseases/Potato___Late_Blight": {"crop": "Potato", "condition_type": "oomycete_disease", "condition": "Potato Late Blight", "condition_id": "potato_late_blight"},
    "south_asian_crop_diseases/Rice___Brown_Spot": {"crop": "Rice / Paddy", "condition_type": "fungal_disease", "condition": "Rice Brown Spot", "condition_id": "rice_brown_spot"},
    "south_asian_crop_diseases/Rice___Healthy": {"crop": "Rice / Paddy", "condition_type": "healthy", "condition": "Healthy Plant"},
    "south_asian_crop_diseases/Rice___Leaf_Blast": {"crop": "Rice / Paddy", "condition_type": "fungal_disease", "condition": "Rice Blast", "condition_id": "rice_blast"},
    "south_asian_crop_diseases/Rice___Neck_Blast": {"crop": "Rice / Paddy", "condition_type": "fungal_disease", "condition": "Rice Blast", "condition_id": "rice_blast"},
    "south_asian_crop_diseases/Wheat___Brown_Rust": {"crop": "Wheat", "condition_type": "fungal_disease", "condition": "Wheat Brown Leaf Rust", "condition_id": "wheat_leaf_brown_rust"},
    "south_asian_crop_diseases/Wheat___Healthy": {"crop": "Wheat", "condition_type": "healthy", "condition": "Healthy Plant"},
    "south_asian_crop_diseases/Wheat___Yellow_Rust": {"crop": "Wheat", "condition_type": "fungal_disease", "condition": "Wheat Yellow Stripe Rust", "condition_id": "wheat_yellow_stripe_rust"},
    "south_asian_crop_diseases/Invalid": {"crop": "Unknown", "condition_type": "unknown", "condition": "Unknown or Unverified Condition"},
}


def merge_recommended_label_mappings(label_mapping_file: Path, overwrite_existing: bool = False) -> Dict[str, Any]:
    """Merge curated canonical mappings into label_mapping.json while preserving manual overrides."""
    label_mapping_file.parent.mkdir(parents=True, exist_ok=True)
    if label_mapping_file.exists():
        with open(label_mapping_file, encoding="utf-8") as f:
            doc = json.load(f)
    else:
        doc = {
            "_note": "Explicit folder/source label -> standardized registry condition_id mapping. Never assume raw folder names are valid.",
            "mappings": {},
        }

    mappings = doc.setdefault("mappings", {})
    added = 0
    for k, v in DEFAULT_LAYER_LABEL_MAPPINGS.items():
        if overwrite_existing or k not in mappings:
            mappings[k] = v
            added += 1

    with open(label_mapping_file, "w", encoding="utf-8") as f:
        json.dump(doc, f, indent=2)

    return {
        "label_mapping_file": str(label_mapping_file),
        "added_keys": added,
        "total_mappings": len(mappings),
    }
