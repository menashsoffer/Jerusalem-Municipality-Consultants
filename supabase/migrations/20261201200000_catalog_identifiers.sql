-- Search a supplier by its company, nonprofit or VAT dealer number (issue #364).
-- The catalog gains `identifiers`: [supplierAt, value] for each stored number that was not
-- rejected. supplierAt is the supplier's position in `suppliers`. Candidates that no one has
-- approved yet (identifier_candidates) are not stored numbers and stay out. A private
-- person's ID number stays out too: the catalog is kept in the browser's cache, and the
-- supplier page already shows it to the editors who may see it.
-- The function stays security invoker, so the identifiers' RLS still decides who sees what.
-- A change to supplier_identifiers already raises the catalog version; this change raises it
-- once too, so that a browser holding a catalog without numbers loads it again.

create or replace function private.catalog_rows()
returns jsonb language sql stable security invoker set search_path = '' as $$
  with registry_at as (
    select r.id, (row_number() over (order by r.id) - 1)::int as at from public.registries r
  ), document_at as (
    select d.id, (row_number() over (order by d.id) - 1)::int as at
    from public.source_documents d
  ), supplier_at as (
    -- The same rows and order as catalog_suppliers(), so a position names a supplier there.
    select s.id, (row_number() over (order by s.id) - 1)::int as at
    from public.suppliers s where s.status <> 'merged'
  )
  select jsonb_build_object(
    'suppliers', private.catalog_suppliers(),
    'registries', coalesce((select jsonb_agg(jsonb_build_array(r.id, r.name,
      r.owner_unit_id, r.status) order by r.id) from public.registries r), '[]'::jsonb),
    'versions', coalesce((select jsonb_agg(jsonb_build_array(v.id, r.at, d.at,
      v.valid_from, v.valid_until) order by v.id)
      from public.registry_versions v left join registry_at r on r.id = v.registry_id
      left join document_at d on d.id = v.source_document_id), '[]'::jsonb),
    'fields', coalesce((select jsonb_agg(jsonb_build_array(f.id, r.at,
      f.source_text) order by f.id)
      from public.registry_fields f left join registry_at r on r.id = f.registry_id),
      '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(jsonb_build_array(c.id, c.name, c.parent_id)
      order by c.id) from public.categories c where c.active), '[]'::jsonb),
    'fieldCategories', coalesce((select jsonb_agg(jsonb_build_array(f.registry_field_id,
      f.category_id) order by f.registry_field_id, f.category_id)
      from public.registry_field_categories f), '[]'::jsonb),
    'units', coalesce((select jsonb_agg(jsonb_build_array(u.id, u.name) order by u.id)
      from public.org_units u), '[]'::jsonb),
    'documents', coalesce((select jsonb_agg(jsonb_build_array(d.id, d.url) order by d.id)
      from public.source_documents d), '[]'::jsonb),
    'identifiers', coalesce((select jsonb_agg(jsonb_build_array(a.at, i.value)
      order by a.at, i.value)
      from public.supplier_identifiers i join supplier_at a on a.id = i.supplier_id
      where i.review_status <> 'rejected' and i.scheme <> 'personal_id'), '[]'::jsonb)
  )
$$;

update private.catalog_version set counter = counter + 1 where singleton;
