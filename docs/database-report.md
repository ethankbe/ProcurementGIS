# ProcurementGIS — Database Design, Implementation, and Query Documentation

**Project:** PhilGEPS Procurement Map (ProcurementGIS)
**Database:** `philgeps` (MySQL, InnoDB)
**Source of truth for this document:** `04_database/schema.sql`, `04_database/load.py`, `05_app/main.py`, and the CSV data committed under `04_database/`.

---

## II. System Requirements

The requirements below are taken from what the implementation actually does: the ETL stages (`01_prepare` → `04_database`), the six API endpoints in `05_app/main.py`, and the browser application in `05_app/web/`.

### 2.1 Main Functionalities

#### Core user-facing functions

| ID | Functionality | What the system must do | Implemented by |
|----|---------------|--------------------------|----------------|
| **FR-01** | **Interactive procurement map** | Show one map pin per geocoded office, with the number of awards, total budget, agencies at that address, and region. Cluster by region when zoomed out; load only the visible bounding box; support basemap and light/dark switching. | `GET /api/pins`; `05_app/web/script.js` §3 |
| **FR-02** | **Multi-criteria filtering** | Filter map pins and item results by region → province → city, agency, procurement category (including UNSPSC segment/code), bid status, and a min–max **award budget** range. Province/city lists must cascade from the selected region. | `GET /api/filters`, `filter_sql()`; `script.js` §4 |
| **FR-03** | **Item / product search** | Search by item name or description (`laptop`, `printer`, `toner`), matching whole words, plurals, configured synonyms (`synonyms.txt`), small typos, quoted phrases, comma = OR, space = AND. Results include every location that bought a matching line. | `GET /api/items/pins`, `parse_query()`, `make_matcher()` |
| **FR-04** | **Reference search** | Look up a bid reference (`41497`), an award reference (`Award 18646`), or `Bid 44795`; comma-separated references are OR'd. A bare number searches both fields. | `reference_query()` in `main.py`; `GET /api/items/pins`, `/api/items/suggest` |
| **FR-05** | **Award drill-down** | For one pin/agency, list its award notices newest-first with title, bid/award reference, awardee, status, publication date, ABC and effective award amount; page through up to 200 rows; show each award's item/lot lines with quantity, UOM and budget. | `GET /api/pins/{address_id}/contracts?details=1` |
| **FR-06** | **Price benchmarking** | Summarise matching item lines nationally and per region using **minimum, median, maximum and mean unit price**, plus lot totals. Keep per-unit and whole-lot statistics separate and exclude bundles/lots from per-unit figures. | `price_summaries()`, `summarize()`, `GET /api/items/pins` summary block |
| **FR-07** | **Side-by-side location comparison** | Compare two selected locations for the same item query: counts, comparable vs lot lines, total quantity, price statistics, and the underlying award lines. | `GET /api/items/compare`; `script.js` §10 |
| **FR-08** | **Search assistance** | Typeahead suggestions from reference numbers, the synonym vocabulary, and frequent item names; "did you mean" for near-miss searches; recent-search history and quick chips. | `GET /api/items/suggest`; `script.js` §8, `updateDidYouMean()` |

#### Supporting data-management functions

| ID | Functionality | What the system must do | Implemented by |
|----|---------------|--------------------------|----------------|
| **FR-09** | **Dataset scoping and normalisation** | Filter the raw PhilGEPS dump to **awarded IT/ICT contracts**, optionally one region; standardise region/province spelling (e.g. `REGION VI` → `Region VI`, `METRO MANILA` → `Metro Manila`, `Compostela Valley` → `Davao de Oro`); strip `.0` artifacts from references; parse amounts and dates. | `01_prepare/filter.py` |
| **FR-10** | **Award-data completion** | For rows missing an award reference, search PhilGEPS and scrape the award notice to recover the award number and awardee; when no notice exists, keep the lot as a separate award with a synthetic key. | `02_addresses/scrape.py`, `load.py` |
| **FR-11** | **Address collection and cleaning** | Build one office key per agency, scrape the agency address from award notices, clean/normalise it, and keep the raw and cleaned forms. | `02_addresses/addresses.py`, `clean.py` |
| **FR-12** | **Geocoding** | Convert cleaned addresses to WGS84 coordinates with a recorded precision (`street` / `full` / `locality`) and cache/resume so a rerun does not pay twice. | `03_geocode/geocode.py`, `convert_esri.py` |
| **FR-13** | **Idempotent database refresh** | Create/upgrade the schema, upsert addresses/agencies/awards, rebuild item lines, delete stale awards, and remove orphan agencies/addresses — safe to run repeatedly and safe to stop and resume. | `04_database/load.py` |
| **FR-14** | **Coverage and quality reporting** | Before writing, report how many agencies matched an address, how many have a point, how many addresses are unmatched, and which agencies will not appear on the map. | `load.py --dry-run`, `pipeline.py --dry-run` |

**Functional priorities**

- **Must have:** FR-01 to FR-07, FR-09, FR-13.
- **Should have:** FR-08, FR-10 to FR-12, FR-14.
- **Data policy:** the system is read-only for end users; all writes are batch loads from vetted source files.

---

### 2.2 Business Constraints

These are the rules the data must satisfy regardless of which screen or script touches it. They come from the procurement domain (an award is a legal, published act identified by a bid and an award reference) and from known PhilGEPS data-quality failure modes. The "Enforcement" column states where each rule lives today; "Embed in the DB as" states the constraint the schema must carry.

#### 2.2.1 Scope and domain constraints

| ID | Business constraint | Why it matters | Embed in the DB as | Enforcement today |
|----|---------------------|----------------|--------------------|-------------------|
| **BC-01** | Only **awarded** procurement is stored. A notice that is planned, open, failed, or cancelled must not enter the database. | The product answers "who bought what", not "who is buying"; mixing statuses corrupts spend totals and comparisons. | `CHECK (status = 'Awarded')` or a `statuses` lookup table with a restricted domain. | ETL filter (`filter.py --status Awarded`, default) only. The column itself has no `CHECK`. |
| **BC-02** | Only **IT/ICT procurement categories** are in scope (the 23 UNSPSC families in `filter.py`). | Keeps the dataset a comparable technology-procurement slice. | `categories.scope = 'IT'` lookup table, or `CHECK (category IN (...))` via a reference table. | ETL filter and UNSPSC mapping; not in the schema. |
| **BC-03** | A deployment may be limited to one **geographic scope** (the committed dataset is NCR). | Regional deployments must not silently mix regions in one database. | Enforced by the load scope; optionally a `deployment_scope`/region check. | `filter.py --region`; not a table constraint. |
| **BC-04** | `classification` must be a recognised PH procurement classification: `Goods` or `Goods - General Support Services` (service-type goods). | Prevents free-text variants from splitting reports. | Lookup table `classifications(name)` + FK, or `CHECK`. | Loaded as received; observed values only. |
| **BC-05** | `category` must resolve to exactly one **UNSPSC family** (`unspsc_code`/`unspsc_segment`). | Category is a filter and an analytics dimension; two spellings of one family would split totals. | `categories(category PK, unspsc_code, unspsc_segment)` + FK (see §4.5.3). | `unspsc.py` at load time; the three columns are stored together but not keyed. |
| **BC-06** | Region / province / city values must use **one canonical spelling** per place (`Metro Manila`, not `METRO MANILA` or `Metro manila`). | Filters and per-region statistics group by exact string; variants create duplicate filter entries and split statistics. | `locations(city, province, region)` lookup + FK. | `filter.py` normalises new loads, but existing rows can still contain variants (the full CSV has both `Metro Manila` and `METRO MANILA`). |

#### 2.2.2 Identity and uniqueness constraints

