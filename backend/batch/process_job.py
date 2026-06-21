"""
Batch worker
------------
A container job that runs OFF the request path - the kind of heavier or
longer work you don't want a 30-second Lambda doing. Here it reads a CSV
object from the raw bucket, computes a per-region summary, and writes the
result back to the curated bucket.

It's triggered by the query_athena Lambda (action: run_batch), which passes
the object key in the OBJECT_KEY environment variable. AWS Batch places the
job on the Fargate queue and runs this container.

Build + push this image to ECR, then point the Batch job definition at it
(see docs/03-batch.md).
"""

import csv
import io
import json
import os
from collections import defaultdict

import boto3

s3 = boto3.client("s3")

RAW_BUCKET = os.environ.get("RAW_BUCKET")
CURATED_BUCKET = os.environ.get("CURATED_BUCKET")
OBJECT_KEY = os.environ.get("OBJECT_KEY")


def main():
    if not OBJECT_KEY:
        raise SystemExit("OBJECT_KEY env var not set; nothing to process")

    print(f"Processing s3://{RAW_BUCKET}/{OBJECT_KEY}")
    obj = s3.get_object(Bucket=RAW_BUCKET, Key=OBJECT_KEY)
    text = obj["Body"].read().decode("utf-8")

    totals = defaultdict(float)
    counts = defaultdict(int)
    for row in csv.DictReader(io.StringIO(text)):
        region = row.get("region", "unknown")
        try:
            amount = float(row.get("amount", 0) or 0)
        except ValueError:
            continue
        totals[region] += amount
        counts[region] += 1

    summary = [
        {"region": r, "total_amount": round(totals[r], 2), "order_count": counts[r]}
        for r in sorted(totals)
    ]

    out_key = f"batch-summaries/{os.path.basename(OBJECT_KEY)}.json"
    s3.put_object(
        Bucket=CURATED_BUCKET,
        Key=out_key,
        Body=json.dumps(summary, indent=2).encode("utf-8"),
        ContentType="application/json",
    )
    print(f"Wrote summary to s3://{CURATED_BUCKET}/{out_key}")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
