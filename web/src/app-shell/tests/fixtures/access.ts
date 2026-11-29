import type { Access, Role } from '../../../data/access.ts';

export function accessWith(roles: Role[], admin = false): Access {
  return {
    state: 'active',
    member: true,
    admin,
    editor: false,
    manager: false,
    grants: roles.map((role) => ({ role, unitId: null })),
  };
}
