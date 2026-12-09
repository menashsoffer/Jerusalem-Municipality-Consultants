// Supplier-side people on top of the access fixture: an owner linked to SUPPLIER, a person
// whose link still waits, and the owner of a second supplier.
import { ACCESS_FIXTURE, SUPPLIER, UNIT_1 } from './access-fixture.ts';

export const OTHER_SUPPLIER = '40000000-0000-0000-0000-000000000002';
export const REQUEST = '50000000-0000-0000-0000-000000000001';

export const PEOPLE = {
  owner: '10000000-0000-0000-0000-0000000000a1',
  waiting: '10000000-0000-0000-0000-0000000000a2',
  otherOwner: '10000000-0000-0000-0000-0000000000a3',
} as const;

export const SUPPLIER_ACCOUNT_FIXTURE = `
  ${ACCESS_FIXTURE}
  insert into auth.users (id) values
    ('${PEOPLE.owner}'), ('${PEOPLE.waiting}'), ('${PEOPLE.otherOwner}');
  insert into public.suppliers (id, display_name) values ('${OTHER_SUPPLIER}', 'ספק אחר');
  insert into public.supplier_contacts (supplier_id, kind, value) values
    ('${SUPPLIER}', 'email', 'office@example.co.il');
  insert into public.engagement_requests
    (id, unit_id, subject, subject_key, estimated_value, value_includes_vat)
    values ('${REQUEST}', '${UNIT_1}', 'ייעוץ', 'consulting', 50000, true);
  -- Fixed ids: lists order links of the same moment by id, so the order is the same each run.
  insert into public.supplier_accounts (id, user_id, supplier_id, role, status, method, decided_at)
    values ('4f000000-0000-4000-8000-000000000001', '${PEOPLE.owner}', '${SUPPLIER}', 'owner',
        'active', 'email_match', now()),
      ('4f000000-0000-4000-8000-000000000002', '${PEOPLE.otherOwner}', '${OTHER_SUPPLIER}',
        'owner', 'active', 'invite', now());
  insert into public.supplier_accounts (id, user_id, supplier_id, role, method, proof_path)
    values ('4f000000-0000-4000-8000-000000000003', '${PEOPLE.waiting}', '${SUPPLIER}', 'owner',
      'document', 'link-proofs/a.pdf');
  insert into public.portal_people (user_id, first_name, last_name) values
    ('${PEOPLE.owner}', 'דנה', 'כהן'), ('${PEOPLE.otherOwner}', 'רון', 'לוי');
`;

export const RETIRED_SUPPLIER = '40000000-0000-0000-0000-000000000003';
export const DOCUMENTS = {
  approved: '60000000-0000-0000-0000-000000000001',
  pending: '60000000-0000-0000-0000-000000000002',
  other: '60000000-0000-0000-0000-000000000003',
} as const;

// Waiting documents (an insurance one has an approved predecessor) and an inactive supplier
// with an email, for the link and document decisions.
export const SUPPLIER_DOCUMENT_FIXTURE = `
  ${SUPPLIER_ACCOUNT_FIXTURE}
  insert into public.suppliers (id, display_name, status, status_reason, status_changed_on)
    values ('${RETIRED_SUPPLIER}', 'ספק שנסגר', 'inactive', 'נסגר', '2026-01-01');
  insert into public.supplier_contacts (supplier_id, kind, value) values
    ('${RETIRED_SUPPLIER}', 'email', 'closed@example.co.il');
  insert into public.supplier_documents (id, supplier_id, kind, storage_path, valid_until, status,
    reviewed_at) values
    ('${DOCUMENTS.approved}', '${SUPPLIER}', 'insurance', '${SUPPLIER}/old.pdf',
      '2030-01-01', 'approved', now());
  insert into public.supplier_documents (id, supplier_id, kind, storage_path, valid_until)
    values ('${DOCUMENTS.pending}', '${SUPPLIER}', 'insurance', '${SUPPLIER}/new.pdf',
      '2030-06-01'),
    ('${DOCUMENTS.other}', '${SUPPLIER}', 'bookkeeping', '${SUPPLIER}/book.pdf', '2030-06-01');
`;