| ID | Business constraint | Why it matters | Embed in the DB as | Enforcement today |
|----|---------------------|----------------|--------------------|-------------------|
| **BC-07** | An **award notice** is uniquely identified by `(bid_ref, award_no)`. The same award must never be stored twice. | Duplicate awards double-count spend and corrupt every aggregate. | `UNIQUE uq_contract_award (bid_ref, award_no)`. | **Implemented.** Also the key used by `ON DUPLICATE KEY UPDATE`. |
| **BC-08** | One **bid** may legitimately produce **several awards** (different winners/lots). They must remain separate rows, not be merged into one "contract". | Bid `41497` has three awards and two suppliers; merging would lose the real awardee and amount. | Composite key of BC-07; `award_no` participates in the key. | **Implemented** (schema + loader's per-award budget logic). |
| **BC-09** | An award reference must not be **copied from one lot to another** of the same bid. | The loader documents a real case (bid 50720) where a single notice number would have merged an antivirus lot into another award, producing a false winner and amount. | Award-specific rows keyed by `(bid_ref, award_no)`; `awardee` stored per award, not per bid. | Loader only fills blank award numbers when the bid has at most one notice, or when a scraped title clearly matches the item line. |
| **BC-10** | Every stored award must have an **award reference**. If the source has none, the system must create a **synthetic, detectable** key, never a fake PhilGEPS number. | The UI must not link to a non-existent PhilGEPS page, and reports must be able to exclude these lots. | `award_no NOT NULL`; format `{bid_ref}:NO-AWARD-NO-{n}` with a reserved marker. | **Implemented by the loader**; the UI detects `:NO-AWARD-NO-` and hides the award link. Column is nullable. |
| **BC-11** | `entity_key` (agency name + city) is unique — one row per procuring entity. | Prevents duplicate agencies/pins and duplicate filter entries. | `UNIQUE uq_entity_key (entity_key)`. | **Implemented.** |
| **BC-12** | A cleaned address string identifies exactly one address row. | Re-geocoding or reloading must update the existing address, not add a second pin at the same place. | `UNIQUE uq_clean_address (clean_address)`. | **Implemented.** |

#### 2.2.3 Relationship and cardinality constraints

| ID | Business constraint | Why it matters | Embed in the DB as | Enforcement today |
|----|---------------------|----------------|--------------------|-------------------|
| **BC-13** | Every award must belong to exactly **one procuring entity**; an award with no valid buyer must not exist. | An award without an agency cannot be placed on the map or attributed in spend reports. | `contracts.entity_id INT NOT NULL` + `FOREIGN KEY`. | FK exists; `entity_id` is **nullable** (gap). |
| **BC-14** | An agency has **at most one** office address; one address may serve **many** agencies (shared city hall, etc.). | The map must not show one agency at two pins, but must allow several agencies at one building. | `entities.address_id` single-valued FK; no unique on `address_id`. | **Implemented.** `address_id` nullable for agencies without a collected address. |
| **BC-15** | Every item line must belong to an existing award `(bid_ref, award_no)`; no orphan item lines. | Item search and price stats join items to awards; orphans would surface prices from no contract. | `FOREIGN KEY (bid_ref, award_no) REFERENCES contracts(bid_ref, award_no)` on `items`. | **Not declared.** Maintained only by `load.py` (items are rebuilt from the same rows). |
| **BC-16** | Deleting an award must delete its item lines; an agency or address is deleted only when nothing references it. | Prevents dangling items and prevents deleting an address still used by an agency. | `ON DELETE CASCADE` on the items FK; `RESTRICT` (default) on `entities.address_id` and `contracts.entity_id`; cleanup `DELETE … WHERE NOT EXISTS`. | Cleanup implemented in `load.py`; cascading is manual (items deleted first). |

#### 2.2.4 Value and domain-integrity constraints

| ID | Business constraint | Why it matters | Embed in the DB as | Enforcement today |
|----|---------------------|----------------|--------------------|-------------------|
| **BC-17** | All monetary amounts (`abc`, `budget`, `items.item_budget`) must be **non-negative**. | A negative budget is meaningless and would distort sums and price rankings. | `CHECK (abc >= 0)`, `CHECK (budget >= 0)`, `CHECK (item_budget >= 0)`. | Loader parses invalid values to `NULL`; no `CHECK` in shipped DDL. |
| **BC-18** | A **per-award budget must not exceed the bid's ABC**. | The ABC is the published ceiling; an award above it indicates a join/lookup error or a merged award. | `CHECK (budget IS NULL OR abc IS NULL OR budget <= abc)`. | Enforced indirectly by `compute_award_budgets()`; not a DB constraint. |
| **BC-19** | The **sum of all awards of a bid must not exceed the bid ABC** (awards partition the ceiling; they do not add a second ceiling). | Prevents a split bid from multiplying the contract value. | Trigger or generated summary table; at minimum a validation query before commit. | Loader detects reconciliation within 1% + ₱1 and falls back to ABC when line budgets are unreliable. |
| **BC-20** | `quantity` must be non-negative; a **unit price is only defined** when `quantity > 0` and `uom` is a true unit (`Unit`, `Piece`, …), never for `Lot`, `Set`, `Job`, `Package`, `Service`. | Dividing a lot budget by "1 lot" or comparing a bundle to a single item produces false price rankings. | `CHECK (quantity >= 0)`; keep `uom` on the line; the comparability rule is a data requirement, not a stored flag (the app computes it). | Enforced in the API (`NON_UNIT`, `BUNDLE_TERMS`, `comparable`), not in the DB. |
| **BC-21** | Coordinates must be valid: latitude in [-90, 90], longitude in [-180, 180], and both present or both absent. | Invalid coordinates place pins in the ocean or break bounding-box queries. | `CHECK (lat BETWEEN -90 AND 90 AND lon BETWEEN -180 AND 180)` and `CHECK ((lat IS NULL) = (lon IS NULL))`. | Geocoder output only; no `CHECK`. |
| **BC-22** | `geo_precision` must be from the controlled set produced by the geocoder (`street`, `full`, `locality`). | The UI uses precision to communicate confidence; a free-text value would be meaningless. | `CHECK (geo_precision IN ('street','full','locality'))` or a lookup table. | Loaded from the geocoder; no `CHECK`. |
| **BC-23** | Reference numbers must be canonical: digits only after trimming spreadsheet artifacts (`.0`), no spaces, no leading `Award`/`Bid` text in the stored value. | References are join keys and search keys; formatting variants would break joins and lookups. | `bid_ref`/`award_no` `NOT NULL` where applicable; ETL canonicalisation. | `filter.py` and `load.py` strip `.0` and whitespace; no format `CHECK`. |
| **BC-24** | Item lines must have a non-empty **name or description**. | A line nobody can identify is useless for search and comparison. | `CHECK (item_name IS NOT NULL OR item_desc IS NOT NULL)` (after trimming). | Loader drops lines where both are empty. |

#### 2.2.5 Amount-consistency (analytics) constraints

| ID | Business constraint | Why it matters | Embed in the DB as | Enforcement today |
|----|---------------------|----------------|--------------------|-------------------|
| **BC-25** | `abc` is **bid-wide**; `budget` is **award-specific**. The two must not be confused in reports. | Using the ABC for each award of a split bid overstates spend (e.g. 3 × ₱750,780 instead of ₱495,100 for bid 41497). | Two separate columns with documented meaning; `budget` initialised from the award's lines. | **Implemented** (`abc`, `budget`; see the dedicated section in §3.2). |
| **BC-26** | When line budgets are **not** a genuine breakdown (they repeat the whole contract amount on every line), the system must fall back to the ABC rather than sum them. | PhilGEPS frequently repeats the contract budget on each item row; summing would multiply the value. | Derived value stored in `contracts.budget`, not recomputed by the UI. | `compute_award_budgets()` validates the bid total against the ABC within `max(1%, ₱1)`. |
| **BC-27** | An award with **no matching item lines** in a split bid gets a budget of `0`, not a second copy of the ABC. | Reusing the ABC would double-count the bid ceiling. | Store `budget = 0` at load; read-side totals that must exclude such lots should use `budget` directly rather than the `COALESCE(... abc ...)` display fallback. | **Implemented** in `compute_award_budgets()`; the API's display fallback still shows the ABC when `budget` is 0 (by design for single-award rows). |

#### 2.2.6 Completeness, lifecycle, and access constraints

| ID | Business constraint | Why it matters | Embed in the DB as | Enforcement today |
|----|---------------------|----------------|--------------------|-------------------|
| **BC-28** | An agency appears on the map only if it has a **geocoded address**; an address without coordinates is still stored for follow-up. | A pin without a point cannot be drawn, but losing the address would lose the chance to geocode it later. | `lat`/`lon` nullable; map query filters `lat IS NOT NULL`. | **Implemented** (`/api/pins`, `/api/filters`). |
| **BC-29** | Every award must have the fields needed for reporting: `published`, `abc`, `category`, `entity_id`, `award_no`. | Missing values break ordering, filtering, totals, and the reference search. | `NOT NULL` on these columns (after backfilling known gaps). | Partially: `bid_ref`/`entity_key` are `NOT NULL`; the rest are nullable (gap). |
| **BC-30** | Every **awarded** award must have an `awardee`. | "Who won" is the core question; a blank winner is a data defect. 200 of 264 source rows have a name. | `awardee VARCHAR(255) NOT NULL` after backfill/`Unknown` policy. | Not enforced (gap). |
| **BC-31** | Reloading the same source file must **update, not duplicate** (idempotency). | The pipeline is documented as safe to stop, rerun, and reload. | Unique keys (`uq_clean_address`, `uq_entity_key`, `uq_contract_award`) + upsert; item lines rebuilt in a transaction. | **Implemented.** |
| **BC-32** | Removing a row from the source must remove it from the database on the next load (no stale pins/awards). | Otherwise the map shows awards that no longer exist. | Cleanup deletes stale contracts, orphan entities, and unused addresses; FKs restrict the order. | **Implemented** in `load.py`. |
| **BC-33** | Only **public procurement data** is stored; no personal data, and the database is never exposed to end users. | Transparency data must not become a privacy or attack surface. | Schema holds organization names only; access limited to localhost; API is read-only. | Credentials via `DB_PASS`; API issues only `SELECT`. The README grants the app user `ALL`, so a read-only API user is the remaining hardening step. |

#### 2.2.7 Embedding the currently unenforced rules

Several constraints above are currently guaranteed only by the ETL. If the database must **enforce** them independently (e.g. for direct SQL updates or a future admin UI), apply this hardening after cleaning the existing rows. The full version is in §4.5.2; the business-rule subset is:

```sql
-- Identity and relationships (BC-10, BC-13, BC-15, BC-16)
ALTER TABLE contracts MODIFY award_no VARCHAR(40) NOT NULL;
ALTER TABLE contracts MODIFY entity_id INT NOT NULL;
ALTER TABLE items     MODIFY award_no VARCHAR(40) NOT NULL;
ALTER TABLE items
  ADD CONSTRAINT fk_item_contract
  FOREIGN KEY (bid_ref, award_no) REFERENCES contracts (bid_ref, award_no)
  ON UPDATE CASCADE ON DELETE CASCADE;

-- Domains and ranges (BC-01, BC-17 to BC-19, BC-21, BC-22, BC-24)
ALTER TABLE contracts
  ADD CONSTRAINT chk_status   CHECK (status IN ('Awarded')),
  ADD CONSTRAINT chk_amounts  CHECK (abc >= 0 AND budget >= 0 AND budget <= abc);
ALTER TABLE items
  ADD CONSTRAINT chk_item_amounts CHECK (quantity >= 0 AND (item_budget IS NULL OR item_budget >= 0)),
  ADD CONSTRAINT chk_item_text    CHECK (TRIM(COALESCE(item_name,'')) <> '' OR TRIM(COALESCE(item_desc,'')) <> '');
ALTER TABLE addresses
  ADD CONSTRAINT chk_coords CHECK (
    (lat IS NULL AND lon IS NULL) OR
    (lat BETWEEN -90 AND 90 AND lon BETWEEN -180 AND 180)
  ),
  ADD CONSTRAINT chk_precision CHECK (geo_precision IN ('street','full','locality'));

-- Least privilege for the read-only API (BC-33)
CREATE USER 'philgeps_ro'@'localhost' IDENTIFIED BY '...';
GRANT SELECT ON philgeps.* TO 'philgeps_ro'@'localhost';
```

`BC-19` (sum of awards ≤ bid ABC) is an aggregate rule, so a `CHECK` cannot express it. Enforce it with a validation query in the loader and, if direct writes are allowed, a `BEFORE INSERT/UPDATE` trigger that compares the new amount with the bid's ABC and the sum of the bid's other awards.

**Validation queries for the constraint audit** (each should return zero rows):

```sql
-- BC-18: award above the bid ceiling
SELECT bid_ref, award_no, abc, budget FROM contracts
WHERE budget > abc;

-- BC-19: awards of one bid exceed the bid ceiling
SELECT bid_ref, MAX(abc) AS abc,
       SUM(COALESCE(budget, 0)) AS awarded
FROM contracts
GROUP BY bid_ref
HAVING awarded > abc * 1.01 + 1;

-- BC-17 / BC-20: impossible amounts or quantities
SELECT * FROM items WHERE quantity < 0 OR item_budget < 0;

-- BC-15: orphan item lines
SELECT i.* FROM items i
LEFT JOIN contracts c
  ON c.bid_ref = i.bid_ref AND c.award_no <=> i.award_no
WHERE c.id IS NULL;

-- BC-30: awarded rows without a winner
SELECT bid_ref, award_no FROM contracts WHERE awardee IS NULL OR awardee = '';
```


---

## 3. Database Design

### 3.1 Entity-Relationship Diagram (ERD)

The operational database has four entities. `ADDRESSES` stores one geocoded office location per normalized address string, `ENTITIES` stores the buying agency (procuring entity), `CONTRACTS` stores one row per **award notice** (not per bid), and `ITEMS` stores the individual item/lot lines belonging to an award.

#### 3.1.1 Chen Diagram (conceptual ERD)

Chen notation: **rectangles** = entity sets, **diamonds** = relationships, **ovals** = attributes, <u>underlined</u> = key attribute. A **double line** means **total participation** (every instance of that entity participates in the relationship); a **single line** means **partial participation**. Cardinality is shown as `1` / `N` on the relationship edges.

```mermaid
flowchart LR
    %% ===== Entity sets =====
    ADDR[ADDRESS]
    ENT[ENTITY]
    CON[CONTRACT / AWARD]
    ITM[ITEM]

    %% ===== Relationships =====
    R1{LOCATED_AT}
    R2{AWARDS}
    R3{CONTAINS}

    %% ===== ADDRESS attributes =====
    a_id([<u>id</u>])
    a_clean([<u>clean_address</u>])
    a_raw([raw_address])
    a_lat([lat])
    a_lon([lon])
    a_prec([geo_precision])

    a_id --- ADDR
    a_clean --- ADDR
    a_raw --- ADDR
    a_lat --- ADDR
    a_lon --- ADDR
    a_prec --- ADDR

    %% ===== ENTITY attributes =====
    e_id([<u>id</u>])
    e_key([<u>entity_key</u>])
    e_name([name])
    e_city([city])
    e_region([region])
    e_prov([province])
    e_addr([address_id])

    e_id --- ENT
    e_key --- ENT
    e_name --- ENT
    e_city --- ENT
    e_region --- ENT
    e_prov --- ENT
    e_addr --- ENT

    %% ===== CONTRACT attributes =====
    c_id([<u>id</u>])
    c_bid([<u>bid_ref, award_no</u>])
    c_awardee([awardee])
    c_eid([entity_id])
    c_title([title])
    c_unit([unit])
    c_class([classification])
    c_cat([category])
    c_unspsc([unspsc_code])
    c_seg([unspsc_segment])
    c_abc([abc])
    c_budget([budget])
    c_pub([published])
    c_status([status])

    c_id --- CON
    c_bid --- CON
    c_awardee --- CON
    c_eid --- CON
    c_title --- CON
    c_unit --- CON
    c_class --- CON
    c_cat --- CON
    c_unspsc --- CON
    c_seg --- CON
    c_abc --- CON
    c_budget --- CON
    c_pub --- CON
    c_status --- CON

    %% ===== ITEM attributes =====
    i_id([<u>id</u>])
    i_bid([bid_ref])
    i_aw([award_no])
    i_name([item_name])
    i_desc([item_desc])
    i_qty([quantity])
    i_uom([uom])
    i_bud([item_budget])

    i_id --- ITM
    i_bid --- ITM
    i_aw --- ITM
    i_name --- ITM
    i_desc --- ITM
    i_qty --- ITM
    i_uom --- ITM
    i_bud --- ITM

    %% ===== Relationship links + cardinality =====
    %% R1: ADDRESS 1 --- LOCATED_AT --- N ENTITY (both partial)
    ADDR ---|"1, partial"| R1
    R1 ---|"N, partial"| ENT

    %% R2: ENTITY 1 --- AWARDS --- N CONTRACT (entity partial, contract partial in schema)
    ENT ---|"1, partial"| R2
    R2 ---|"N, partial"| CON

    %% R3: CONTRACT 1 === CONTAINS === N ITEM (total on both sides by business rule)
    CON ===|"1, total"| R3
    R3 ===|"N, total"| ITM
```

**Participation (total / partial)**

| Relationship | Entity | Participation | Cardinality | Rationale |
|---|---|---:|---:|---|
| **LOCATED_AT** (R1) | `ADDRESS` | **Partial** | 1 | An address may exist in the geocoding table before any entity is linked to it, and an address can remain after an agency is removed (until cleanup). |
| **LOCATED_AT** (R1) | `ENTITY` | **Partial** | N | An entity has at most one address, but `address_id` may be `NULL` when the office address could not be scraped or geocoded. |
| **AWARDS** (R2) | `ENTITY` | **Partial** | 1 | An entity may exist with zero awards (e.g. loaded agency with no matching contract row yet, or before deletion cleanup). |
| **AWARDS** (R2) | `CONTRACT` | **Partial** (schema) / **Total** (business rule) | N | BC-13 requires every award to belong to a valid procuring entity, but `contracts.entity_id` is nullable in the shipped schema. Marked **total** in the intended design (BC-13 / §2.2.7); **partial** in the deployed DDL. |
| **CONTAINS** (R3) | `CONTRACT` | **Total** (business rule) | 1 | An award notice is meaningful because it awards one or more item/lot lines; the loader drops rows with no item name and no description. |
| **CONTAINS** (R3) | `ITEM` | **Total** (business rule) | N | Every item line belongs to an award identified by `(bid_ref, award_no)`. This is total by business rule, though the FK is not declared in the shipped schema (BC-15). |

> **Reading the double lines:** `CONTRACT === CONTAINS === ITEM` uses thick edges to show total participation on both sides. `ADDRESS --- LOCATED_AT --- ENTITY` and `ENTITY --- AWARDS --- CONTRACT` use single edges for partial participation. Where the shipped schema is weaker than the business rule, the table states both.

#### 3.1.2 Crow's Foot ERD (implementation view)

The crow's foot diagram below shows the same model in implementation-oriented notation (PK/FK, column types, nullability), which maps directly to the MySQL tables.

```mermaid
erDiagram
    ADDRESSES ||--o{ ENTITIES : "is the office of"
    ENTITIES  ||--o{ CONTRACTS : "awards"
    CONTRACTS ||..o{ ITEMS : "contains (bid_ref + award_no)"

    ADDRESSES {
        int     id PK
        varchar clean_address UK "NOT NULL"
        text    raw_address
        double  lat
        double  lon
        varchar geo_precision
    }

    ENTITIES {
        int     id PK
        varchar entity_key UK "NOT NULL, PE | CITY"
        varchar name
        varchar city
        varchar region
        varchar province
        int     address_id FK
    }

    CONTRACTS {
        int      id PK
        varchar  bid_ref "NOT NULL"
        varchar  award_no "unique with bid_ref"
        varchar  awardee
        int      entity_id FK
        text     title
        varchar  unit
        varchar  classification
        varchar  category
        varchar  unspsc_code
        varchar  unspsc_segment
        decimal  abc
        decimal  budget
        date     published
        varchar  status
    }

    ITEMS {
        int     id PK
        varchar bid_ref "NOT NULL"
        varchar award_no
        varchar item_name
        text    item_desc
        decimal quantity
        varchar uom
        decimal item_budget
    }
```

**Relationships and cardinalities**

| # | Relationship | Entities | Cardinality | Parent participation | Child participation | Meaning |
|---|--------------|---------|-------------|----------------------|---------------------|---------|
| R1 | LOCATED_AT | `addresses` : `entities` | 1 : 0..N | Partial (an address may have no linked entity) | Partial (`address_id` may be `NULL`) | One geocoded address can host several agencies; an agency has at most one office address. |
| R2 | AWARDS | `entities` : `contracts` | 1 : 0..N | Partial (an entity may have no awards) | Partial in schema / total by BC-13 (`entity_id` nullable in DDL) | A procuring entity publishes zero or more award notices. |
| R3 | CONTAINS | `contracts` : `items` | 1 : 1..N (rule) / 0..N (schema) | Total by rule (an award has line items) | Total by rule (`bid_ref` + `award_no` identify the owning award) | One award notice has one or more item/lot lines; linked by the natural key `(bid_ref, award_no)`, not a declared FK. |

**Why `(bid_ref, award_no)` instead of a contract surrogate id in `items`?**
PhilGEPS identifies an award notice by bid reference + award reference. The loader rebuilds item lines from the CSV and joins them to contracts on that pair. Using the natural key keeps the load idempotent and lets item rows arrive before/independently of contract rows. The trade-off is that referential integrity for R3 is enforced by the ETL, not by InnoDB.

**Other business rules visible in the schema**

- `contracts` is keyed by the pair `(bid_ref, award_no)`, because a single bid can be split into several awards with different awardees, budgets, and line items (e.g. bid `41497` in the sample data).
- An awarded lot whose award notice number is missing from the source is stored with a synthetic key `{bid_ref}:NO-AWARD-NO-{n}` so it stays a separate contract. The UI shows the bid reference instead of a PhilGEPS award link.
- `contracts.budget` is a **derived, per-award** value: the sum of that award's item budgets when the source breaks the budget down per line, otherwise the bid ABC. `abc` keeps the original bid-wide Approved Budget for the Contract.
- `addresses.clean_address` is the de-duplication key used by the geocoder; `raw_address` preserves the scraped original for audit.

---

### 3.2 Data Dictionary

The database uses `utf8mb4` (agency names and addresses contain `ñ` and other Unicode characters). Monetary values use `DECIMAL` so currency arithmetic is exact. The current implementation uses **natural/composite keys** (no surrogate `id` columns).

#### Table `addresses`

| Attribute | Data type | Null | Key / Constraint | Description |
|-----------|-----------|------|------------------|-------------|
| `clean_address` | `VARCHAR(500)` | No | PK | Normalized, geocoder-ready address produced by `02_addresses/clean.py` (e.g. `Sta. Catalina Street, Barangay Holy Spirit, Quezon City, Metro Manila, Philippines`). Natural key; one row per geocoded office location and the target of `entities.clean_address`. |
| `raw_address` | `TEXT` | Yes | — | Address exactly as scraped from the PhilGEPS award notice (kept for auditing the cleaning step). |
| `lat` | `DOUBLE` | Yes | part of `idx_addr_geo` | Latitude in WGS84, from the Esri geocoder or QGIS. `NULL` when the address was not geocoded. |
| `lon` | `DOUBLE` | Yes | part of `idx_addr_geo` | Longitude in WGS84. |
| `geo_precision` | `VARCHAR(20)` | Yes | — | Geocoder match quality: observed values `street`, `full`, `locality`. Displayed in the UI and used to judge pin accuracy. |

Index `idx_addr_geo (lat, lon)` supports the map's bounding-box query (`WHERE a.lat BETWEEN ... AND a.lon BETWEEN ...`).

#### Table `entities`

| Attribute | Data type | Null | Key / Constraint | Description |
|-----------|-----------|------|------------------|-------------|
| `entity_key` | `VARCHAR(500)` | No | PK | Derived natural key: `UPPER(PE name) \|\| ' \| ' \|\| UPPER(City/Municipality)`. Used to merge the office list, address file, and contract file during load. |
| `name` | `VARCHAR(300)` | Yes | — | Official procuring entity name, e.g. `BUREAU OF INTERNAL REVENUE  RR8A  - MAKATI CITY`. |
| `city` | `VARCHAR(150)` | Yes | — | City/Municipality of the office; one of the UI filters. |
| `region` | `VARCHAR(100)` | Yes | — | Administrative region, e.g. `NCR`. |
| `province` | `VARCHAR(150)` | Yes | — | Province, e.g. `Metro Manila`. |
| `clean_address` | `VARCHAR(500)` | Yes | FK → `addresses(clean_address)`, `idx_ent_addr` | Office address used for the map pin. `NULL` if no address was collected. FK is `ON UPDATE CASCADE ON DELETE SET NULL`. |

Index `idx_ent_addr (clean_address)` accelerates the `entities → addresses` join used by every map query.

#### Table `contracts`

One row per award notice. Bid-level columns are repeated across the awards of the same bid (see §3.3).

| Attribute | Data type | Null | Key / Constraint | Description |
|-----------|-----------|------|------------------|-------------|
| `bid_ref` | `VARCHAR(40)` | No | PK part 1, `idx_con_bid_ref` | PhilGEPS Bid Reference No. (e.g. `41497`). Not unique on its own because one bid may produce multiple awards. |
| `award_no` | `VARCHAR(40)` | No | PK part 2 (`bid_ref`, `award_no`) | PhilGEPS Award Reference No. (e.g. `18646`). A synthetic value `{bid_ref}:NO-AWARD-NO-{n}` is assigned by `load.py` when the source omits it, so every stored award has a stable award key. |
| `entity_key` | `VARCHAR(500)` | Yes | FK → `entities(entity_key)`, `idx_con_ent` | The buying agency. FK is `ON UPDATE CASCADE ON DELETE SET NULL`. |
| `awardee` | `VARCHAR(255)` | Yes | — | Winning supplier/organization. Resolved from the item row, the award-specific lookup, then the bid-wide lookup. |
| `title` | `TEXT` | Yes | — | Notice title as published (often lists every lot of the bid). |
| `unit` | `VARCHAR(500)` | Yes | — | Organizational unit parsed from the title suffix (`... - OFFICE NAME`), uppercased. Used only for display. |
| `classification` | `VARCHAR(100)` | Yes | — | PhilGEPS classification, observed: `Goods`, `Goods - General Support Services`. |
| `category` | `VARCHAR(150)` | Yes | — | Procurement category. Normally a UNSPSC family title (`Computer Equipment and Accessories`, `Software`, ...); falls back to a keyword-derived family when the source is blank. One of the UI filters. |
| `unspsc_code` | `VARCHAR(16)` | Yes | — | 8-digit UNSPSC family code derived by `unspsc.py` (e.g. `43210000`). |
| `unspsc_segment` | `VARCHAR(160)` | Yes | — | Segment label `code - title` (e.g. `43000000 - Information Technology Broadcasting and Telecommunications`). Used to roll categories up to a segment filter. |
| `abc` | `DECIMAL(16,2)` | Yes | — | Approved Budget for the Contract, bid-wide, in PHP. The first non-blank value of the bid is replicated to every row of that bid (`groupby("bid_ref").transform("first")`). |
| `budget` | `DECIMAL(16,2)` | Yes | — | Per-award amount computed by `compute_award_budgets()`: the sum of the award's own item budgets when the bid's line budgets are a genuine breakdown, otherwise the bid `abc` (0 for an award with no matching lines in a split bid). Used for map totals and comparisons. |
| `published` | `DATE` | Yes | `idx_con_published` | Publication date of the notice. Drives ordering in the UI and time-series analytics. |
| `status` | `VARCHAR(60)` | Yes | — | Bid notice status, observed value: `Awarded`. One of the UI filters. |

The composite primary key `(bid_ref, award_no)` identifies one award notice and makes the loader's `ON DUPLICATE KEY UPDATE` idempotent. `idx_con_published` supports "newest first" ordering; `idx_con_bid_ref` supports bid lookups and the item join.

#### `abc` vs `budget` — why there are two amount columns

| | `abc` | `budget` |
|---|---|---|
| Meaning | Approved Budget for the Contract: the bid's published ceiling | The amount the application attributes to one award notice |
| Scope | One value per **bid** (`bid_ref`) | One value per **award** (`bid_ref`, `award_no`) |
| Origin | Source column `Approved Budget for the Contract (ABC)`, first non-blank row | Derived by `load.py` |
| When item budgets are trustworthy | Published ABC | Sum of that award's `items.item_budget` |
| When they are not | Published ABC | Copy of `abc`; for a split bid, the first award gets the matched lines and unmatched awards get `0` |

**How the loader decides.** It sums all item budgets of a bid and compares the total with the bid ABC, allowing `max(1% of ABC, ₱1)`. If the total matches, the item budgets are a genuine per-line breakdown, so each award's `budget` is the sum of its own lines (the awards partition the ABC). If it does not match, the item budgets are usually the whole-contract budget copied onto every line (a common PhilGEPS data issue); copying them would multiply the contract value, so `budget` stays at the ABC. Bids split across several awards are handled separately so each award keeps its own lines instead of repeating the ABC.

**Worked example (bid `41497` in §6):**

| award_no | abc | budget | Reason |
|----------|-----|--------|--------|
| 18646 | 750,780.00 | 323,400.00 | line: 30 toner × ₱10,780 |
| 18647 | 750,780.00 | 136,000.00 | line: 20 toner × ₱6,800 |
| 18648 | 750,780.00 | 35,700.00 | line: 60 flash drives × ₱595 |

All three awards show the same `abc` (the bid ceiling), but `budget` distinguishes what each award is actually worth: ₱495,100 in total.

**Read-side rule.** Every API amount uses `COALESCE(NULLIF(c.budget, 0), NULLIF(c.abc, 0), ib.total, 0)` (`contract_budget_expr()` in `main.py`): prefer the per-award `budget`, fall back to the bid `abc` when `budget` is 0/NULL, then to the sum of the item lines, then 0. The contract-detail endpoint also returns `derived = true` when the displayed `budget` is non-zero and differs from `abc`, so the UI can mark an award whose value was broken out per lot.

#### Table `items`

| Attribute | Data type | Null | Key / Constraint | Description |
|-----------|-----------|------|------------------|-------------|
| `bid_ref` | `VARCHAR(40)` | No | PK part 1, FK part 1 → `contracts(bid_ref, award_no)`, `idx_item_bid` | Bid reference of the parent award. |
| `award_no` | `VARCHAR(40)` | No | PK part 2, FK part 2 → `contracts(bid_ref, award_no)` | Award reference of the parent award. Together with `bid_ref`, identifies the owning contract/award row. |
| `line_no` | `INT` | No | PK part 3 (`bid_ref`, `award_no`, `line_no`) | Loader-assigned sequential line number (starting at 1) for each item row within the same award; used to uniquely identify a line because the source CSV has no native line-item identifier. |
| `item_name` | `VARCHAR(500)` | Yes | `idx_item_name (item_name(100))` | Item/lot name from PhilGEPS, e.g. `Printer or facsimile toner`. Prefix index supports autocomplete `LIKE 'x%'`. |
| `item_desc` | `TEXT` | Yes | — | Free-text item description/specification. |
| `quantity` | `DECIMAL(18,4)` | Yes | — | Quantity procured. Four decimals because the source occasionally carries fractional quantities. |
| `uom` | `VARCHAR(60)` | Yes | — | Unit of measure (`Piece`, `Unit`, `Lot`, `Box`, ...). Determines whether a per-unit price is meaningful. |
| `item_budget` | `DECIMAL(18,2)` | Yes | — | Budget allocated to this line, in PHP. The app divides by `quantity` to derive a comparable unit price when `uom` is a true unit. |

`items` has a declared composite foreign key `fk_items_contract (bid_ref, award_no) REFERENCES contracts(bid_ref, award_no) ON UPDATE CASCADE ON DELETE CASCADE`, so item lines cannot outlive their parent award and are removed automatically when an award is deleted/rebuilt.

---

### 3.3 Normalization Steps Applied

#### 3.3.1 Functional dependencies

Notation: `X → Y` means X functionally determines Y. Candidate keys are underlined conceptually.

**addresses**
- `id → {clean_address, raw_address, lat, lon, geo_precision}`
- `clean_address → {id, raw_address, lat, lon, geo_precision}` (candidate key)

**entities**
- `id → {entity_key, name, city, region, province, address_id}`
- `entity_key → {id, name, city, region, province, address_id}` (candidate key)

**contracts**
- `id → {bid_ref, award_no, awardee, entity_id, title, unit, classification, category, unspsc_code, unspsc_segment, abc, budget, published, status}`
- `(bid_ref, award_no) → all non-key attributes` (candidate key, enforced by `uq_contract_award`)
- `bid_ref → {entity_id, title, unit, classification, category, unspsc_code, unspsc_segment, abc, published, status}` (bid-level attributes; see the 2NF discussion)

**items**
- `id → {bid_ref, award_no, item_name, item_desc, quantity, uom, item_budget}`
- `(bid_ref, award_no, item_name, item_desc, quantity, uom, item_budget)` is a superkey of the loaded snapshot, but not a stable key across duplicate lots, so `id` is the primary key.

#### 3.3.2 First Normal Form (1NF) — applied

1NF requires atomic attribute values and no repeating groups.

Before normalization, one source CSV row represented **both** a contract and an item line: bid-level fields and item fields (`Item/Lot Name`, `Item/Lot Description`, `Quantity`, `Unit of Measure`, `Item Budget`) sat side by side, and a bid with 12 lots produced 12 nearly identical contract rows.

`load.py` performs the 1NF transformation:

1. Item fields are projected out of the contract rows into the separate `items` relation (`load.py`, "item lines: one row per item/lot").
2. Each item line becomes its own row with single-valued attributes; there is no `item1, item2, ... itemN` group anywhere.
3. Contract rows are then de-duplicated to one row per `(bid_ref, award_no)`.

The result has no repeating groups, and every column holds one scalar value.

#### 3.3.3 Second Normal Form (2NF) — applied

2NF requires every non-key attribute to depend on the **whole** candidate key, not part of it.

The loader changes the contract identity from `bid_ref` (one row per bid) to the composite `(bid_ref, award_no)` (one row per award notice). This was necessary because a bid may be split into several awards with different winners and budgets; storing them as one row would have required repeated award groups. With the composite key:

- `awardee` and `budget` depend on the full pair `(bid_ref, award_no)` — the same bid can have different awardees/budgets.
- `items` stores its item-specific attributes with `(bid_ref, award_no)` as the owner key; no item attribute depends on only one of the two.

**Documented exception:** the bid-level attributes (`entity_id`, `title`, `unit`, `classification`, `category`, `unspsc_*`, `abc`, `published`, `status`) depend on `bid_ref` alone. They are repeated on every award row of the same bid. This is a deliberate denormalization that keeps the API's hot query path (`contracts ⋈ entities ⋈ addresses`) free of an extra join and mirrors the PhilGEPS feed, where each notice row repeats this information. A strict 2NF/3NF split is shown in §3.3.5.

#### 3.3.4 Third Normal Form (3NF) — applied

3NF requires no non-key attribute to depend transitively on the key (i.e. for every FD `X → Y`, X is a superkey, or Y is prime).

The important 3NF step already applied is the extraction of the address:

- Before: `contract/entity → address text → latitude/longitude`. Coordinates would be repeated on every contract and would depend on the address, not on the contract.
- After: `entities.address_id → addresses.{clean_address, lat, lon, geo_precision}`. The address is stored once, and every agency/contract reaches the coordinates through the FK. This removes the transitive dependency `entity → address → coordinates` from the contract relation.

Similarly, item lines are in their own relation, so item attributes no longer depend transitively on a contract attribute.

**Remaining controlled redundancy (and how to remove it):**

| Relation | Transitive dependency | Why it is kept in the shipped DB | Removal |
|----------|----------------------|----------------------------------|---------|
| `entities` | `city → province → region` | The three values arrive together from the source and are all used as independent UI filters; keeping them avoids a join on every filter/masterlist query. | Create `locations(id, city, province, region)` and reference it from `entities`. |
| `contracts` | `category → unspsc_code → unspsc_segment` | The pair is derived once during load by `unspsc.py` and is never updated independently; storing it with the contract makes category/segment aggregation a single-table scan. | Create `categories(category PK, unspsc_code, unspsc_segment)` and reference it from `contracts`. |
| `contracts` | `bid_ref → bid-level attributes` (partial dependency on the composite key) | One award notice per API card; avoids a self-join for the dominant read pattern. | Create `bids(bid_ref PK, ...)` and `awards(award_no, bid_ref, awardee, budget, ...)`; make the API join them. |

With those three lookup/split tables applied, the schema is in 3NF **and** BCNF: in each remaining relation every determinant is a candidate key. §4.5.3 provides DDL for the two lookup tables; the `bids`/`awards` split is described there as the optional step that also removes the 2NF exception.

#### 3.3.5 Normalization summary

| Step | Before | After | Anomaly removed |
|------|--------|-------|-----------------|
| 1NF | Contract row + item fields + repeated lots | `contracts` + `items` | Repeating groups, multi-valued columns |
| 2NF | One contract row per bid (awards merged) | One contract row per `(bid_ref, award_no)`; item lines keyed to the award | Update anomaly: changing one awardee would overwrite other awards of the same bid |
| 3NF | Address text and coordinates on the entity/contract | `addresses` referenced by `entities.address_id` | Update anomaly: changing one office's coordinates would require touching every contract row |
| 3NF (optional) | `city/province/region` and `category/unspsc` inline | `locations`, `categories` lookup tables | Transitive dependencies; inconsistent region/category spellings |

---

## 4. Implementation

### 4.1 Database System Overview

| Item | Choice |
|------|--------|
| DBMS | **MySQL 8.x** (server), InnoDB storage engine |
| Character set / collation | `utf8mb4` / `utf8mb4_unicode_ci` |
| Database name | `philgeps` |
| Application user | `philgeps_app@localhost`, granted `ALL ON philgeps.*` |
| Driver | **PyMySQL** (pure-Python, used by both the loader and the API) |
| Credentials | `DB_PASS` environment variable; never committed. `DB_HOST`, `DB_USER`, `DB_NAME` can override the defaults. |
| Data model | Relational (tables, PK/FK, unique/check-style constraints, indexes) |

**Why MySQL/InnoDB for this project**

- The data is naturally tabular and highly relational: agencies → contracts → items, with a strong need for exact joins and currency sums.
- InnoDB gives ACID transactions, foreign keys, and row-level locking, which matter for the rebuild/upsert load pattern.
- `DECIMAL` avoids floating-point errors in peso amounts.
- `utf8mb4` correctly stores Philippine place names (`Barangay Piñahan`).
- MySQL is free, runs locally, and integrates directly with the Python/FastAPI stack through PyMySQL. The dataset (hundreds of awards, one region slice) is far below the scale where a distributed or document store would help.

### 4.2 Software Architecture and Position of the Database

The database is the **single persistent system of record** in the middle of a batch ETL pipeline and a read-only web API. It is not exposed to the browser directly; every read goes through FastAPI, and every write goes through the loader.

```text
┌──────────────────────────┐
│ PhilGEPS raw dump (CSV)  │
└────────────┬─────────────┘
             │ 01_prepare/filter.py  (keep awarded IT contracts)
             ▼
┌──────────────────────────┐      ┌───────────────────────────────┐
│ contracts.csv            │◄─────┤ 02_addresses/ (scrape, clean) │
│ addresses_clean.csv      │      │ 03_geocode/ (Esri / QGIS)     │
│ geocoded_addresses.csv   │      └───────────────────────────────┘
└────────────┬─────────────┘
             │ 04_database/load.py  ── the ONLY writer ──
             ▼
┌──────────────────────────────────────────────────────────────┐
│                  MySQL 8 / InnoDB  (philgeps)                │
│  addresses ──< entities ──< contracts ──< items (logical)    │
│  PK/FK, UNIQUE(bid_ref,award_no), indexes, transactions      │
└────────────┬─────────────────────────────────────────────────┘
             │ SELECT (parameterized, connection per request, DictCursor)
             ▼
┌──────────────────────────────────────────────────────────────┐
│ 05_app/main.py — FastAPI (read-only API)                     │
│ /api/filters  /api/pins  /api/pins/{id}/contracts            │
│ /api/items/pins  /api/items/compare  /api/items/suggest      │
└────────────┬─────────────────────────────────────────────────┘
             │ HTTP + JSON (GeoJSON FeatureCollections)
             ▼
┌──────────────────────────────────────────────────────────────┐
│ Browser SPA: 05_app/web/ (index.html, script.js, styles.css) │
│ MapLibre/Leaflet-style map, filter panel, item search,       │
│ price comparison, contract drawer                            │
└──────────────────────────────────────────────────────────────┘

Orchestration: pipeline.py runs stages 01 → 02 → 03 → 04 → 05 in order.
```

**Position and access pattern**

- **Central but private:** only `localhost` is used; the DB is never internet-facing.
- **Write path:** batch, single-writer. `load.py` reads three CSVs, executes `schema.sql`, applies idempotent migrations, and performs `INSERT ... ON DUPLICATE KEY UPDATE` plus targeted `DELETE` cleanup. `pipeline.py` invokes it as the final pipeline stage.
- **Read path:** read-only, request-scoped. `main.py` opens a PyMySQL connection per request (simple and safe under reloads), uses `DictCursor`, and always passes values as parameters (`%s`) rather than string interpolation.
- **No ORM:** SQL is written explicitly, which keeps the geospatial aggregation, window-free statistics, and dynamic filter builder transparent.
- **Analytics location:** the API does light aggregation in SQL (COUNT/SUM/GROUP BY, bounding boxes) and heavier text matching, median, and comparability rules in Python (`fetch_rows`, `summarize`, `price_summaries`). The DB does not implement the search ranking itself.

### 4.3 Components with Direct Integration to the Database

| Component | File | Integration type | What it does |
|-----------|------|------------------|--------------|
| ETL loader | `04_database/load.py` | Read + write (DDL, DML, transactions) | Creates/upgrades tables, upserts addresses, entities, contracts; rebuilds items; deletes stale rows and orphan agencies/addresses. Only component with write privileges in normal operation. |
| Pipeline orchestrator | `pipeline.py` | Indirect (executes `load.py`) | Runs all stages in order; `--dry-run` stops before writing. |
| Web API | `05_app/main.py` | Read-only | Executes the filter, map-pin, contract-detail, item-search, compare, and autocomplete queries. |
| Database schema | `04_database/schema.sql` | DDL | Executed by `load.py` on every run (`CREATE TABLE IF NOT EXISTS`), followed by idempotent `ALTER TABLE` migrations for older databases. |
| Reference classifier | `unspsc.py` | No DB access | Produces `category`, `unspsc_code`, `unspsc_segment` values that the loader writes. |
| Source data files | `04_database/*.csv` | Bulk input | `contracts.csv`, `addresses_clean.csv`, `geocoded_addresses.csv`; read by the loader. Not database components, but the direct upstream integration. |
| MySQL client / admin | `mysql` CLI | Administrative | Database and user creation, backups, manual inspection. |

The browser **never** connects to MySQL; it only calls the FastAPI endpoints listed in §4.2.

### 4.4 Other Database Models Used

**None.** The implementation uses only the relational model. No document, key-value, graph, column-family, or native spatial database is used.

Justification for staying relational (and for not adding a spatial database):

- Every display unit is a join of agencies, awards, and line items; referential joins and exact `SUM`/`AVG` over `DECIMAL` money are the core operations.
- The geographic component is a single point per office (latitude/longitude) plus a bounding-box filter and distance-free map display. Storing `lat`/`lon` as `DOUBLE` with a `(lat, lon)` index is sufficient at this scale; a GIS engine (PostGIS, spatially enabled MySQL) would add operational cost without changing any query in the application.
- Full-text product search deliberately runs in Python so that synonyms, typo tolerance, plural handling, and "is this price comparable?" business rules can be expressed and unit-tested in the language of the API. A document/search engine would duplicate that logic.
- The dataset is small (≈264 award rows, 154 bids, 264 item lines, 57 agencies), so the relational engine handles all analytics without a warehouse.

### 4.5 DDL Scripts

#### 4.5.1 Database and schema (consolidated, final state)

This is the complete schema as it exists after `load.py` has applied its migrations. It is safe to re-run.

```sql
-- Run once as an administrator (from README.md):
-- CREATE DATABASE philgeps CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- CREATE USER 'philgeps_app'@'localhost' IDENTIFIED BY 'your-own-password';
-- GRANT ALL ON philgeps.* TO 'philgeps_app'@'localhost';

CREATE TABLE IF NOT EXISTS addresses (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  clean_address VARCHAR(500) NOT NULL,
  raw_address   TEXT,
  lat           DOUBLE,
  lon           DOUBLE,
  geo_precision VARCHAR(20),
  UNIQUE KEY uq_clean_address (clean_address),
  KEY idx_addr_geo (lat, lon)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS entities (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  entity_key VARCHAR(500) NOT NULL,
  name       VARCHAR(300),
  city       VARCHAR(150),
  region     VARCHAR(100) NULL,
  province   VARCHAR(150) NULL,
  address_id INT NULL,
  UNIQUE KEY uq_entity_key (entity_key),
  KEY idx_ent_addr (address_id),
  FOREIGN KEY (address_id) REFERENCES addresses(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS contracts (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  bid_ref        VARCHAR(40) NOT NULL,
  award_no       VARCHAR(40),
  awardee        VARCHAR(255),
  entity_id      INT NULL,
  title          TEXT,
  unit           VARCHAR(500),
  classification VARCHAR(100),
  category       VARCHAR(150),
  unspsc_code    VARCHAR(16),
  unspsc_segment VARCHAR(160),
  abc            DECIMAL(16,2),
  budget         DECIMAL(16,2),
  published      DATE,
  status         VARCHAR(60),
  KEY idx_con_bid_ref (bid_ref),
  UNIQUE KEY uq_contract_award (bid_ref, award_no),
  KEY idx_con_ent (entity_id),
  KEY idx_con_published (published),
  FOREIGN KEY (entity_id) REFERENCES entities(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS items (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  bid_ref     VARCHAR(40) NOT NULL,
  award_no    VARCHAR(40),
  item_name   VARCHAR(500),
  item_desc   TEXT,
  quantity    DECIMAL(18,4),
  uom         VARCHAR(60),
  item_budget DECIMAL(18,2),
  KEY idx_item_bid (bid_ref),
  KEY idx_item_bid_award (bid_ref, award_no),
  KEY idx_item_name (item_name(100))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

**Constraint inventory**

| Constraint | Table | Purpose |
|------------|-------|---------|
| `PRIMARY KEY` | all four | Surrogate row identity; required by InnoDB. |
| `UNIQUE uq_clean_address` | `addresses` | One row per normalized address; enables `ON DUPLICATE KEY UPDATE` on reload. |
| `UNIQUE uq_entity_key` | `entities` | One row per (agency, city); idempotent agency upsert. |
| `UNIQUE uq_contract_award` | `contracts` | One row per award notice; the key the loader upserts on; also the logical parent key of `items`. |
| `FOREIGN KEY address_id` | `entities` | An agency cannot reference a non-existent address; prevents deleting an address still in use. |
| `FOREIGN KEY entity_id` | `contracts` | An award cannot reference a non-existent agency. |
| `NOT NULL` | `addresses.clean_address`, `entities.entity_key`, `contracts.bid_ref`, `items.bid_ref` | Natural keys and business identifiers must be present. |
| `CHECK` | — | The current schema declares none. Validity (`quantity > 0`, `abc >= 0`, allow-listed `status`) is enforced by the loader; §4.5.2 shows the optional `CHECK` constraints if the MySQL version supports them (8.0.16+). |

#### 4.5.2 Idempotent migration statements executed by `load.py`

`schema.sql` is the bootstrap script; `load.py` then upgrades older databases. Each `ALTER` is guarded by an `information_schema` check (column/index exists?) so re-running the loader is safe. These are the exact operations, included because they are part of the deployed DDL:

```sql
-- entities: region/province added for older databases
ALTER TABLE entities ADD COLUMN region   VARCHAR(100) NULL;
ALTER TABLE entities ADD COLUMN province VARCHAR(150) NULL;

-- contracts: awardee, per-award budget, UNSPSC columns
ALTER TABLE contracts ADD COLUMN awardee VARCHAR(255) NULL AFTER award_no;
ALTER TABLE contracts ADD COLUMN budget  DECIMAL(16,2) NULL AFTER abc;
UPDATE contracts SET budget = abc WHERE budget IS NULL;
ALTER TABLE contracts ADD COLUMN unspsc_code    VARCHAR(16)  NULL AFTER category;
ALTER TABLE contracts ADD COLUMN unspsc_segment VARCHAR(160) NULL AFTER unspsc_code;
ALTER TABLE contracts MODIFY COLUMN unit VARCHAR(500) NULL;

-- one row per award notice instead of one per bid
ALTER TABLE contracts DROP INDEX uq_bid_ref;                       -- legacy key
ALTER TABLE contracts ADD INDEX idx_con_bid_ref (bid_ref);
ALTER TABLE contracts ADD UNIQUE INDEX uq_contract_award (bid_ref, award_no);

-- items: tag each line with its award notice
ALTER TABLE items ADD COLUMN award_no VARCHAR(40) NULL AFTER bid_ref;
UPDATE items i
JOIN contracts c ON c.bid_ref = i.bid_ref
SET i.award_no = c.award_no
WHERE i.award_no IS NULL OR i.award_no = '';
ALTER TABLE items ADD INDEX idx_item_bid_award (bid_ref, award_no);
```

Optional integrity hardening (not currently deployed):

```sql
-- Enforce R3: item lines must belong to an existing award notice.
-- award_no must be NOT NULL for this to be enforceable.
ALTER TABLE contracts MODIFY award_no VARCHAR(40) NOT NULL;
ALTER TABLE items MODIFY award_no VARCHAR(40) NOT NULL;
ALTER TABLE items
  ADD CONSTRAINT fk_item_contract
  FOREIGN KEY (bid_ref, award_no)
  REFERENCES contracts (bid_ref, award_no)
  ON UPDATE CASCADE ON DELETE CASCADE;

-- Domain checks (MySQL 8.0.16+ enforces CHECK constraints).
ALTER TABLE contracts
  ADD CONSTRAINT chk_contract_amounts CHECK (abc >= 0 AND (budget IS NULL OR budget >= 0));
ALTER TABLE items
  ADD CONSTRAINT chk_item_amounts CHECK (quantity >= 0 AND (item_budget IS NULL OR item_budget >= 0));
ALTER TABLE addresses
  ADD CONSTRAINT chk_address_coords CHECK (
    (lat IS NULL AND lon IS NULL) OR
    (lat BETWEEN -90 AND 90 AND lon BETWEEN -180 AND 180)
  );
```

#### 4.5.3 Optional strict-3NF lookup tables

These are the DDL changes that remove the transitive dependencies described in §3.3.4. They are **not** part of the shipped application, whose queries read the denormalized columns directly.

```sql
-- Remove city -> province -> region from entities.
CREATE TABLE locations (
  id       INT AUTO_INCREMENT PRIMARY KEY,
  city     VARCHAR(150) NOT NULL,
  province VARCHAR(150),
  region   VARCHAR(100),
  UNIQUE KEY uq_location (city, province, region)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE entities ADD COLUMN location_id INT NULL;
-- backfill:
INSERT INTO locations (city, province, region)
SELECT DISTINCT city, province, region FROM entities
WHERE city IS NOT NULL
ON DUPLICATE KEY UPDATE city = VALUES(city);
UPDATE entities e JOIN locations l
  ON l.city <=> e.city AND l.province <=> e.province AND l.region <=> e.region
SET e.location_id = l.id;
ALTER TABLE entities
  ADD CONSTRAINT fk_entity_location FOREIGN KEY (location_id) REFERENCES locations(id);
ALTER TABLE entities DROP COLUMN city, DROP COLUMN province, DROP COLUMN region;

-- Remove category -> unspsc_code -> unspsc_segment from contracts.
CREATE TABLE categories (
  category       VARCHAR(150) PRIMARY KEY,
  unspsc_code    VARCHAR(16),
  unspsc_segment VARCHAR(160)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO categories (category, unspsc_code, unspsc_segment)
SELECT category, MAX(unspsc_code), MAX(unspsc_segment)
FROM contracts
WHERE category IS NOT NULL
GROUP BY category
ON DUPLICATE KEY UPDATE unspsc_code = VALUES(unspsc_code);
ALTER TABLE contracts
  ADD CONSTRAINT fk_contract_category FOREIGN KEY (category) REFERENCES categories(category);
ALTER TABLE contracts DROP COLUMN unspsc_code, DROP COLUMN unspsc_segment;
```

For the optional 2NF split (`bids` vs `awards`), keep the current `contracts` table as `awards` (drop the bid-level columns and `abc`), create `bids(bid_ref PK, entity_id, title, unit, classification, category, published, status, abc)`, and have `awards` reference `bids(bid_ref)`.

---

## 5. Use Cases / Queries

| Functional specification | Operation | Query |
|--------------------------|-----------|-------|
| Ingest a newly awarded contract with its item lines | Transaction | T1 |
| Apply a corrected award notice / refresh from source | Transaction | T2 |
| Remove a withdrawn or stale award and clean up orphans | Transaction | T3 |
| Refresh geocoder output (address ↔ point) | Transaction | T4 |
| Enforce/observe referential integrity | Constraint demo | T5 |
| Spend by region / agency / category | Analytics | A1–A3 |
| Price benchmarking for a product | Analytics | A4–A5 |
| Detect split awards and budget anomalies | Analytics | A6–A7 |
| Supplier concentration | Analytics | A8 |
| Map pin aggregation (the `/api/pins` query) | Analytics | A9 |

All examples use the table and column names of §4.5. Transactions assume InnoDB (the default) and the sample data of §6.

### 5.1 Transaction Demonstrations

#### T1 — Insert a new award and its item lines atomically

Functional spec: *"Record a newly awarded PhilGEPS notice with all of its lots."* The award and its lines must both exist or neither should.

```sql
START TRANSACTION;

-- Resolve the buying agency (never hard-code entity_id in application code).
SET @entity_id := (
  SELECT id FROM entities
  WHERE entity_key = 'DEPARTMENT OF PUBLIC WORKS AND HIGHWAYS - QUEZON CITY 1ST ED | QUEZON CITY'
);

-- 1) The award notice (one row per bid + award).
INSERT INTO contracts
  (bid_ref, award_no, awardee, entity_id, title, unit,
   classification, category, unspsc_code, unspsc_segment,
   abc, budget, published, status)
VALUES
  ('60001', '30001', 'E.N. SAMBELI ENTERPRISES', @entity_id,
   'Supply and Delivery of Laptop Computers for the Public Information Office',
   'PUBLIC INFORMATION OFFICE', 'Goods', 'Computer Equipment and Accessories',
   '43210000', '43000000 - Information Technology Broadcasting and Telecommunications',
   500000.00, 480000.00, '2026-08-15', 'Awarded');

-- 2) Its item/lot lines (same bid_ref + award_no).
INSERT INTO items (bid_ref, award_no, item_name, item_desc, quantity, uom, item_budget)
VALUES
  ('60001', '30001', 'Laptop computers',
   'Laptop computer, 16 GB RAM, 512 GB SSD, 14-inch display', 10, 'Unit', 480000.00);

COMMIT;
```

Expected result: one new `contracts` row and one new `items` row. If the second insert fails, `ROLLBACK` (or the driver's exception handling) removes the contract as well.

#### T2 — Apply a corrected award notice (idempotent upsert)

Functional spec: *"Reloading the source must correct existing awards without duplicating them."* This is the loader's actual pattern (`load.py`, `executemany` with `ON DUPLICATE KEY UPDATE`).

```sql
START TRANSACTION;

INSERT INTO contracts
  (bid_ref, award_no, awardee, entity_id, title, unit,
   classification, category, unspsc_code, unspsc_segment,
   abc, budget, published, status)
VALUES
  ('60001', '30001', 'E.N. SAMBELI ENTERPRISES', 1,
   'Supply and Delivery of Laptop Computers for the Public Information Office',
   'PUBLIC INFORMATION OFFICE', 'Goods', 'Computer Equipment and Accessories',
   '43210000', '43000000 - Information Technology Broadcasting and Telecommunications',
   520000.00, 495000.00, '2026-08-15', 'Awarded')
ON DUPLICATE KEY UPDATE
  status         = VALUES(status),
  abc            = VALUES(abc),
  budget         = VALUES(budget),
  entity_id      = VALUES(entity_id),
  awardee        = VALUES(awardee),
  category       = VALUES(category),
  unspsc_code    = VALUES(unspsc_code),
  unspsc_segment = VALUES(unspsc_segment);

-- Replace the award's lines with the corrected breakdown.
DELETE FROM items WHERE bid_ref = '60001' AND award_no = '30001';
INSERT INTO items (bid_ref, award_no, item_name, item_desc, quantity, uom, item_budget)
VALUES
  ('60001', '30001', 'Laptop computers',
   'Laptop computer, 16 GB RAM, 512 GB SSD, 14-inch display', 10, 'Unit', 480000.00),
  ('60001', '30001', 'Laptop docking stations',
   'USB-C docking station with 90 W power delivery', 10, 'Unit', 15000.00);

COMMIT;
```

`uq_contract_award (bid_ref, award_no)` is what makes this an update instead of a duplicate. On MySQL 8.0.20+ the `VALUES(col)` form is deprecated; the equivalent modern syntax is:

```sql
INSERT INTO contracts (...) VALUES (...) AS new
ON DUPLICATE KEY UPDATE budget = new.budget, status = new.status;
```

#### T3 — Delete a withdrawn award and clean up orphan agencies/addresses

Functional spec: *"When an award disappears from the source, remove it and any agency/address that no longer has contracts."* Items must be deleted first because R3 is not enforced by a foreign key; agencies/addresses are removed only when unreferenced.

```sql
START TRANSACTION;

DELETE FROM items
WHERE bid_ref = '60001' AND award_no = '30001';

DELETE FROM contracts
WHERE bid_ref = '60001' AND award_no = '30001';

-- Agencies left with no awards.
DELETE FROM entities
WHERE NOT EXISTS (
  SELECT 1 FROM contracts WHERE contracts.entity_id = entities.id
);

-- Addresses left with no agency.
DELETE FROM addresses
WHERE NOT EXISTS (
  SELECT 1 FROM entities WHERE entities.address_id = addresses.id
);

COMMIT;
```

This mirrors the cleanup block at the end of `load.py` and is safe to run repeatedly.

#### T4 — Refresh geocoding results for an address

Functional spec: *"Re-geocoding an office updates its map pin without changing the agency or its awards."*

```sql
START TRANSACTION;

UPDATE addresses
SET lat = 14.689619430107,
    lon = 121.083693681342,
    geo_precision = 'street'
WHERE clean_address =
  'Sta. Catalina Street, Barangay Holy Spirit, Quezon City, Metro Manila, Philippines';

COMMIT;
```

#### T5 — Constraint and rollback demonstration

```sql
-- 1) FK violation: no such agency.
INSERT INTO contracts (bid_ref, award_no, entity_id)
VALUES ('60002', '30002', 99999);
-- ERROR 1452 (23000): Cannot add or update a child row: a foreign key constraint fails

