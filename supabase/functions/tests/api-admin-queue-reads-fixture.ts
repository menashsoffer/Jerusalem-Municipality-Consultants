// Rows for the admin-queue read tests: an address the map did not find, error telemetry at
// several ages, job runs and an import batch.
export const READS_FIXTURE = `
  insert into public.supplier_contacts (id, supplier_id, kind, value) values
    ('42000000-0000-0000-0000-0000000000e1', '40000000-0000-0000-0000-000000000001',
      'address', 'רחוב לא קיים 1, ירושלים');
  insert into public.address_checks (contact_id, checked_value, result, map_label) values
    ('42000000-0000-0000-0000-0000000000e1', 'רחוב לא קיים 1, ירושלים', 'not_found', null);
  insert into public.web_telemetry (name, error_code, boundary, created_at) values
    ('error', 'unexpected', 'root', now() - interval '1 day'),
    ('error', 'http_403', 'route', now() - interval '3 days'),
    ('error', 'http_5xx', 'route', now() - interval '30 days'),
    ('error', 'http_404', 'route', now() - interval '400 days');
  insert into public.job_runs (job, status, finished_at) values
    ('threshold_proposals', 'ok', now()), ('address_checks', 'failed', now());
  insert into public.import_batches (script_name, status, row_count) values
    ('load_registry.py', 'loaded', 12);
`;
