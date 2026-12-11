# Public PMFBY district dataset

- `pmfby-district-level.csv` and `PMFBY_District_Level_codebook.xlsx` were extracted from `PMFBY_District_Level.zip` supplied in the project's Downloads folder.
- Dataset: **PMFBY District Level**, attributed by its codebook to the Ministry of Agriculture & Farmers Welfare.
- Source dashboard: <https://pmfby.gov.in/adminStatistics/dashboard>
- Codebook retrieval date: 2023-03-29. The bundled snapshot covers 2018–2022 and district × season × scheme rows.
- These are aggregate records. The source file does not provide individual farmer names, farmer IDs, or image paths.
- The codebook's unit description for `farmer_count` conflicts with the raw values in that column. The UI preserves the source field and warns that totals are reported row counts, not deduplicated unique people.
- Crop-health photos shown beside this dataset are separate ICAR image references and are not linked to PMFBY records.
