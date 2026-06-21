import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface QueryResult {
  columns: string[];
  rows: Record<string, string>[];
  queryId?: string;
}

export interface UploadTicket {
  uploadUrl: string;
  objectKey: string;
  expiresIn: number;
}

export interface BatchJob {
  jobId: string;
  jobName: string;
}

/**
 * One thin wrapper around the API Gateway endpoints. Each method maps to a
 * Lambda behind /query or /upload-url. Keeping all HTTP here means the
 * dashboard component stays about presentation.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly base = environment.apiBaseUrl;

  constructor(private http: HttpClient) {}

  /** POST /query  -> runs Athena SQL, returns rows. */
  runQuery(sql: string): Observable<QueryResult> {
    return this.http.post<QueryResult>(`${this.base}/query`, { sql });
  }

  /** POST /upload-url -> presigned PUT URL for a direct-to-S3 upload. */
  getUploadUrl(filename: string): Observable<UploadTicket> {
    return this.http.post<UploadTicket>(`${this.base}/upload-url`, { filename });
  }

  /** PUT the file straight to S3 using the presigned URL (no API Gateway). */
  uploadToS3(url: string, file: File): Observable<unknown> {
    return this.http.put(url, file, { headers: { 'Content-Type': 'text/csv' } });
  }

  /** POST /query with action=run_batch -> submits an AWS Batch job. */
  runBatch(objectKey: string): Observable<BatchJob> {
    return this.http.post<BatchJob>(`${this.base}/query`, {
      action: 'run_batch',
      objectKey,
    });
  }
}