-- 2) UNIQUE violation: the award is already recorded.
INSERT INTO contracts (bid_ref, award_no)
VALUES ('41497', '18646');
-- ERROR 1062 (23000): Duplicate entry '41497-18646' for key 'uq_contract_award'

-- 3) Unique address.
INSERT INTO addresses (clean_address)
VALUES ('Sta. Catalina Street, Barangay Holy Spirit, Quezon City, Metro Manila, Philippines');
-- ERROR 1062 (23000): Duplicate entry ... for key 'uq_clean_address'

-- 4) NOT NULL.
INSERT INTO contracts (award_no) VALUES ('30003');
-- ERROR 1048 (23000): Column 'bid_ref' cannot be null

-- 5) Atomic rollback: nothing is persisted.
START TRANSACTION;
UPDATE contracts SET budget = 0 WHERE bid_ref = '41497';
ROLLBACK;
SELECT bid_ref, award_no, budget FROM contracts WHERE bid_ref = '41497';
-- budgets are unchanged
```

### 5.2 Analytical Queries

The API's read queries are the application's analytics. The examples below are written against the shipped schema and return the same figures the map displays. `b` is the effective per-award amount used throughout the app: `COALESCE(NULLIF(budget, 0), NULLIF(abc, 0), 0)`.

#### A1 — Total awarded spend and number of awards per region

```sql
SELECT e.region,
       COUNT(DISTINCT c.entity_id) AS agencies,
       COUNT(*)                    AS awards,
       ROUND(SUM(COALESCE(NULLIF(c.budget, 0), NULLIF(c.abc, 0), 0)), 2) AS total_awarded,
       ROUND(AVG(COALESCE(NULLIF(c.budget, 0), NULLIF(c.abc, 0), 0)), 2) AS avg_award
