begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(17);
select has_column('public', 'import_rows', 'decision', 'import_rows.decision exists');
select has_column('public', 'import_rows', 'target_supplier_id',
  'import_rows.target_supplier_id exists');
select has_column('public', 'import_rows', 'edited', 'import_rows.edited exists');
select has_column('public', 'import_rows', 'error', 'import_rows.error exists');
select has_column('public', 'source_documents', 'storage_path',
  'source_documents.storage_path exists');
select col_is_null('public', 'source_documents', 'url', 'source URL is optional');
-- The import runs through the api routes /imports/excel/*; the flow checks that called the
-- old functions are in excel-import-flow-test.ts.
select hasnt_function('public', 'stage_excel_import', array['jsonb']);
select hasnt_function('public', 'decide_import_rows', array['jsonb']);
select hasnt_function('public', 'apply_import_batch', array['uuid']);
select ok((select not public and file_size_limit = 5242880 from storage.buckets
  where id = 'source-files'), 'source bucket is private and limited to 5 MiB');
select is((select count(*)::integer from pg_policies where schemaname = 'storage'
  and tablename = 'objects' and policyname like 'source_files_%'), 4,
  'source file operations have dedicated policies');
select ok((select pg_get_triggerdef(oid) like '%edited%' and pg_get_triggerdef(oid) like '%raw%'
  from pg_trigger where tgrelid = 'public.import_rows'::regclass and tgname = 'audit_row'),
  'import row audit hides source and edited values');
insert into auth.users (id) values ('18800000-0000-0000-0000-000000000002');
insert into public.profiles (user_id, first_name, last_name, email, job_title, purpose, status,
  reviewed_at) values
  ('18800000-0000-0000-0000-000000000002', 'Audit', 'Test', 'audit-test@example.test', 'staff',
    'testing import', 'active', now());
insert into public.role_grants (user_id, role) values
  ('18800000-0000-0000-0000-000000000002', 'auditor');
-- A staged file and row, written as the owner, that an auditor must not see.
insert into storage.objects (bucket_id, name, metadata)
  values ('source-files', 'excel/cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc.xlsx', '{"size": 500}');
insert into public.source_documents (id, file_name, content_sha256, storage_path) values
  ('48800000-0000-0000-0000-0000000000d1', 'pgtap-test.xlsx', repeat('c', 64),
    'excel/' || repeat('c', 64) || '.xlsx');
insert into public.import_batches (id, source_document_id, script_name) values
  ('48800000-0000-0000-0000-0000000000b1', '48800000-0000-0000-0000-0000000000d1', 'excel');
insert into public.import_rows (batch_id, row_number, raw) values
  ('48800000-0000-0000-0000-0000000000b1', 2, '{"name":"Excel test supplier"}');
select is((select count(*)::integer from public.import_rows), 1, 'the owner sees the staged row');
select set_config('request.jwt.claims',
  '{"sub":"18800000-0000-0000-0000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::integer from public.import_rows), 0,
  'auditor cannot read import rows directly');
select is((select count(*)::integer from storage.objects where bucket_id = 'source-files'), 0,
  'auditor cannot read source files directly');
select is((select count(*)::integer from public.source_documents where storage_path is not null), 0,
  'auditor cannot read source file metadata');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('source-files', 'blocked.xlsx')$$,
  '42501', null, 'auditor cannot upload source files');
reset role;
select * from finish();
rollback;
