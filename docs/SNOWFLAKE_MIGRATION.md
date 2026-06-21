# Swapping Athena → Snowflake

You built the loop on Athena to stay inside the free tier. Here's how little
changes when you move to Snowflake — and what genuinely new concepts to learn.

## What stays the same
- The Angular app: unchanged. It still POSTs `{ sql }` to `/query`.
- API Gateway: unchanged.
- The Lambda's *shape*: still "take SQL, run it, return rows as JSON."
- Most of your SQL: Snowflake SQL is close to ANSI and very close to what you
  wrote in Athena. `SELECT ... GROUP BY ... ORDER BY` is identical.

## What changes
Only the **inside** of the Lambda — the part that talks to the query engine.
Replace the `run_athena_query` function with a Snowflake call.

### 1. New concepts to learn (the actual learning curve)
- **Warehouse** — a compute cluster you turn on to run queries. You size it
  (XS, S, M…) and it auto-suspends when idle. This is the thing you pay for.
- **Database / schema** — Snowflake's namespacing. `DATABASE.SCHEMA.TABLE`.
- **Loading data** — instead of querying files in place, you usually `COPY INTO`
  a table from a **stage** (which *can* be your S3 bucket). Or query S3 directly
  via an **external table** if you want the Athena-style "files in place" model.
- **Credits** — billing unit for warehouse compute time. Separate from AWS.

### 2. The Lambda change

Add the connector to `requirements.txt`:

```
snowflake-connector-python>=3.7
```

Swap the query function. Conceptually:

```python
import os, json
import snowflake.connector

def run_snowflake_query(sql: str) -> dict:
    conn = snowflake.connector.connect(
        account=os.environ["SNOWFLAKE_ACCOUNT"],
        user=os.environ["SNOWFLAKE_USER"],
        password=os.environ["SNOWFLAKE_PASSWORD"],   # use Secrets Manager in real life
        warehouse=os.environ["SNOWFLAKE_WAREHOUSE"],
        database=os.environ["SNOWFLAKE_DATABASE"],
        schema=os.environ["SNOWFLAKE_SCHEMA"],
    )
    try:
        cur = conn.cursor()
        cur.execute(sql)
        columns = [c[0] for c in cur.description]
        rows = [dict(zip(columns, r)) for r in cur.fetchall()]
        return {"columns": columns, "rows": rows}
    finally:
        conn.close()
```

Then in `handler`, call `run_snowflake_query` instead of `run_athena_query`.
Everything downstream (the JSON response, the Angular table) is unaffected.

### 3. Credentials — do it properly
Don't hardcode the password. Store it in **AWS Secrets Manager** and have the
Lambda fetch it at runtime, granting the function `secretsmanager:GetSecretValue`
on just that secret. Better still, use **key-pair auth** for service accounts.

### 4. Two ways to get S3 data into Snowflake
1. **External table** — keep the Athena-style model: Snowflake reads Parquet in
   your curated S3 bucket in place via a storage integration. Minimal data
   movement; good when the lake is the source of truth.
2. **COPY INTO** — load the Parquet into native Snowflake tables for best
   performance and Snowflake features (time travel, clustering). This is the
   more common warehouse pattern.

Your team using *both* Athena and Snowflake usually means: Athena/Glue for the
lake and ad-hoc exploration, Snowflake for curated, heavily-queried, multi-user
warehouse workloads. The Glue-produced Parquet from step 2 can feed either.

## Mental shortcut
> Athena = SQL over your files, serverless, pay per scan.
> Snowflake = SQL over managed tables, on a warehouse you size, pay per compute.
> Same SQL muscle memory; new operational vocabulary.
