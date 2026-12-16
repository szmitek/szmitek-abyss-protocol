// Node-only rehearsal. Accept fixture IDs, never app snapshots. There is no
// transport, billing journal access, account, or way to dispatch a real request.
import { closeSync, openSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { OfflineDeliveryLedger, textDigest, type DeliveryConsent, type DeliveryQuote } from '../../src/domain/textDelivery.ts';
import { prepareTextArcPreview, type MeasurementScope } from '../../src/domain/textArcPreview.ts';
import { estimateMaximum } from '../weekly-review-benchmark/budget.ts';
import { arcCases } from './fixtures.ts';
import { arcV2PromptVersion, arcV2Request } from './prepare-v2.ts';

const owner = 'fictional-owner';
// Artificial test thresholds in micro-PLN. No relationship to approved spend.
const monthly = 10_000_000;
const perRequest = 3_700_000;

export function rehearsalQuote(id: string, scope: MeasurementScope, issuedAt: number): DeliveryQuote {
  const sample = arcCases().find(c => c.id === id);
  if (!sample) throw Error('Expected a synthetic arc.');
  const preview = prepareTextArcPreview(sample.input, scope);
  const body = arcV2Request({ ...sample, input: preview.input });
  // Include the prompt, schema and evidence index, not just the mobile byte count.
  const estimate = estimateMaximum(body, 4096, 4);
  const date = new Date(issuedAt);
  const nextMonth = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
  return {
    id: `simulation:${id}:${scope}:${issuedAt}`, issuedAt, expiresAt: Math.min(nextMonth, issuedAt + 600_000),
    month: date.toISOString().slice(0, 7), maximumMicroPln: Math.ceil(estimate.maximumPln * 1e6),
    binding: {
      ownerId: owner, operationId: 'simulation:' + id, requestId: sample.input.requestId,
      inputDigest: textDigest(JSON.stringify(body)), providerId: 'offline-estimate-only',
      model: body.model, promptVersion: arcV2PromptVersion, dataVersion: preview.contractVersion,
      retentionVersion: 'simulation-no-body.v1',
    },
  };
}

// Initialization is explicit. Never silently reconstruct a lost journal.
export function initRehearsal(file: string) {
  closeSync(openSync(file, 'wx', 0o600));
  const db = new DatabaseSync(file);
  try {
    db.exec(`CREATE TABLE offline_claims (
      operation TEXT PRIMARY KEY, fingerprint TEXT UNIQUE NOT NULL,
      month TEXT NOT NULL, maximum INTEGER NOT NULL CHECK(maximum > 0)
    ) STRICT;`);
  } finally { db.close(); }
}

export function rehearsalStatus(file: string, id: string) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const row = db.prepare('SELECT month, maximum FROM offline_claims WHERE operation=?').get('simulation:' + id);
    return row ? { status: 'unknown_outcome', month: row.month, reserved: row.maximum } : null;
  } finally { db.close(); }
}

// One logical operation per fixture in a dedicated disposable database.
// A committed claim without a receipt stays unknown indefinitely. Never
// infer zero cost from a crash, clock change or expired confirmation.
export function rehearseClaim(file: string, id: string, scope: MeasurementScope, issuedAt: number,
  consent: DeliveryConsent, now: number) {
  const quote = rehearsalQuote(id, scope, issuedAt);
  const db = new DatabaseSync(file);
  try {
    db.exec(`PRAGMA busy_timeout=3000;
      PRAGMA synchronous=FULL;
      BEGIN IMMEDIATE;`);
    const operation = quote.binding.operationId;
    const prior = db.prepare('SELECT fingerprint, maximum FROM offline_claims WHERE operation=?').get(operation);
    const fingerprint = textDigest(JSON.stringify([quote, consent.quoteId, consent.bindingDigest,
      consent.maximumMicroPln, consent.confirmedAt]));
    if (prior) {
      if (prior.fingerprint !== fingerprint || prior.maximum !== quote.maximumMicroPln) throw Error('Conflicting claim.');
      db.exec('COMMIT');
      return { status: 'unknown_outcome', claimed: false, reserved: prior.maximum } as const;
    }
    const row = db.prepare('SELECT COALESCE(SUM(maximum),0) AS reserved FROM offline_claims WHERE month=?').get(quote.month);
    const spent = row?.reserved;
    if (typeof spent !== 'number' || !Number.isSafeInteger(spent) || spent < 0 ||
        spent >= monthly || quote.maximumMicroPln > perRequest) throw Error('Simulation cap reached.');
    const ledger = new OfflineDeliveryLedger(monthly - spent, monthly - spent);
    ledger.registerQuote(quote);
    ledger.reserve(owner, quote.binding, consent, now);
    if (!ledger.claimSubmission(owner, operation, now)) throw Error('Claim rejected.');
    db.prepare('INSERT INTO offline_claims VALUES (?, ?, ?, ?)').run(operation, fingerprint, quote.month, quote.maximumMicroPln);
    db.exec('COMMIT');
    return { status: 'simulated_submission', claimed: true, reserved: quote.maximumMicroPln } as const;
  } finally {
    // SQLite rolls uncommitted work back on close, including validation errors.
    db.close();
  }
}
