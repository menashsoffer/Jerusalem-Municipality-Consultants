// Rows for the registry verification tests, on top of ACCESS_FIXTURE (a registry of UNIT_1 with
// one version): the version starts on 2026-01-01 and holds one supplier to review.
import { REGISTRY, SUPPLIER, VERSION } from '../../tests/access-fixture.ts';

export const REGISTRIES_FIXTURE = `
  update public.registry_versions set valid_from = '2026-01-01' where id = '${VERSION}';
  insert into public.memberships (supplier_id, registry_version_id, name_as_published,
    source_page) values ('${SUPPLIER}', '${VERSION}', 'ספק בע"מ', 3);
`;

export const UNKNOWN_VERSION = '30000000-0000-0000-0000-0000000000ff';
export { REGISTRY, VERSION };
