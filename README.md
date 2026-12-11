# AgriGuard

AgriGuard is a local crop-insurance risk-analysis project. It uses synthetic claim records and relationship data to train a heterogeneous GraphSAGE model, score claims, and display results in a React dashboard. The `frontend-no-inference` branch does not expose inference rules or proof traces in the dashboard. Existing backend inference processing and artifacts are retained but are not presented by this frontend. Metrics describe performance on the synthetic dataset only.

## Run the bundled portfolio

From the repository root, create and activate a project-local Python environment, then install dependencies:

```bash
python -m venv venv
```

PowerShell:

```powershell
.\venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
npm install
```

Git Bash:

```bash
source venv/Scripts/activate
python -m pip install -r requirements.txt
npm install
```

Generate model scores and a held-out evaluation from the bundled CSVs:

```bash
python agriguard_gnn_build/train_final.py agriguard_gnn_build
```

Start the API in one terminal:

```bash
python -m uvicorn backend.main:app --reload --port 8000
```

Start the dashboard in another terminal:

```bash
npm run dev
```

Open the Vite address shown in the terminal. The API is available at `http://localhost:8000`; interactive API documentation is at `/docs`.

## Import another dataset

The Import Dataset page includes **Load bundled sample**. Click it to analyze the repository's 2,500-claim sample together with its reports and images; there is no need to browse for the files. The API still starts with an empty portfolio each time it restarts, so the sample is loaded only when requested.

To use your own data, choose **Import Dataset** in the dashboard and provide four required CSV files:

- `claims.csv`: `claim_id`, `farmer_id`, `assessor_id`, `zone_id`, `crop_type`, `claimed_damage_pct`, `claimed_payout_amount`, and `is_fraud`.
- `farmers.csv`: `farmer_id`, `name`, `district`, and `land_holding_acres`.
- `assessors.csv`: `assessor_id`, `name`, and `years_of_service`.
- `weather_zones.csv`: `zone_id`, `event_type`, and `severity_index` (0 to 1).

Optional multimodal inputs:

- `reports.csv`: `claim_id`, `report_text` (one report per claim; max 20,000 characters each).
- `claim_images.zip`: root `manifest.csv` with `claim_id`, `image_path`, plus the referenced JPG/PNG files. At most one image per claim.

To create linked synthetic text and image inputs for the bundled claim IDs, run:

```bash
python scripts/generate_synthetic_modalities.py --count 2500
```

Upload `sample_multimodal_inputs_cv_final/reports.csv` and `sample_multimodal_inputs_cv_final/claim_images.zip` alongside the four core CSVs. The generator uses claim facts, not fraud labels. Its stylized crop condition is a noisy rendering of reported damage and indemnity rank so the CV path has a controlled visual signal; these illustrations are synthetic test inputs, not real field evidence.

Claim labels are required because this local workflow trains and evaluates models from the uploaded synthetic dataset. The API validates schemas, identifiers, class balance, and references, then trains GraphSAGE and any supplied modality branches, computes test metrics against the synthetic labels, generates dashboard model scores, and activates the portfolio for the current backend session. Backend inference trace generation remains available internally but is not displayed in this frontend branch. NLP uses frozen `all-MiniLM-L6-v2` embeddings with a classifier trained on the training split. CV uses frozen ImageNet V2 ResNet50 features with a training-split classifier. A training-only out-of-fold signal check gates whether a modality enters fusion; weak modalities still produce inspectable scores, while the final score stays on GraphSAGE until a branch shows signal. Eligible branches use validation predictions to fit late fusion; the test split is used once for final evaluation. Missing modalities remain unavailable and are never treated as zero risk. The pretrained NLP/CV weights are fetched and cached by their libraries the first time those branches run. An unsuccessful run leaves the active dashboard portfolio unchanged. Each backend restart starts with an empty portfolio; upload the CSVs again for a new session. Uploaded files and model artifacts are stored under `backend/uploads/`, which is excluded from Git, but are not loaded automatically.

## Model and output notes

