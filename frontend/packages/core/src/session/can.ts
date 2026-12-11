const RESERVED = new Set(['finance', 'team', 'audit', 'settings']);

/**
 * Mirrors the server rule so the UI only offers what will be allowed.
 * The API checks every request regardless.
 */
export function can(permissions: string[], permission: string): boolean {
  const [module, action] = permission.split(':');
  return permissions.some((p) => {
    if (p === '*:*') return true;
    const [m, a] = p.split(':');
    const moduleMatches = m === module || (m === '*' && !RESERVED.has(module));
    return moduleMatches && (a === '*' || a === action);
  });
}
