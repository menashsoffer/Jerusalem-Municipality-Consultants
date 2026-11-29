-- Data fix, approved by Menash on 29.11.2026 (decision card "כל 43"; list in
-- reviews/field-tags-2026-11-29.md in the project files, issue #318). Registry fields kept
-- their section codes ("א.", "א'1") in the text, or had letters split and words mixed up by
-- the PDF extraction. Codes move to source_code and the text is corrected.
--
-- This replaces 20261129230000, which failed in production: four fields, once corrected, are
-- the same as a field already in their registry, and in each case the same supplier is listed
-- on both. So the duplicate membership is removed (when no engagement request uses it), any
-- other membership moves to the kept field, and the duplicate field is removed. A corrected
-- text that would still collide with another field is skipped rather than failing the file.
-- Rows that do not exist are skipped, so the file does nothing on staging.

create temporary table field_fixes (field_id uuid primary key, new_text text not null,
  new_code text) on commit drop;

insert into field_fixes (field_id, new_text, new_code) values
  ('a99f6bf0-17d3-4d43-9ed5-e7f48fad5ed9',
    'תכנון ובניה', 'א'),
  ('ef640028-e998-4e4b-828b-18e8ad77b415',
    'מיסוי מוניציפלי', 'ב'),
  ('098e4527-fbf7-4973-b316-a87b1c3e8cf4',
    'נכסים במקרקעין', 'ג'),
  ('35378fd9-061e-4b21-b6f1-5bf4ab51f430',
    'משפט מינהלי', 'ד'),
  ('feb36db0-7c92-4f47-8f3e-e5eef9aae957',
    'ליטיגציה מינהלית', 'ה'),
  ('2e72caf5-f826-41c6-9891-bb0e9ed680ce',
    'ליטיגציה אזרחית', 'ו'),
  ('582d76d0-6cc7-4fcb-bebc-188aed74cbd8',
    'ביטוח', 'ז'),
  ('9d445e21-42ea-4e36-ae12-889d9feedee0',
    'חוזים והתקשרויות', 'ח'),
  ('9cca7f76-a3e7-4104-844c-0bad5a41c60e',
    'תובענות ייצוגיות', 'ט'),
  ('c48ab943-60fc-47bc-acd9-975e40fca32f',
    'תאגידים ותאגידים עירוניים', 'טו'),
  ('710d72ae-8fd1-4e59-b95f-4ddd74878a13',
    'נזיקין', 'טז'),
  ('f5b3883d-14d3-47a2-ab94-d53717649caa',
    'פירוקים וכינוסים', 'י'),
  ('98803041-e21e-42a3-80d8-b172862765fd',
    'משאבי אנוש, יחסי עבודה ומשמעת', 'יא'),
  ('6910d928-d6b4-46b8-a3dc-1a53ea5a8364',
    'חינוך', 'יב'),
  ('78a5132b-6212-4311-950d-c5e073d98fd7',
    'רווחה ומשפחה', 'יג'),
  ('7be60f11-bc6e-4f7b-a6de-d9cf65feab95',
    'דיני קניין', 'יד'),
  ('f69764ab-e34b-4f65-85f6-b1128174931f',
    'ביקורת', 'יז'),
  ('8f8b29ac-4e0c-4512-a51f-a9efb4fd7bf3',
    'דיני איכות הסביבה', 'יח'),
  ('4b7af0dc-1dcf-4cdb-9cd3-4ec78f508ea9',
    'מיסים', 'יט'),
  ('36365283-b408-445e-8b5c-48a330a821b8',
    'משפט מנהלי כלכלי', 'כ'),
  ('1ae92f17-ec00-4910-8db6-f82392933f25',
    'דיני שלטון מקומי', 'כא'),
  ('c2538fad-3008-4bfe-92d3-935b9f874dcf',
    'גישור פישור', 'כב'),
  ('4cee3821-b8b3-40ee-96a2-9d0c0070996a',
    'בנקאות ומימון', 'כג'),
  ('b65aa140-5588-40f9-8282-27134878cdfa',
    'משפט מסחרי', 'כד'),
  ('a79b68e9-9c3f-40ad-af62-8ba24d0e87f2',
    'קניין רוחני', 'כה'),
  ('c6157b70-b5f4-478e-a23e-fff132e86243',
    'רשלנות רפואית', 'כו'),
  ('f879f26a-3aec-4b63-8cb4-7f8b1fb2919a',
    'מתח נמוך', 'א''1'),
  ('2c995c41-0f17-4b5c-a0d5-1c5d8a72a63e',
    'חירום מזרח העיר', 'ב''1'),
  ('b1948414-8dd5-43f7-877c-afba513dfa0d',
    'מתח נמוך; מוכנות לחירום; חירום מזרח העיר', 'א''1; א''2; ב''1'),
  ('1a1eb3a6-1454-45c3-8573-db3a5d2dce0c',
    'מתח נמוך; חירום מזרח העיר', 'א''1; ב''1'),
  ('5b41a269-9941-47db-a578-298badc098dc',
    'מוכנות לחירום; חירום מזרח העיר', 'א''2; ב''1'),
  ('415dc953-d9a9-4354-9c5b-c118ead4f6ad',
    'יועצים לשירותים פיננסיים ובדיקות שכר', null),
  ('5863a4f5-c8d6-4744-af7f-be0a93c7d7ba',
    'הדתות, מחשבת ישראל, עיון במקרא ומדע', null),
  ('c8a330f7-9fb1-46b7-bd4a-955ba73bc30a',
    'הוראת ערבית, הוראת עברית', null),
  ('3d7eebb8-824e-47d0-8672-5da768a61df8',
    'ערבית מדוברת וספרותית', null),
  ('9c02b27f-3ffe-45e9-867b-8896b187fbdf',
    'ניהול פרויקטים, בודק חשמל 3,2,1, תאורה, תקשורת ותקשוב, כמאי', null),
  ('55c92566-7159-4ce5-aef3-f629583db477',
    'ניהול פרויקטים, אדריכלות ועיצוב פנים', null),
  ('ed297557-db32-4996-87e4-076e4519b1da',
    'קונסטרוקציה, חשמל, כיבוי אש', null),
  ('69aae802-df48-434f-939f-a1b2dbfb697e',
    'ניהול פרויקטים, בודק חשמל 3,2,1, תאורה, תקשורת ותקשוב, כמאי', null),
  ('7572a2f7-ccd3-4c1a-8e87-3f87ca28efa4',
    'תשתיות, כמאי, מהנדס דרכים, ניהול פרויקטים, אינסטלציה, תיאום תנועה, כבישים וחנייה', null),
  ('4e483cdf-9c59-43f6-831f-aa2e65fadff9',
    'נגישות מתו"ס , קונסטרוקציה, יציבות מבנים', null);

create temporary table field_merges (source_id uuid primary key, target_id uuid not null)
  on commit drop;

insert into field_merges (source_id, target_id) values
  ('420968d8-89c0-4268-be0c-0aa37af303b9', 'e96d25c9-bf14-432d-b99f-2fa4fcb49f2b'),
  ('6bae31e9-3fb9-4cfd-a4de-ee7f08794222', '4e483cdf-9c59-43f6-831f-aa2e65fadff9'),
  ('ed297557-db32-4996-87e4-076e4519b1da', 'baa66c9c-481e-4191-909a-9d91c5005229'),
  ('9c02b27f-3ffe-45e9-867b-8896b187fbdf', '2d0f9ace-dea5-4fbd-856b-bfcadd02374e');

-- Only pairs where both fields exist in the same registry.
delete from field_merges g
where not exists (select 1 from public.registry_fields s join public.registry_fields t
  on t.registry_id = s.registry_id where s.id = g.source_id and t.id = g.target_id);

-- The same supplier on both fields in the same version: the source row is a duplicate.
delete from public.memberships m
using field_merges g
where m.registry_field_id = g.source_id
  and exists (select 1 from public.memberships o
    where o.supplier_id = m.supplier_id and o.registry_version_id = m.registry_version_id
      and o.registry_field_id = g.target_id)
  and not exists (select 1 from public.engagement_requests e where e.membership_id = m.id);

update public.memberships m set registry_field_id = g.target_id
from field_merges g
where m.registry_field_id = g.source_id
  and not exists (select 1 from public.memberships o
    where o.supplier_id = m.supplier_id and o.registry_version_id = m.registry_version_id
      and o.registry_field_id = g.target_id);

delete from public.registry_field_categories c
using field_merges g
where c.registry_field_id = g.source_id
  and not exists (select 1 from public.memberships m where m.registry_field_id = g.source_id);

delete from public.registry_fields f
using field_merges g
where f.id = g.source_id
  and not exists (select 1 from public.memberships m where m.registry_field_id = g.source_id);

update public.registry_fields f
set source_text = x.new_text, source_code = coalesce(x.new_code, f.source_code)
from field_fixes x
where f.id = x.field_id
  and not exists (select 1 from public.registry_fields o
    where o.registry_id = f.registry_id and o.id <> f.id
      and lower(trim(o.source_text)) = lower(trim(x.new_text)))
  and (select count(*) from field_fixes y join public.registry_fields p on p.id = y.field_id
    where p.registry_id = f.registry_id
      and lower(trim(y.new_text)) = lower(trim(x.new_text))) = 1;
