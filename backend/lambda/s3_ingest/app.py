"""
s3_ingest Lambda
----------------
POST /upload-url

Body: { "filename": "incoming.csv" }

Returns a short-lived presigned PUT URL. The Angular app uploads the file
straight to S3 with that URL - the bytes never pass through Lambda or API
Gateway, which is the standard pattern for browser uploads.
"""

import json
import os
import uuid

import boto3

s3 = boto3.client("s3")
RAW_BUCKET = os.environ["RAW_BUCKET"]
URL_TTL_SECONDS = 300


def _response(status, body):
    return {
        "statusCode": status,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
        },
        "body": json.dumps(body),
    }


def handler(event, context):
    try:
        body = json.loads(event.get("body") or "{}")
    except json.JSONDecodeError:
        return _response(400, {"error": "Request body must be valid JSON"})

    filename = body.get("filename", "upload.csv")
    # Land everything under sales/ so the Glue crawler picks it up.
    key = f"sales/{uuid.uuid4().hex}-{filename}"

    url = s3.generate_presigned_url(
        ClientMethod="put_object",
        Params={"Bucket": RAW_BUCKET, "Key": key, "ContentType": "text/csv"},
        ExpiresIn=URL_TTL_SECONDS,
    )
    return _response(200, {"uploadUrl": url, "objectKey": key, "expiresIn": URL_TTL_SECONDS})
