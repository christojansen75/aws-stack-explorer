"""
query_athena Lambda
-------------------
POST /query

Body:
  { "sql": "SELECT region, SUM(amount) AS total FROM sales GROUP BY region" }
  or
  { "action": "run_batch", "objectKey": "sales/incoming.csv" }   # fire a Batch job

This is the synchronous request path: Angular -> API Gateway -> here -> Athena.
Athena is polled until the query finishes, then results are returned as JSON.

Swapping to Snowflake later means replacing the `run_athena_query` function
with a Snowflake connector call - the handler shape stays the same. See
docs/SNOWFLAKE_MIGRATION.md.
"""

import json
import os
import time

import boto3

athena = boto3.client("athena")
batch = boto3.client("batch")

WORKGROUP = os.environ["ATHENA_WORKGROUP"]
DATABASE = os.environ["ATHENA_DATABASE"]
BATCH_QUEUE = os.environ.get("BATCH_JOB_QUEUE", "")
BATCH_DEF = os.environ.get("BATCH_JOB_DEFINITION", "")

POLL_SECONDS = 1
MAX_POLLS = 25  # Lambda timeout is 30s; leave headroom


def _response(status, body):
    return {
        "statusCode": status,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
        },
        "body": json.dumps(body),
    }


def run_athena_query(sql: str) -> dict:
    """Start a query, poll for completion, and shape the result set into rows."""
    start = athena.start_query_execution(
        QueryString=sql,
        QueryExecutionContext={"Database": DATABASE},
        WorkGroup=WORKGROUP,
    )
    qid = start["QueryExecutionId"]

    for _ in range(MAX_POLLS):
        info = athena.get_query_execution(QueryExecutionId=qid)
        state = info["QueryExecution"]["Status"]["State"]
        if state in ("SUCCEEDED", "FAILED", "CANCELLED"):
            break
        time.sleep(POLL_SECONDS)
    else:
        raise TimeoutError("Athena query did not finish within the Lambda window")

    if state != "SUCCEEDED":
        reason = info["QueryExecution"]["Status"].get("StateChangeReason", "unknown")
        raise RuntimeError(f"Query {state}: {reason}")

    result = athena.get_query_results(QueryExecutionId=qid)
    rows = result["ResultSet"]["Rows"]
    if not rows:
        return {"columns": [], "rows": []}

    # First row of an Athena result set is the header.
    columns = [c.get("VarCharValue", "") for c in rows[0]["Data"]]
    data = []
    for r in rows[1:]:
        values = [cell.get("VarCharValue") for cell in r["Data"]]
        data.append(dict(zip(columns, values)))
    return {"columns": columns, "rows": data, "queryId": qid}


def submit_batch_job(object_key: str) -> dict:
    if not BATCH_QUEUE or not BATCH_DEF:
        raise RuntimeError("Batch is not deployed in this stack (no subnets supplied).")
    res = batch.submit_job(
        jobName=f"process-{int(time.time())}",
        jobQueue=BATCH_QUEUE,
        jobDefinition=BATCH_DEF,
        containerOverrides={
            "environment": [{"name": "OBJECT_KEY", "value": object_key}]
        },
    )
    return {"jobId": res["jobId"], "jobName": res["jobName"]}


def handler(event, context):
    try:
        body = json.loads(event.get("body") or "{}")
    except json.JSONDecodeError:
        return _response(400, {"error": "Request body must be valid JSON"})

    action = body.get("action", "query")

    try:
        if action == "run_batch":
            key = body.get("objectKey")
            if not key:
                return _response(400, {"error": "objectKey is required for run_batch"})
            return _response(202, submit_batch_job(key))

        # default: run a SQL query
        sql = body.get("sql")
        if not sql:
            return _response(400, {"error": "sql is required"})
        # Guard rail for a learning environment: read-only queries only.
        if not sql.strip().lower().startswith(("select", "with", "show", "describe")):
            return _response(403, {"error": "Only read queries are allowed here"})
        return _response(200, run_athena_query(sql))

    except Exception as exc:  # noqa: BLE001 - surface the message while learning
        return _response(500, {"error": str(exc)})
