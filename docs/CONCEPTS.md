# Concepts cheat sheet

Plain-language version of what each service is and why it's in this stack.
Read this once; it'll make the rest click.

### S3 (Simple Storage Service)
Object storage — think "infinite folder of files in the cloud." Everything
else reads from or writes to S3. In data work, S3 is your data lake: raw files
land here, processed files live here. Buckets are the top-level containers;
objects are the files; the "key" is the file's path within the bucket.

### Lambda
Run code without managing a server. You hand AWS a function; it runs on demand
and you pay per millisecond. Great for short request/response work (here: take
an API request, run a query, return JSON). Hard limit on runtime (15 min max,
and we cap ours at 30s), so anything long goes to Batch instead.

### API Gateway
The front door. It gives your Lambda a public HTTPS URL, handles CORS, throttling,
and auth. The browser never calls Lambda directly — it calls API Gateway, which
invokes Lambda. We use the cheaper "HTTP API" flavour rather than "REST API."

### Athena
Run SQL directly over files in S3 — no database server, no loading step. It uses
Presto/Trino under the hood and you pay per terabyte scanned. Perfect for ad-hoc
analytics on a data lake. It needs a table definition (schema) that lives in the
Glue Data Catalog. **This is our free-tier stand-in for Snowflake** — same SQL,
no warehouse to pay for.

### Glue
Managed ETL (Extract, Transform, Load). Two parts you'll use:
- **Crawler** — scans files in S3 and writes their schema into the Data Catalog,
  so Athena knows the table's columns and types.
- **Job** — a Spark (PySpark) script that transforms data, e.g. messy CSV into
  clean, partitioned Parquet. Parquet is columnar and compressed, so Athena
  scans far less data and queries get cheaper and faster.

### Batch
Runs containerised jobs for work that's too heavy or too long for Lambda. You
submit a job; Batch queues it and runs it on Fargate (serverless containers) or
EC2. Here it does an off-request-path summary so the user isn't kept waiting.

### Snowflake (later)
A full cloud data warehouse — separate company, runs *on top of* AWS/Azure/GCP.
Unlike Athena (which queries files in place), Snowflake has its own managed
storage and "virtual warehouses" (compute clusters you size up/down). Same SQL
you already know, plus features like time travel, zero-copy cloning, and easy
data sharing. Billed in credits, separate from your AWS bill.

---

## The one-paragraph mental model

Files live in **S3**. **Glue** catalogs and reshapes them. **Athena** (or later
**Snowflake**) runs SQL over them. **Lambda** is the small glue code that takes a
web request and runs a query. **API Gateway** exposes that to the browser.
**Batch** handles the heavy lifting that doesn't fit in a quick request. Your
**Angular** app ties the user-facing end together.

## Athena vs Snowflake — the short version

| | Athena | Snowflake |
|---|---|---|
| Storage | Your S3 files, in place | Snowflake-managed |
| Compute | Serverless, per-query | Virtual warehouses you size |
| Billing | Per TB scanned | Credits (compute time) |
| Catalog | Glue Data Catalog | Built-in |
| SQL dialect | Trino/Presto | Snowflake SQL (very close to ANSI) |
| Best for | Ad-hoc lake queries | Heavy/concurrent warehousing |

If you're comfortable with Athena's SQL, Snowflake's SQL will feel familiar.
The real new concepts are warehouses, credits, databases/schemas layout, and
loading data — covered in `SNOWFLAKE_MIGRATION.md`.
