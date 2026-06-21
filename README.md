# AWS Stack Explorer

A small, end-to-end learning project that wires together the AWS services your
new team uses, so you can see how the pieces actually talk to each other instead
of reading docs in isolation.

## What's in the stack

| Layer            | Service              | Role in this project                                        |
|------------------|----------------------|-------------------------------------------------------------|
| Frontend         | Angular (standalone) | Dashboard that calls the API and shows query results        |
| API              | API Gateway          | Public HTTPS endpoint in front of Lambda                    |
| Compute (sync)   | Lambda               | Runs Athena queries, returns JSON; issues presigned uploads |
| Query engine     | Athena               | SQL over data sitting in S3 (the free-tier stand-in for Snowflake) |
| Storage          | S3                   | Raw landing bucket + query results bucket                   |
| ETL              | Glue                 | Crawls raw CSV, transforms to partitioned Parquet           |
| Compute (batch)  | Batch                | Heavy/long-running job that processes data off the request path |
| Warehouse (later)| Snowflake            | Swapped in for Athena once you're comfortable — see `docs/SNOWFLAKE_MIGRATION.md` |

## How the data flows

```
                 ┌─────────────┐
   upload CSV ──▶ │  S3 (raw)   │
                 └──────┬──────┘
                        │  (1) Glue crawler + ETL job
                        ▼
                 ┌─────────────┐      (2) Athena reads Parquet via Glue Catalog
                 │ S3 (curated)│ ◀───────────────────────────┐
                 └─────────────┘                             │
                        ▲                                     │
        (4) Batch job   │                            ┌────────┴────────┐
        writes results  │                            │     Athena      │
                        │                            └────────┬────────┘
                 ┌──────┴──────┐                              │ (3) query
                 │    Batch    │ ◀── triggered by Lambda      ▼
                 └─────────────┘                     ┌─────────────────┐
                                                     │     Lambda      │
   Angular ◀── JSON ── API Gateway ◀──────────────── │  (query_athena) │
                                                     └─────────────────┘
```

## Recommended learning order

Don't try to stand it all up at once. Each step builds on the last:

1. **S3 + Athena + Lambda + API Gateway + Angular** — the core request/response loop.
   This alone gives you a working app. Start here. (`docs/01-core-loop.md`)
2. **Glue** — turn the raw CSV into a proper, queryable table. (`docs/02-glue-etl.md`)
3. **Batch** — move a heavy job off the request path. (`docs/03-batch.md`)
4. **Snowflake** — swap it in for Athena and see how little has to change.
   (`docs/SNOWFLAKE_MIGRATION.md`)

## Cost note (read this first)

Everything in steps 1–3 fits inside the **AWS Free Tier** if you tear resources
down when you're done. **Snowflake is not part of AWS** and is billed separately
(they offer a free trial with starter credits). That's exactly why this project
uses Athena as the learning stand-in — same SQL, no warehouse bill while you learn.

Full setup, deploy, and teardown steps are in `docs/00-prerequisites.md`.

## Repo layout

```
aws-stack-explorer/
├── infrastructure/        # AWS SAM template — one command to deploy the AWS side
│   └── template.yaml
├── backend/
│   ├── lambda/
│   │   ├── query_athena/  # API handler: runs Athena SQL, returns JSON
│   │   └── s3_ingest/     # API handler: issues presigned S3 upload URLs
│   ├── glue/              # PySpark ETL job (CSV -> partitioned Parquet)
│   └── batch/             # Containerised batch job + Dockerfile
├── data/
│   ├── sample_sales.csv   # Seed data to upload to S3
│   └── athena_setup.sql   # DDL to create the Athena table by hand (step 1)
├── frontend/              # Angular dashboard
└── docs/                  # Step-by-step guides
```
