import { initDatabase, db } from './db.mjs';
import { generateRecurrenceDates } from '../src/lib/recurrence.js';
import { randomUUID } from 'node:crypto';

function parseJson(value, fallback = null) {
  if (!value) return fallback;
  if (typeof value === 'object') return value;
  try { return JSON.parse(value); } catch { return fallback; }
}

function occurrenceKey(value) { return new Date(value).toISOString().slice(0, 16); }
function mysqlDate(value) { return new Date(value).toISOString().slice(0, 19).replace('T', ' '); }

async function copyItems(pool, targetId, sourceId, creatorId) {
  const [items] = await pool.execute('SELECT * FROM voice_service_items WHERE service_id = ? ORDER BY sequence_no', [sourceId]);
  for (const item of items) await pool.execute(
    'INSERT INTO voice_service_items (id, service_id, sequence_no, item_type, title, source_id, content_json, duration_minutes, audience_visible, operator_only, status, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [randomUUID(), targetId, item.sequence_no, item.item_type, item.title, item.source_id, item.content_json, item.duration_minutes, item.audience_visible, item.operator_only, 'planned', creatorId],
  );
}

const pool = await initDatabase();
let generated = 0;
try {
  const [roots] = await pool.execute('SELECT * FROM voice_services WHERE recurrence_parent_id IS NULL AND recurrence_rule IS NOT NULL AND scheduled_start IS NOT NULL');
  const now = new Date();
  for (const root of roots) {
    const rule = parseJson(root.recurrence_rule);
    if (!rule) continue;
    const [exceptions] = await pool.execute('SELECT * FROM voice_service_recurrence_exceptions WHERE series_id = ?', [root.id]);
    const byKey = new Map(exceptions.map(item => [String(item.occurrence_key), item]));
    for (const date of generateRecurrenceDates(root.scheduled_start, rule, { horizonDays: 180 })) {
      if (date <= now) continue;
      const key = occurrenceKey(date); const exception = byKey.get(key);
      if (exception?.action === 'skip') continue;
      const scheduled = exception?.scheduled_start ? new Date(exception.scheduled_start) : date;
      const override = parseJson(exception?.override_json, {});
      const id = randomUUID();
      const [result] = await pool.execute(
        'INSERT IGNORE INTO voice_services (id, personal_workspace_id, church_id, organisation_id, branch_id, created_by, recurrence_parent_id, occurrence_key, title, service_type, description, scheduled_start, duration_minutes, timezone, theme, preacher, notes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [id, root.personal_workspace_id, root.church_id, root.organisation_id, root.branch_id, root.created_by, root.id, key, override.title || root.title, override.service_type || root.service_type, override.description ?? root.description, mysqlDate(scheduled), override.duration_minutes ?? root.duration_minutes, override.timezone || root.timezone, override.theme ?? root.theme, override.preacher ?? root.preacher, override.notes ?? root.notes, exception?.action === 'cancel' ? 'cancelled' : 'scheduled'],
      );
      if (result.affectedRows) { generated += 1; await copyItems(pool, id, root.id, root.created_by); }
    }
  }
  console.log(`Generated ${generated} recurring service occurrence(s).`);
} finally {
  await pool.end();
}