- `agriguard_gnn_build/train_final.py` is the canonical training and scoring entry point. It uses stratified train, validation, and test splits; fits feature scalers on training data; selects a checkpoint on validation; reports the held-out test metrics; and compares against a claim-feature-only XGBoost baseline.
- The graph evaluation is transductive: graph structure and unlabeled node features are available across the split, while fraud labels are used only for training and evaluation. Treat the metrics as results for this synthetic setup.
- The selected checkpoint scores every claim for the dashboard. The held-out test metrics are measured only on the test split; scores for training rows are model outputs, not held-out predictions.
- `claim_scores.csv` and `pipeline_metrics.json` are generated by the pipeline and can be recreated by rerunning the training command. The backend also retains `claim_proofs.csv` as an internal artifact; this frontend branch does not display or use inference rules or proof traces.
- When report/image inputs are present, `claim_scores.csv` adds per-claim NLP, CV, GraphSAGE, and fused scores; `multimodal_metrics.json` records branch coverage and held-out results. The API exposes model-specific scores in claim inspection.
- In Claim Network, select a farmer node to open its overview and linked claims. Open an individual claim to see its crop image in the claim inspector.
- The **Farmer Data** tab separates the bundled synthetic demo farmer claims from public PMFBY statistics. Its public-data view contains district × year × season × scheme aggregates for 2018–2022 from the Ministry of Agriculture & Farmers Welfare dashboard; it does not contain farmer names, individual IDs, or farmer-photo links. The UI displays the source `farmer_count` field as reported and explains the supplied codebook's conflicting unit description. See `backend/data/README.md` for provenance.
- Rice and maize photos shown alongside the public statistics are separate ICAR image-archive references only; they are not linked to PMFBY districts or farmers. The synthetic demo view shows uploaded claim images only when the active portfolio includes them.
- Rice/Maize claims can show a correctly classified reference photo from the separate ICAR crop-health image set. For the bundled showcase, claims at or above 70 fraud-risk points are paired with a healthy crop reference; claims below 70 are paired with an affected crop reference. This is an intentional presentation mapping, not a model-discovered relationship, claim evidence, or a disease prediction derived from fraud risk. Farmers linked to these image-bearing claims are pinned in the graph; pin state is stored in local storage. Other crop types have no reference photo in this collection.
- NLP scores combine MiniLM report embeddings with claim facts parsed from report text. CV scores use crop-condition color/texture descriptors with claim context; separate metrics report image-only descriptors and ResNet50-only performance so the contribution of synthetic visual cues remains visible. The bundled generator creates coverage for all 2,500 claims by default. Branch test metrics cover claims with that modality; eligible fusion metrics cover the untouched test split. A modality needs training-only out-of-fold AUC of at least 0.60 to be considered; fusion must then beat GraphSAGE by at least 0.005 AUC in cross-validated validation predictions, or final risk scores remain GraphSAGE. All bundled data and results are synthetic and do not establish field performance.
- **Separate crop-health CV showcase:** the dashboard has a `Crop Health CV` page for rice/maize disease and pest classification. It is trained separately from claim fraud scoring using the user-downloaded ICAR Rice and Maize image archive; demo farmer IDs are synthetic and do not change the current claims. From the project root, run `venv\\Scripts\\python.exe scripts\\train_crop_health_demo.py` (PowerShell) or `./venv/Scripts/python.exe scripts/train_crop_health_demo.py` (Git Bash) with `Rice_and_Maize_Dataset.zip` in Downloads. It creates a stratified 80/20 image-level holdout, stores the local classifier/results/gallery under `backend/uploads/cv_health_demo/`, and the dashboard reads them from `/cv-health/demo`. These image-level metrics do not establish field-level or insurance-claim accuracy. The source is the [ICAR Crop Disease and Insect-pest Image Dataset for Rice and Maize](https://aikosh.indiaai.gov.in/home/datasets/details/crop_disease_and_insect_pest_image_dataset_for_rice_and_maize.html); it is not bundled in this repository. Review and follow the ICAR Data Use License and citation instructions before redistributing source images or model artifacts.
- The API does not expose the `is_fraud` or `fraud_type` training labels in claim responses.
