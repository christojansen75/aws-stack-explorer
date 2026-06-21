# 01 · The core loop (S3 + Athena + Lambda + API Gateway + Angular)

Goal: get one full request working — type SQL in the browser, see results from
data sitting in S3. This is the whole project in miniature; everything else is
an add-on.

### 1. Seed the data

Upload the sample CSV to the raw bucket (name from stack outputs):

```bash
aws s3 cp ../data/sample_sales.csv s3://<RawBucketName>/sales/sample_sales.csv
```

### 2. Create the Athena table by hand

Open the **Athena console** → pick the workgroup `aws-stack-explorer-wg` and the
database `aws-stack-explorer_db`. Open `data/athena_setup.sql`, replace
`<RAW_BUCKET>` with your raw bucket name, and run the `CREATE EXTERNAL TABLE`
statement, then the `SELECT`. You should see revenue grouped by region.

> Why by hand? So you see exactly what a "table" is in Athena — just a schema
> pointing at files in S3. In step 2, Glue creates these tables for you.

### 3. Confirm the Lambda works

The `query_athena` Lambda runs that same SQL. Test it through the API:

```bash
curl -X POST "<ApiBaseUrl>/query" \
  -H "Content-Type: application/json" \
  -d '{"sql":"SELECT region, SUM(amount) AS total FROM sales_raw GROUP BY region"}'
```

You should get JSON back with `columns` and `rows`. If you get a 500, open
**CloudWatch Logs** for the function — the error message is passed through.

### 4. Run it from Angular

With `npm start` running and `environment.ts` pointing at your `ApiBaseUrl`,
open http://localhost:4200. The default query is already in the editor — hit
**Run query** and the table fills in.

### What just happened

```
Browser (Angular)
   │  POST /query  { sql }
   ▼
API Gateway  ──invoke──▶  Lambda (query_athena)
                              │  StartQueryExecution
                              ▼
                           Athena ──scans──▶ S3 (sales/*.csv)
                              │  results written to S3 (curated/athena-results/)
                              ▼
                           rows ──▶ Lambda ──JSON──▶ API Gateway ──▶ Browser
```

You've now touched five services in one round trip. Next: let Glue build a
cleaner, faster table for you → `02-glue-etl.md`.

### Common gotchas
- **`TABLE_NOT_FOUND`** — you ran the query against the wrong database, or the
  CREATE TABLE didn't run in the project workgroup.
- **`Access Denied` writing results** — the workgroup output location must be in
  the curated bucket; the template sets this, so redeploy if you changed it.
- **CORS error in the browser** — the HTTP API has CORS enabled in the template;
  if you tightened `AllowOrigins`, make sure it matches `http://localhost:4200`.