FROM contracts c
JOIN entities e ON e.id = c.entity_id
GROUP BY e.region
ORDER BY total_awarded DESC;
```

#### A2 — Top 10 agencies by awarded amount

```sql
SELECT e.name,
       e.city,
       e.province,
       COUNT(*)                    AS awards,
       COUNT(DISTINCT c.bid_ref)   AS bids,
       ROUND(SUM(COALESCE(NULLIF(c.budget, 0), NULLIF(c.abc, 0), 0)), 2) AS total_awarded
FROM contracts c
JOIN entities e ON e.id = c.entity_id
GROUP BY e.id, e.name, e.city, e.province
ORDER BY total_awarded DESC
LIMIT 10;
```

#### A3 — Spend by procurement category and UNSPSC segment

```sql
SELECT c.category,
       c.unspsc_code,
       c.unspsc_segment,
       COUNT(*)                    AS awards,
       COUNT(DISTINCT c.entity_id) AS agencies,
       ROUND(SUM(COALESCE(NULLIF(c.budget, 0), NULLIF(c.abc, 0), 0)), 2) AS total_awarded
FROM contracts c
WHERE c.category IS NOT NULL
GROUP BY c.category, c.unspsc_code, c.unspsc_segment
ORDER BY total_awarded DESC;
```

#### A4 — Unit-price benchmark for a product, with deviation from the national average

Functional spec: *"Search an item, e.g. laptop, and compare what each agency paid per unit."* Only lines with a true unit of measure and a positive quantity produce a meaningful unit price.

```sql
WITH priced AS (
  SELECT c.bid_ref,
         c.award_no,
         e.name  AS agency,
         e.region,
         i.item_name,
         i.quantity,
         i.uom,
         ROUND(i.item_budget / NULLIF(i.quantity, 0), 2) AS unit_price
  FROM items i
  JOIN contracts c
    ON c.bid_ref = i.bid_ref AND c.award_no <=> i.award_no
  JOIN entities e ON e.id = c.entity_id
  WHERE (i.item_name LIKE '%laptop%' OR i.item_desc LIKE '%laptop%')
    AND i.quantity > 0
    AND i.item_budget > 0
    AND LOWER(TRIM(i.uom)) IN ('unit', 'units', 'piece', 'pieces')
),
bench AS (
  SELECT p.*,
         ROUND(AVG(unit_price) OVER (), 2) AS national_avg,
         ROUND(unit_price - AVG(unit_price) OVER (), 2) AS diff_vs_avg,
         ROUND(100 * (unit_price - AVG(unit_price) OVER ())
               / NULLIF(AVG(unit_price) OVER (), 0), 1) AS pct_vs_avg
  FROM priced p
)
SELECT agency, region, item_name, quantity, uom,
       unit_price, national_avg, diff_vs_avg, pct_vs_avg
