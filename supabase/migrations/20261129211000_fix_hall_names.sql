-- Data fix, approved by Menash on 29.11.2026 (decision card "כל 37"; list in
-- reviews/reversed-hall-names-2026-11-29.md in the project files, issue #317). The PDF
-- extraction read some multi-line hall cells in the wrong order, so these display names have
-- their words mixed up. Only display_name changes: the old name is kept as a former name so
-- search by it still finds the hall, and name_as_published stays as loaded because the hall
-- details loader matches rows by it. A row is skipped unless it exists and is not merged, so
-- the file does nothing on staging.

create temporary table hall_names (supplier_id uuid primary key, new_name text not null)
  on commit drop;

insert into hall_names (supplier_id, new_name) values
  ('27f7e801-3697-43d4-aaf2-b3ea402558b4', 'מרכז הקונגרסים בנייני האומה – אולם אוסישקין'),
  ('ae65b4f8-b8fc-46d0-840f-fbb3b84ee909', 'מרכז הקונגרסים בנייני האומה – אולם אורנים'),
  ('071fdbe3-6258-455a-a58b-ba32d37c75fb', 'מרכז הקונגרסים בנייני האומה – אולם אשכול'),
  ('fab0c21f-1cb3-40a3-bb38-eb6fbfa506e7', 'מרכז הקונגרסים בנייני האומה – אולם דולצ''ין'),
  ('82994840-da5b-4e0c-aa79-83c186a9a978', 'מרכז הקונגרסים בנייני האומה – אולם תצוגות'),
  ('1f2378d6-f28f-4f78-ba1f-4bcee7f6f1c3', 'מרכז הקונגרסים בנייני האומה – אולם טדי'),
  ('e7401d5b-a98b-44c5-bc94-7970e3ec70b1', 'תיאטרון ירושלים – אולם האולפן'),
  ('3c584b6d-28bd-4a8b-8c7f-538b1ab77e23', 'תיאטרון ירושלים – אולם הנרי קראון'),
  ('b3177851-4953-44ad-8337-622c3c9376b6', 'תיאטרון ירושלים – אולם מיקרו'),
  ('9fd28414-f0b3-4803-9eb5-94b18f751a9e', 'תיאטרון ירושלים – אולם עוזי וכסלר'),
  ('78990a93-03a6-4501-ba3e-326dee6f1da4', 'תיאטרון ירושלים – אולם רבקה קראון'),
  ('628f18f0-4def-409f-9095-5ef9c19fedf1', 'תיאטרון ירושלים – אולם שרובר'),
  ('9cf706f3-4c58-4a51-a007-fd14a173443e', 'מוזיאון ארצות המקרא – אולם אודיטוריום'),
  ('865deca8-a55d-46be-980c-8aee716392ab', 'מוזיאון ארצות המקרא – גינה'),
  ('8edeeba1-be96-40bc-a055-67567fd5780b', 'מוזיאון ארצות המקרא – תאטרון'),
  ('3795601c-45aa-42b2-bcc9-21d009791275', 'מוזיאון ארצות המקרא – סביב שולחנות'),
  ('33746aa2-b127-4ff9-9636-2571df87cd3d', 'גבעת התחמושת, המרכז למורשת ששת הימים – אולם אודיטוריום'),
  ('8ba10f33-f94c-4a15-8751-620fdf6dba21', 'גבעת התחמושת, המרכז למורשת ששת הימים – אמפי גדול'),
  ('11692b24-c036-4d0f-bc5e-0ce18652ec55', 'גבעת התחמושת, המרכז למורשת ששת הימים – אמפי חדש'),
  ('eefe0197-2b82-4570-a24b-da669783dfc2', 'גבעת התחמושת, המרכז למורשת ששת הימים – גן אירועים'),
  ('8ba51111-86d6-4d93-85e6-f5e3c450de60', 'גבעת התחמושת, המרכז למורשת ששת הימים – אולם כנסים ואירועים ורחבה מבוארת'),
  ('bf790b59-34de-484e-9ecc-b3db710d5ac8', 'מרכז ציפורי להכשרה ולמנהיגות – אולם שקד'),
  ('210111b5-5814-4871-bce5-e48c4feb60ee', 'מרכז ציפורי להכשרה ולמנהיגות – חדר האוכל'),
  ('215625a2-c16e-4a0b-a9bb-5a147fa9794e', 'מרכז ציפורי להכשרה ולמנהיגות – חדר נרקיס'),
  ('901b135c-1279-42a4-b50b-e874aab56e24', 'סטודיו למשחק ניסן נתיב (עמותה לטיפוח אומנות הבמה) – אולם בוכריס'),
  ('27d13214-015f-4d98-a925-71b2bd3a638d', 'סטודיו למשחק ניסן נתיב (עמותה לטיפוח אומנות הבמה) – אולם תאטרון הסטודיו'),
  ('ae0ac12a-c039-4720-af08-fbd17b4bbf05', 'בית מזיא לתאטרון – 2 אולמות'),
  ('6f04d64e-be26-4a65-9ec7-c73417d518bb', 'בית מחול שלם – אולם 3+4 למחול עכשווי'),
  ('1d842796-4831-46d6-a7a6-6ebff834c840', 'המרכז העולמי למורשת יהודי צפון אפריקה'),
  ('0128211e-3453-4c3d-92bd-8b30e31c07cf', 'מכון ירושלים למחקרי מדיניות (אגודת ידידי האוניברסיטה העברית)'),
  ('5fa38a25-1019-4ed8-a958-a742e73bb3db', 'מוזיאון המדע – שטח חוץ'),
  ('67e556f9-e866-4c31-bd0a-e7cbf150aac7', 'מוזיאון המדע – אולם'),
  ('e9818aa0-f226-4367-afbe-ce7ce192213b', 'היכל הפיס ארנה (חברת אריאל)'),
  ('a1a36e63-9930-40b8-8208-07cb4aabf1f7', 'בריכת הסולטן'),
  ('a9becf51-09d7-4342-be6a-81add47d4d3e', 'גבעת התחמושת – אולם אירועים'),
  ('17c5a799-82d6-4c59-8959-8949703f2277', 'בנייני האומה – אוסישקין, לא כולל יציע'),
  ('fab2bc23-d81e-4115-91f3-1c44a622772b', 'בנייני האומה – אוסישקין, כולל יציע');

insert into public.supplier_names (supplier_id, name, kind)
select s.id, s.display_name, 'former_name'
from hall_names h join public.suppliers s on s.id = h.supplier_id
where s.status <> 'merged' and s.display_name <> h.new_name
on conflict do nothing;

update public.suppliers s set display_name = h.new_name
from hall_names h
where s.id = h.supplier_id and s.status <> 'merged' and s.display_name <> h.new_name;
