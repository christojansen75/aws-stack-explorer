"""
Glue ETL job: raw CSV  ->  partitioned Parquet
----------------------------------------------
Reads the raw sales CSVs that land in s3://<raw>/sales/, cleans the data,
adds a partition column, and writes columnar Parquet to the curated bucket.
Athena (and later Snowflake) then query the curated Parquet, which is far
cheaper and faster than scanning raw CSV.

This is a Glue 4.0 (Spark) job. Upload it to
  s3://<curated>/glue-scripts/etl_job.py
then run the job (see docs/02-glue-etl.md).

Job arguments (set in the SAM template under DefaultArguments):
  --RAW_PATH      s3://<raw>/sales/
  --CURATED_PATH  s3://<curated>/sales_parquet/
  --DATABASE      aws-stack-explorer_db
"""

import sys

from awsglue.context import GlueContext
from awsglue.job import Job
from awsglue.utils import getResolvedOptions
from pyspark.context import SparkContext
from pyspark.sql import functions as F

args = getResolvedOptions(sys.argv, ["JOB_NAME", "RAW_PATH", "CURATED_PATH", "DATABASE"])

sc = SparkContext()
glue_context = GlueContext(sc)
spark = glue_context.spark_session
job = Job(glue_context)
job.init(args["JOB_NAME"], args)

# 1) Read raw CSV (header row, infer types)
raw = (
    spark.read.option("header", "true")
    .option("inferSchema", "true")
    .csv(args["RAW_PATH"])
)

# 2) Clean + enrich
cleaned = (
    raw.dropna(subset=["order_id", "amount"])
    .withColumn("amount", F.col("amount").cast("double"))
    .withColumn("order_date", F.to_date("order_date", "yyyy-MM-dd"))
    .withColumn("order_month", F.date_format("order_date", "yyyy-MM"))  # partition key
    .filter(F.col("amount") > 0)
)

# 3) Write partitioned Parquet (overwrite keeps reruns idempotent)
(
    cleaned.write.mode("overwrite")
    .partitionBy("order_month")
    .parquet(args["CURATED_PATH"])
)

job.commit()