FROM bench
ORDER BY unit_price;
```

The application computes the median (not average) nationally and per region in Python (`statistics.median` in `price_summaries`) because MySQL has no `MEDIAN` aggregate. A SQL-only median can be produced with `ROW_NUMBER()`:

```sql
WITH priced AS (
  SELECT e.region,
         i.item_budget / NULLIF(i.quantity, 0) AS unit_price
  FROM items i
  JOIN contracts c ON c.bid_ref = i.bid_ref AND c.award_no <=> i.award_no
  JOIN entities e ON e.id = c.entity_id
  WHERE i.item_name LIKE '%laptop%'
    AND i.quantity > 0 AND i.item_budget > 0
),
ranked AS (
  SELECT region, unit_price,
         ROW_NUMBER() OVER (PARTITION BY region ORDER BY unit_price) AS rn,
         COUNT(*)     OVER (PARTITION BY region)                    AS cnt
  FROM priced
)
SELECT region,
       ROUND(AVG(unit_price), 2) AS median_unit_price
FROM ranked
WHERE rn IN (FLOOR((cnt + 1) / 2), CEIL((cnt + 1) / 2))
GROUP BY region
ORDER BY region;
```

#### A5 — Cheapest and dearest location per region for a product

```sql
WITH priced AS (
  SELECT e.region,
         e.name AS agency,
         e.city,
         i.item_name,
         i.item_budget / NULLIF(i.quantity, 0) AS unit_price
  FROM items i
  JOIN contracts c ON c.bid_ref = i.bid_ref AND c.award_no <=> i.award_no
  JOIN entities e ON e.id = c.entity_id
  WHERE (i.item_name LIKE '%laptop%' OR i.item_desc LIKE '%laptop%')
    AND i.quantity > 0 AND i.item_budget > 0
),
ranked AS (
  SELECT p.*,
         ROW_NUMBER() OVER (PARTITION BY region ORDER BY unit_price)       AS rn_low,
         ROW_NUMBER() OVER (PARTITION BY region ORDER BY unit_price DESC)  AS rn_high
  FROM priced p
)
SELECT region, agency, city, item_name, ROUND(unit_price, 2) AS unit_price,
       CASE WHEN rn_low = 1 THEN 'lowest' ELSE 'highest' END AS extreme
