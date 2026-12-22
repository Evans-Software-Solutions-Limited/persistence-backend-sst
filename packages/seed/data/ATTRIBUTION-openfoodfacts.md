# Open Food Facts attribution (ODbL)

The food catalogue in Persistence's database is derived from the
[Open Food Facts](https://world.openfoodfacts.org/) product database: the products
tagged as sold in the United Kingdom and in Germany.

- **Source:** Open Food Facts, https://world.openfoodfacts.org/data
- **Licence:** Open Database License (ODbL) v1.0 — https://opendatacommons.org/licenses/odbl/1-0/
- **Database contents** (individual facts) are under the Database Contents Licence (DbCL) v1.0.

Open Food Facts data is made available under the ODbL. Any redistribution of these
subsets must keep this attribution and remain under the ODbL/DbCL. In the database,
foods from Open Food Facts are tagged `source='openfoodfacts'`, and attribution is
surfaced to users in the app.

The subsets are a derivative database: filtered by country to products with an energy
value, deduped by barcode, with energy values cross-checked and corrected or flagged.
They are **not** the full Open Food Facts database.

No Open Food Facts data is stored in this repository. `src/loadOffMarkets.sh`
downloads the public dump and loads it straight into the database. (Until December
2026 a UK subset was committed here as `off-uk.jsonl.gz`; it remains in git history
under the same licence.)
