import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService, QueryResult } from '../services/api.service';

const DEFAULT_SQL =
  'SELECT region, SUM(amount) AS total_revenue, COUNT(*) AS orders\n' +
  'FROM sales_raw\nGROUP BY region\nORDER BY total_revenue DESC';

/**
 * The whole learning loop in one screen:
 *   1. Run a SQL query   -> POST /query   -> Lambda -> Athena
 *   2. Upload a CSV      -> POST /upload-url -> presigned PUT -> S3
 *   3. Kick off a Batch job on the uploaded object
 * Each panel maps to one path in the architecture diagram.
 */
@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <header class="bar">
      <div class="mark">▤</div>
      <div>
        <h1>AWS Stack Explorer</h1>
        <p class="sub">S3 · Lambda · API Gateway · Athena · Glue · Batch</p>
      </div>
    </header>

    <main>
      <!-- Panel 1: query -->
      <section class="panel">
        <div class="panel-head">
          <span class="step">01</span>
          <h2>Query</h2>
          <span class="path">Lambda → Athena → S3</span>
        </div>
        <textarea [(ngModel)]="sql" spellcheck="false" rows="5"></textarea>
        <button class="go" (click)="runQuery()" [disabled]="loading()">
          {{ loading() ? 'Running…' : 'Run query' }}
        </button>

        @if (error()) {
          <p class="error">{{ error() }}</p>
        }

        @if (result(); as r) {
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  @for (col of r.columns; track col) { <th>{{ col }}</th> }
                </tr>
              </thead>
              <tbody>
                @for (row of r.rows; track $index) {
                  <tr>
                    @for (col of r.columns; track col) { <td>{{ row[col] }}</td> }
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <p class="meta" *ngIf="r.queryId">query id: {{ r.queryId }}</p>
        }
      </section>

      <!-- Panel 2: upload + batch -->
      <section class="panel">
        <div class="panel-head">
          <span class="step">02</span>
          <h2>Ingest &amp; process</h2>
          <span class="path">S3 → Batch</span>
        </div>
        <label class="file">
          <input type="file" accept=".csv" (change)="pickFile($event)" />
          <span>{{ fileName() || 'Choose a CSV…' }}</span>
        </label>
        <div class="row">
          <button (click)="upload()" [disabled]="!selectedFile || uploading()">
            {{ uploading() ? 'Uploading…' : 'Upload to S3' }}
          </button>
          <button class="ghost" (click)="triggerBatch()" [disabled]="!lastKey()">
            Run Batch job
          </button>
        </div>
        @if (uploadMsg()) { <p class="ok">{{ uploadMsg() }}</p> }
        @if (batchMsg()) { <p class="ok">{{ batchMsg() }}</p> }
      </section>
    </main>
  `,
  styles: [
    `
      :host {
        display: block;
        min-height: 100vh;
        background: var(--bg);
        color: var(--ink);
        font-family: 'IBM Plex Mono', ui-monospace, monospace;
      }
      .bar {
        display: flex;
        align-items: center;
        gap: 16px;
        padding: 22px 28px;
        border-bottom: 1px solid var(--line);
      }
      .mark {
        font-size: 28px;
        color: var(--accent);
        line-height: 1;
      }
      h1 {
        font-family: 'Space Grotesk', sans-serif;
        font-size: 20px;
        letter-spacing: 0.02em;
        margin: 0;
      }
      .sub {
        margin: 2px 0 0;
        font-size: 12px;
        color: var(--mute);
        letter-spacing: 0.06em;
      }
      main {
        display: grid;
        grid-template-columns: 1fr;
        gap: 20px;
        max-width: 920px;
        margin: 0 auto;
        padding: 28px;
      }
      @media (min-width: 860px) {
        main { grid-template-columns: 3fr 2fr; align-items: start; }
      }
      .panel {
        background: var(--panel);
        border: 1px solid var(--line);
        border-radius: 10px;
        padding: 20px;
      }
      .panel-head {
        display: flex;
        align-items: baseline;
        gap: 12px;
        margin-bottom: 14px;
      }
      .step {
        font-family: 'Space Grotesk', sans-serif;
        color: var(--accent);
        font-weight: 700;
        font-size: 13px;
      }
      h2 {
        font-family: 'Space Grotesk', sans-serif;
        font-size: 15px;
        margin: 0;
      }
      .path {
        margin-left: auto;
        font-size: 11px;
        color: var(--mute);
        letter-spacing: 0.04em;
      }
      textarea {
        width: 100%;
        box-sizing: border-box;
        background: var(--bg);
        color: var(--ink);
        border: 1px solid var(--line);
        border-radius: 6px;
        padding: 12px;
        font-family: inherit;
        font-size: 13px;
        line-height: 1.5;
        resize: vertical;
      }
      textarea:focus { outline: 2px solid var(--accent); border-color: transparent; }
      button {
        margin-top: 12px;
        background: var(--accent);
        color: #1a1205;
        border: none;
        border-radius: 6px;
        padding: 9px 16px;
        font-family: 'Space Grotesk', sans-serif;
        font-weight: 700;
        font-size: 13px;
        cursor: pointer;
      }
      button:disabled { opacity: 0.45; cursor: not-allowed; }
      button.ghost {
        background: transparent;
        color: var(--accent);
        border: 1px solid var(--accent);
      }
      .row { display: flex; gap: 10px; flex-wrap: wrap; }
      .file {
        display: flex;
        align-items: center;
        gap: 10px;
        border: 1px dashed var(--line);
        border-radius: 6px;
        padding: 12px;
        cursor: pointer;
        font-size: 13px;
        color: var(--mute);
      }
      .file input { display: none; }
      .table-wrap { overflow-x: auto; margin-top: 16px; }
      table { width: 100%; border-collapse: collapse; font-size: 13px; }
      th, td { text-align: left; padding: 8px 12px; border-bottom: 1px solid var(--line); }
      th { color: var(--accent); font-weight: 500; font-size: 11px; letter-spacing: 0.05em; text-transform: uppercase; }
      .meta { margin-top: 10px; font-size: 11px; color: var(--mute); }
      .error { margin-top: 12px; color: #ff8d7b; font-size: 13px; }
      .ok { margin-top: 12px; color: #8fd9a8; font-size: 13px; word-break: break-all; }
    `,
  ],
})
export class DashboardComponent {
  sql = DEFAULT_SQL;

  loading = signal(false);
  uploading = signal(false);
  error = signal('');
  result = signal<QueryResult | null>(null);

  fileName = signal('');
  lastKey = signal('');
  uploadMsg = signal('');
  batchMsg = signal('');
  selectedFile: File | null = null;

  constructor(private api: ApiService) {}

  runQuery(): void {
    this.error.set('');
    this.result.set(null);
    this.loading.set(true);
    this.api.runQuery(this.sql).subscribe({
      next: (r) => {
        this.result.set(r);
        this.loading.set(false);
      },
      error: (e) => {
        this.error.set(e?.error?.error ?? 'Query failed — check the Lambda logs');
        this.loading.set(false);
      },
    });
  }

  pickFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.selectedFile = input.files?.[0] ?? null;
    this.fileName.set(this.selectedFile?.name ?? '');
    this.uploadMsg.set('');
    this.batchMsg.set('');
  }

  upload(): void {
    if (!this.selectedFile) return;
    const file = this.selectedFile;
    this.uploading.set(true);
    this.uploadMsg.set('');
    this.api.getUploadUrl(file.name).subscribe({
      next: (ticket) => {
        this.api.uploadToS3(ticket.uploadUrl, file).subscribe({
          next: () => {
            this.lastKey.set(ticket.objectKey);
            this.uploadMsg.set(`Uploaded to ${ticket.objectKey}`);
            this.uploading.set(false);
          },
          error: () => {
            this.uploadMsg.set('Direct S3 upload failed — check bucket CORS');
            this.uploading.set(false);
          },
        });
      },
      error: () => {
        this.uploadMsg.set('Could not get an upload URL');
        this.uploading.set(false);
      },
    });
  }

  triggerBatch(): void {
    const key = this.lastKey();
    if (!key) return;
    this.batchMsg.set('Submitting…');
    this.api.runBatch(key).subscribe({
      next: (job) => this.batchMsg.set(`Batch job submitted: ${job.jobName}`),
      error: (e) =>
        this.batchMsg.set(e?.error?.error ?? 'Batch not deployed in this stack'),
    });
  }
}