FROM ranked
WHERE rn_low = 1 OR rn_high = 1
ORDER BY region, unit_price;
```

#### A6 — Detect bids split into multiple awards

Functional spec: *"Show when one bid was awarded to several suppliers, and how the awards compare with the bid ABC."*

```sql
SELECT c.bid_ref,
       COUNT(*)                      AS awards,
       COUNT(DISTINCT c.awardee)     AS suppliers,
       COUNT(DISTINCT c.entity_id)   AS agencies,
       ROUND(SUM(COALESCE(NULLIF(c.budget, 0), NULLIF(c.abc, 0), 0)), 2) AS total_awarded,
       MAX(c.abc)                    AS bid_abc,
       ROUND(100 * SUM(COALESCE(NULLIF(c.budget, 0), NULLIF(c.abc, 0), 0))
             / NULLIF(MAX(c.abc), 0), 1) AS pct_of_abc
FROM contracts c
GROUP BY c.bid_ref
HAVING COUNT(*) > 1
ORDER BY awards DESC, total_awarded DESC;
```

#### A7 — Budget reconciliation: line items vs. contract budget

Used to flag derived/shared budgets and data-quality problems (`budget` is 0 or differs from the sum of `item_budget`).

```sql
SELECT c.bid_ref,
       c.award_no,
       c.abc,
       c.budget,
       ROUND(COALESCE(SUM(i.item_budget), 0), 2) AS item_sum,
       ROUND(COALESCE(SUM(i.item_budget), 0)
             - COALESCE(NULLIF(c.budget, 0), NULLIF(c.abc, 0), 0), 2) AS variance,
       COUNT(i.id) AS line_count
