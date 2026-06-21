# 02 · Glue ETL (CSV → partitioned Parquet → catalog)

Goal: stop querying raw CSV. Use Glue to transform it into partitioned Parquet
and register the table in the catalog automatically, so Athena queries are
cheaper and faster — and so you've seen a real ETL pipeline.

### 1. Upload the ETL script

The SAM template registered a Glue job that points at
`s3://<CuratedBucket>/glue-scripts/etl_job.py`. Put the script there:

```bash
aws s3 cp ../backend/glue/etl_job.py s3://<CuratedBucketName>/glue-scripts/etl_job.py
```

### 2. Run the job

```bash
aws glue start-job-run --job-name aws-stack-explorer-etl
# check status
aws glue get-job-runs --job-name aws-stack-explorer-etl --max-items 1
```

It reads `s3://<raw>/sales/`, cleans and types the rows, derives an
`order_month` partition, and writes Parquet to
`s3://<curated>/sales_parquet/order_month=YYYY-MM/`.

### 3. Catalog the output with the crawler

```bash
aws glue start-crawler --name aws-stack-explorer-crawler
```

When it finishes, a new table (named after the `sales_parquet` folder) appears
in `aws-stack-explorer_db`. Confirm in Athena:

```sql
SHOW TABLES IN aws_stack_explorer_db;
SELECT order_month, SUM(amount) AS revenue
FROM sales_parquet
GROUP BY order_month
ORDER BY order_month;
```

### 4. Point the app at the new table

In the dashboard query editor, swap `sales_raw` for `sales_parquet`. Same SQL,
but now Athena scans compressed columnar data and can prune by partition.

### Why this matters
- **Parquet** is columnar + compressed → Athena reads only the columns you
  select, scanning far less data (you pay per TB scanned).
- **Partitioning** by `order_month` means a query filtered to one month only
  touches that partition's files.
- The **crawler** keeps the catalog in sync, so Athena (and Snowflake external
  tables, later) always know the current schema.

```
S3 raw CSV ──▶ Glue Job (Spark) ──▶ S3 curated Parquet ──▶ Glue Crawler ──▶ Catalog ──▶ Athena
```

Next: move heavy work off the request path → `03-batch.md`.
