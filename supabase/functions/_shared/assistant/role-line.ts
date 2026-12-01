// The role line sent to the model, shared by the assistant function and the eval script.

export const ROLE_NAMES: Readonly<Record<string, string>> = {
  viewer: 'צופה',
  editor: 'עורך',
  unit_manager: 'מנהל יחידה',
  admin: 'מנהל מערכת',
  auditor: 'מבקר',
};

/** `תפקיד המשתמש: <Hebrew name> (<role>), ...`; each role once, ordered by slug. */
export function roleLine(roles: readonly string[]): string {
  const slugs = [...new Set(roles)].sort();
  const parts = slugs.map((slug) => {
    const name = ROLE_NAMES[slug];
    return name === undefined ? slug : `${name} (${slug})`;
  });
  return `תפקיד המשתמש: ${parts.join(', ')}`;
}
