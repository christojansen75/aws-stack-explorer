# Slim Python base for the Batch worker
FROM public.ecr.aws/docker/library/python:3.12-slim

WORKDIR /app
COPY process_job.py .
RUN pip install --no-cache-dir boto3

# AWS Batch runs this on the Fargate task
CMD ["python", "process_job.py"]
