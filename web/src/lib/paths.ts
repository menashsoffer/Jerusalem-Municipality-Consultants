import { generatePath } from 'react-router';

// generatePath encodes parameter values itself, so the id is passed through as is.
/** The staff detail page of one supplier, e.g. "/supplier/42". */
export function supplierPath(id: string | number): string {
  return generatePath('/supplier/:id', { id: String(id) });
}

/** The registries page, optionally on one version: "/registries" or "/registries/v7". */
export function registryPath(version: string | undefined): string {
  return generatePath('/registries/:version?', { version });
}
