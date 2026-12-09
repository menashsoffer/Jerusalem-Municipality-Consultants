-- Part of #299: the Excel import moved to the api routes /imports/excel/stage, /decide and
-- /apply (#342, live in production; the site calls only the routes). The rule tests now run
-- through the routes, and the parity test is a recorded route test.
-- import_batch_candidates and promote_import_row stay: the routes still call them.

drop function public.stage_excel_import(jsonb);
drop function public.decide_import_rows(jsonb);
drop function public.apply_import_batch(uuid);
