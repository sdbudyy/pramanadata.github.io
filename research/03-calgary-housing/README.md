# Study 002: Calgary Housing

The scripts behind `/studies/is-calgary-housing-getting-more-affordable/`, and the small result tables they produce.

Run the scripts in `scripts/` in this order: `clean_01`, `clean_02`, `clean_03`, then `step2` to `step7`. They expect the
raw downloads in `data/raw/` and write to `data/clean/` and `data/step2/` to `data/step7/`. The raw files (about 240 MB) are
not in this repo. Every source is public and linked under Datasets on the study page.

`results/` holds the output tables. `calgary_residential_tax_rates.csv` was copied by hand from the City's rate pages.

- An assessment roll for year Y holds each home's value on July 1 of year Y − 1.
- "Real" means 2025 dollars, using Calgary's all-items Consumer Price Index.
- Incomes stop at 2024. Later years are assumed to match inflation.

When the City's 2027 assessments come out, add roll 2027 and rerun from `clean_01`, then update `src/lib/housing/`,
the study file and its four question files, and log the change under `revisions`.
