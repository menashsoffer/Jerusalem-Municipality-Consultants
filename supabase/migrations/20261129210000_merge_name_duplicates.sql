-- Data fix, approved by Menash on 29.11.2026 (decision card "דרגות 1 ו-2 (14 קבוצות)"; list in
-- reviews/name-duplicates-2026-11-29.md in the project files, issue #316). These suppliers have
-- matching names and, in tier 1, the same phone or email, so each group is one body loaded
-- more than once. Each source is merged into the group's target the way
-- 20261123170000_merge_identifier_duplicates.sql does: its name becomes a published name of
-- the target, its children move, and it is marked merged (reversible, nothing is deleted).
-- A pair is skipped unless both rows exist and are still active, so the file does nothing on
-- staging. Tier 3 (תפנית, זיו האפט, הזירה הבינתחומית, ז'ראר בכר) stays separate on purpose.

create temporary table name_duplicates (source_id uuid primary key, target_id uuid)
  on commit drop;

insert into name_duplicates (source_id, target_id) values
  -- Tier 1: matching name and a shared phone or email.
  ('ac2b2889-244b-4c91-a834-7ca4c77d06fc', '1e1f6095-c976-46d1-8382-833859e628d7'),
  ('f086ce6e-f61c-4f8c-986a-1be56e00a86b', 'c10e4f93-00bc-4051-9b34-0172feb98028'),
  ('bb2e2b48-4855-48a0-bb6c-38dc57d08dfe', '7c1994da-1635-4322-847a-042d91ca9cae'),
  ('e439871e-1e62-493e-8622-eae13ce857fe', 'ff9a8824-8592-46a6-b17d-a4019ab44a8b'),
  ('63737608-c778-4155-b88c-3165aa8f6ce5', 'ff9a8824-8592-46a6-b17d-a4019ab44a8b'),
  ('9b56b876-b376-4aad-8b36-2d23d8ba4587', '7e53f152-02c1-4763-a933-cd2f3dbe067f'),
  ('c6a4a34f-36eb-485f-b1db-b84057abb62c', '8255eb6b-bf2b-41fa-9cbe-08e1f982f246'),
  ('e305bdab-affd-4919-8e7d-6ac5a84edd25', '38dd7934-945c-4d18-a9be-68df4dc55de2'),
  ('b9b4974e-478a-41a8-a1d4-45238805105f', '584061b9-887b-4965-9e05-4162e97ee414'),
  ('6ae79226-ddc5-4d5d-a68d-46a99d84b62d', '41009851-6581-493d-a523-94338cc81047'),
  ('79bf42bc-2f34-4851-8927-1896a7a63534', '4de66c6b-dc6b-45ca-8e3c-5e3a61972b94'),
  -- Tier 2: likely the same supplier, approved together with tier 1.
  ('7a074d60-05c1-4903-ab14-55c337a123f4', '5e69490f-555b-42e0-883b-31b6b5dd6960'),
  ('9939963a-b35c-4ab7-b991-aa4a7499aa16', '5e69490f-555b-42e0-883b-31b6b5dd6960'),
  ('fa162598-934c-4d6f-9b22-f1514c1dd1f5', '5e69490f-555b-42e0-883b-31b6b5dd6960'),
  ('fc7acb3a-e571-406d-80f4-0f637ed695fd', '58a7c170-8791-4366-a847-0d60b196eef5'),
  ('dd2b3b81-7676-4ea5-a84e-0fcae9224d7e', 'de48b130-5f7e-4814-8519-f7d33f443281'),
  ('e6cc9cd8-3da8-478d-aa35-252d647a7681', '7d0c636f-6e89-4213-a2e0-317a91ea685e');

do $$
declare
  pair record;
begin
  for pair in
    select d.source_id, d.target_id, s.display_name
    from name_duplicates d
    join public.suppliers s on s.id = d.source_id and s.status = 'active'
    join public.suppliers t on t.id = d.target_id and t.status = 'active'
    order by d.source_id
  loop
    insert into public.supplier_names (supplier_id, name, kind)
    values (pair.target_id, pair.display_name, 'as_published')
    on conflict do nothing;
    perform private.move_supplier_children(pair.source_id, pair.target_id);
    update public.suppliers set status = 'merged', merged_into_id = pair.target_id
    where id = pair.source_id;
  end loop;
end;
$$;