FROM contracts c
LEFT JOIN items i
  ON i.bid_ref = c.bid_ref AND i.award_no <=> c.award_no
GROUP BY c.bid_ref, c.award_no, c.abc, c.budget
HAVING ABS(variance) > 1
ORDER BY ABS(variance) DESC
LIMIT 25;
```

#### A8 — Supplier (awardee) concentration

```sql
SELECT c.awardee,
       COUNT(*)                     AS awards,
       COUNT(DISTINCT c.entity_id)  AS agencies_served,
       COUNT(DISTINCT c.category)   AS categories,
       ROUND(SUM(COALESCE(NULLIF(c.budget, 0), NULLIF(c.abc, 0), 0)), 2) AS total_awarded
FROM contracts c
WHERE c.awardee IS NOT NULL AND c.awardee <> ''
GROUP BY c.awardee
ORDER BY total_awarded DESC
LIMIT 15;
```

#### A9 — Map pins: one aggregate row per geocoded address (the `/api/pins` query)

Functional spec: *"Show one pin per office with the number of awards and total budget, filtered by region/province/city/category and the visible map rectangle."* This is the exact aggregation behind `GET /api/pins` (parameters shown as literals).

```sql
SELECT a.id,
       a.clean_address AS address,
       a.lat,
       a.lon,
       a.geo_precision AS `precision`,
       MAX(e.region)   AS region,
       COUNT(c.id)     AS contracts,
       COALESCE(SUM(COALESCE(NULLIF(c.budget, 0), NULLIF(c.abc, 0), ib.total, 0)), 0) AS total_budget,
       GROUP_CONCAT(DISTINCT e.name ORDER BY e.name SEPARATOR '; ') AS entities
FROM addresses a
JOIN entities e ON e.address_id = a.id
JOIN contracts c ON c.entity_id = e.id
LEFT JOIN (
  SELECT bid_ref, award_no, SUM(item_budget) AS total
  FROM items
  GROUP BY bid_ref, award_no
) ib ON ib.bid_ref = c.bid_ref AND ib.award_no <=> c.award_no
WHERE a.lat BETWEEN 14.50 AND 14.80
  AND a.lon BETWEEN 120.90 AND 121.20
  AND e.region = 'NCR'
GROUP BY a.id, a.clean_address, a.lat, a.lon, a.geo_precision
HAVING total_budget >= 0
ORDER BY total_budget DESC;
```

The `LEFT JOIN` subquery is what supplies a fallback budget when `contracts.budget` and `abc` are both zero/missing, exactly as in `contract_budget_expr()`.

#### A10 — Publication trend by month

```sql
SELECT DATE_FORMAT(c.published, '%Y-%m') AS month,
       COUNT(*)                         AS awards,
       COUNT(DISTINCT c.bid_ref)        AS bids,
       ROUND(SUM(COALESCE(NULLIF(c.budget, 0), NULLIF(c.abc, 0), 0)), 2) AS total_awarded
FROM contracts c
WHERE c.published IS NOT NULL
GROUP BY DATE_FORMAT(c.published, '%Y-%m')
ORDER BY month;
```

#### A11 — Item search (the item-level join used by `/api/items/pins`)

Functional spec: *"Find every location that bought an item matching a keyword, filtered by region/category and budget range."*

```sql
SELECT i.bid_ref, i.award_no, i.item_name, i.item_desc,
       i.quantity, i.uom, i.item_budget,
       c.title, c.abc, c.budget, c.published, c.status, c.awardee,
       e.name AS agency, e.region,
       a.id AS address_id, a.clean_address AS address, a.lat, a.lon, a.geo_precision
FROM items i
JOIN contracts c ON c.bid_ref = i.bid_ref AND c.award_no <=> i.award_no
JOIN entities e ON e.id = c.entity_id
JOIN addresses a ON a.id = e.address_id
WHERE a.lat IS NOT NULL
  AND (i.item_name LIKE '%laptop%' OR i.item_desc LIKE '%laptop%' OR c.title LIKE '%laptop%')
  AND i.item_budget >= 0
  AND a.lat BETWEEN 14.50 AND 14.80
  AND a.lon BETWEEN 120.90 AND 121.20
