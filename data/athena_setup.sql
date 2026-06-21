-- ---------------------------------------------------------------------------
-- Step 1 (manual): create an Athena table directly over the raw CSV.
-- Run these in the Athena query editor, selecting the project workgroup
-- and the "<project>_db" database.
--
-- This lets you get the core loop working BEFORE you touch Glue. In step 2,
-- Glue produces a cleaner Parquet table and you can drop this one.
-- ---------------------------------------------------------------------------

-- Replace <RAW_BUCKET> with the RawBucketName from the SAM stack outputs.
CREATE EXTERNAL TABLE IF NOT EXISTS sales_raw (
  order_id   STRING,
  order_date STRING,
  region     STRING,
  product    STRING,
  amount     DOUBLE
)
ROW FORMAT SERDE 'org.apache.hadoop.hive.serde2.OpenCSVSerde'
WITH SERDEPROPERTIES ('separatorChar' = ',', 'skip.header.line.count' = '1')
LOCATION 's3://<RAW_BUCKET>/sales/'
TBLPROPERTIES ('skip.header.line.count' = '1');

-- Sanity check
SELECT region, SUM(amount) AS total_revenue, COUNT(*) AS orders
FROM sales_raw
GROUP BY region
ORDER BY total_revenue DESC;

-- This is the query the Angular dashboard runs by default.