ORDER BY c.published DESC
LIMIT 5001;
```

After this coarse SQL filter, `main.py` applies whole-word matching, synonym expansion, device/accessory classification, and the "is this budget genuinely per unit?" checks in Python.

---

## 6. Sample Data

### 6.1 Provenance and scale

- Source: public PhilGEPS (Philippine Government Electronic Procurement System) award notices, filtered to **awarded IT/ICT contracts in NCR** and loaded through the pipeline.
- Committed dataset: **264 source item rows**, which load as **213 award notices across 154 bids**, **264 item lines**, **57 procuring entities**, and **57 distinct cleaned addresses** (58 geocoded rows; 74 raw office-key/address rows collapse to 57 unique addresses).
- Public-sector data only: procuring entities and awardees are organizations, not natural persons. No personal data (names, emails, phone numbers, taxpayer IDs) is stored in the schema, so no additional anonymization was required. The sample below is a verbatim subset of the committed CSV data.
- Award numbers of the form `{bid_ref}:NO-AWARD-NO-{n}` are **synthetic**, generated when the source lacks an award notice number. They must be recognizable as non-PhilGEPS references.

### 6.2 Reproducible sample dataset

The script is consistent with the foreign keys and unique keys: three agencies at three geocoded offices, five award notices, and five item lines. It can be run after the DDL in §4.5.1.

```sql
START TRANSACTION;

-- ---------------------------------------------------------------------------
-- addresses
-- ---------------------------------------------------------------------------
INSERT INTO addresses (id, clean_address, raw_address, lat, lon, geo_precision) VALUES
(1,
 'Sta. Catalina Street, Barangay Holy Spirit, Quezon City, Metro Manila, Philippines',
 'Sta. Catalina Street, Brgy. Holy Spirit, , Quezon City, Metro Manila',
 14.689619430107, 121.083693681342, 'street'),
(2,
 'Exportbank Plaza Bldg. corner Chino Roces and Sen. Gil Puyat Avenues, Makati City, Metro Manila, Philippines',
 'Exportbank Plaza Bldg. corner Chino Roces and Sen. Gil Puyat Avenues, Makati City , Makati City, Metro Manila',
 14.559961182326, 121.011737566912, 'full'),
(3,
 'Temporary City Hall, Eulogio Amang Rodriguez Ave., Barangay Rosario, Pasig City, Metro Manila, Philippines',
 'Temporary City Hall, Eulogio Amang Rodriguez Ave., Brgy. Rosario, Pasig City, Pasig City, Metro Manila',
 14.605957156557, 121.092131017065, 'street');

-- ---------------------------------------------------------------------------
-- entities (procuring entities)
-- ---------------------------------------------------------------------------
INSERT INTO entities (id, entity_key, name, city, region, province, address_id) VALUES
(1,
 'DEPARTMENT OF PUBLIC WORKS AND HIGHWAYS - QUEZON CITY 1ST ED | QUEZON CITY',
 'DEPARTMENT OF PUBLIC WORKS AND HIGHWAYS - QUEZON CITY 1ST ED',
 'Quezon City', 'NCR', 'Metro Manila', 1),
(2,
 'BUREAU OF INTERNAL REVENUE  RR8A  - MAKATI CITY | MAKATI CITY',
 'BUREAU OF INTERNAL REVENUE  RR8A  - MAKATI CITY',
 'Makati City', 'NCR', 'Metro Manila', 2),
(3,
 'CITY OF PASIG | PASIG CITY',
 'CITY OF PASIG',
 'Pasig City', 'NCR', 'Metro Manila', 3);

-- ---------------------------------------------------------------------------
-- contracts (one row per award notice)
-- ---------------------------------------------------------------------------
INSERT INTO contracts
  (id, bid_ref, award_no, awardee, entity_id, title, unit,
   classification, category, unspsc_code, unspsc_segment,
   abc, budget, published, status)
VALUES
(1, '41455', '15941', 'E.N. SAMBELI ENTERPRISES', 1,
 '25GOF0025 - Supply and Delivery of Mini Drone Camera, Drone Camera, Zoom Camera Lens, Rechargable Camera Battery Pack and Charger, Digital Voice Recorder, Battery for Drone Camera and Five (5) others for Public Information Office of DPWH-QC1stDEO',
 NULL, 'Goods', 'Photographic or Filming or Video Equipment',
 '45120000', '45000000 - Printing and Photographic and Audio and Visual Equipment and Supplies',
 629367.40, 629367.40, '2026-07-01', 'Awarded'),

(2, '41497', '18646', 'OPTIMAL SYSTEMS DISTRIBUTION, INC', 2,
 '12 Line Items of Various ICT Supplies for Stock and Distribution of AHRMD for the Period July-August 2026',
 NULL, 'Goods', 'Office machines and their supplies and accessories',
 '44100000', '44000000 - Office Equipment and Accessories and Supplies',
 750780.00, 323400.00, '2026-07-01', 'Awarded'),

(3, '41497', '18647', 'COLUMBIA TECHNOLOGIES, INC.', 2,
 '12 Line Items of Various ICT Supplies for Stock and Distribution of AHRMD for the Period July-August 2026',
 NULL, 'Goods', 'Office machines and their supplies and accessories',
 '44100000', '44000000 - Office Equipment and Accessories and Supplies',
 750780.00, 136000.00, '2026-07-01', 'Awarded'),

(4, '41497', '18648', 'COLUMBIA TECHNOLOGIES, INC.', 2,
 '12 Line Items of Various ICT Supplies for Stock and Distribution of AHRMD for the Period July-August 2026',
 NULL, 'Goods', 'Office machines and their supplies and accessories',
 '44100000', '44000000 - Office Equipment and Accessories and Supplies',
 750780.00, 35700.00, '2026-07-01', 'Awarded'),

(5, '50850', '22316', 'TRUSTERA SOLUTIONS INC.', 3,
 'SOFTWARE LICENSES AND SUBSCRIPTION SERVICES - HUMAN  RESOURCE DEVELOPMENT OFFICE',
 'HUMAN RESOURCE DEVELOPMENT OFFICE',
 'Goods - General Support Services', 'Information services',
 '83120000', '83000000 - Public Utilities and Public Sector Related Services',
 215000.00, 215000.00, '2026-07-28', 'Awarded');

-- ---------------------------------------------------------------------------
-- items (one row per item/lot line)
-- ---------------------------------------------------------------------------
INSERT INTO items (bid_ref, award_no, item_name, item_desc, quantity, uom, item_budget) VALUES
('41455', '15941', 'Aerial cameras',
 'Supply and Delivery of Mini Drone Camera, Drone Camera, Zoom Camera Lens, Rechargeable Camera Battery Pack and Charger, Digital Voice Recorder, Battery for Drone Camera and Five (5) others for Public Information Office of DPWH-QC1stDEO',
 1, 'Lot', 629367.40),

('41497', '18646', 'Printer or facsimile toner',
 'Lexmark Toner MS431', 30, 'Piece', 323400.00),

('41497', '18647', 'Printer or facsimile toner',
 'Brother Toner 5100 TN-3478', 20, 'Piece', 136000.00),

('41497', '18648', 'Storage accessories for office machines',
 'Flash Drive (64gb)', 60, 'Piece', 35700.00),

('50850', '22316', 'Computerized information retrieval systems',
 'SOFTWARE LICENSES AND SUBSCRIPTION SERVICES - HUMAN RESOURCE DEVELOPMENT OFFICE',
 1, 'Lot', 215000.00);

COMMIT;
```

### 6.3 Verification queries and expected results

```sql
-- Counts after loading the sample.
SELECT 'addresses' AS table_name, COUNT(*) AS rows_loaded FROM addresses
UNION ALL SELECT 'entities',  COUNT(*) FROM entities
UNION ALL SELECT 'contracts', COUNT(*) FROM contracts
UNION ALL SELECT 'items',     COUNT(*) FROM items;
```

| table_name | rows_loaded |
|------------|-------------|
| addresses | 3 |
| entities | 3 |
| contracts | 5 |
| items | 5 |

```sql
-- Award totals per agency (should match the budgets above).
SELECT e.name AS agency,
       COUNT(*) AS awards,
       ROUND(SUM(COALESCE(NULLIF(c.budget, 0), NULLIF(c.abc, 0), 0)), 2) AS total_awarded
FROM contracts c
JOIN entities e ON e.id = c.entity_id
GROUP BY e.id, e.name
ORDER BY total_awarded DESC;
```

| agency | awards | total_awarded |
|--------|--------|---------------|
| DEPARTMENT OF PUBLIC WORKS AND HIGHWAYS - QUEZON CITY 1ST ED | 1 | 629367.40 |
| BUREAU OF INTERNAL REVENUE  RR8A  - MAKATI CITY | 3 | 495100.00 |
| CITY OF PASIG | 1 | 215000.00 |

```sql
-- Split-award example: bid 41497 has three award notices with a shared ABC.
SELECT bid_ref, abc,
       COUNT(*) AS awards,
       COUNT(DISTINCT awardee) AS suppliers,
       SUM(budget) AS awarded_total
FROM contracts
WHERE bid_ref = '41497'
GROUP BY bid_ref, abc;
```

| bid_ref | abc | awards | suppliers | awarded_total |
|---------|-----|--------|-----------|---------------|
| 41497 | 750780.00 | 3 | 2 | 495100.00 |

```sql
-- Item lines of the three awards, in the order the loader stores them.
SELECT bid_ref, award_no, item_name, quantity, uom, item_budget
FROM items
ORDER BY bid_ref, award_no, id;
```

| bid_ref | award_no | item_name | quantity | uom | item_budget |
|---------|----------|-----------|----------|-----|-------------|
| 41455 | 15941 | Aerial cameras | 1.0000 | Lot | 629367.40 |
| 41497 | 18646 | Printer or facsimile toner | 30.0000 | Piece | 323400.00 |
| 41497 | 18647 | Printer or facsimile toner | 20.0000 | Piece | 136000.00 |
| 41497 | 18648 | Storage accessories for office machines | 60.0000 | Piece | 35700.00 |
| 50850 | 22316 | Computerized information retrieval systems | 1.0000 | Lot | 215000.00 |

**Data-quality markers deliberately present in the sample**

- `budget` differs from `abc` for awards `18646`, `18647`, and `18648` because the source breaks the bid ABC down per award; `contract_budget_expr()` in the API prefers `budget` and falls back to `abc`.
- `41497` demonstrates the one-bid/many-awards case that motivates the composite unique key `(bid_ref, award_no)`.
- `uom = 'Lot'` for `41455` and `50850` marks those lines as non-comparable for unit-price analytics, even though they have a positive quantity.
- The two string variants `Metro Manila` / `METRO MANILA` occur in the full source and are stored as received; strict 3NF would normalize them through the optional `locations` table in §4.5.3.

---

## Appendix — Reproducing the database

```bash
# 1) Create the database and app user once (README.md).
mysql -u root -p

# 2) Load the committed CSV data (idempotent, safe to re-run).
export DB_PASS='your-own-password'
cd 04_database
python3 load.py --dry-run   # coverage report only
python3 load.py             # DDL + upserts + cleanup

# 3) Serve the API and map.
cd ../05_app
export DB_PASS='your-own-password'
python3 -m uvicorn main:app --reload
# open http://localhost:8000
```
