// The first name the advisor may call the user by. Registration falls back to a username or the
// email prefix as the display name, so anything that does not look like a name gives ''.
// Keep the rule in sync with userNameOf() in functions/advisorPrompt.js.
export function firstNameForAdvisor(displayName?: string | null): string {
  const first = (displayName || '').trim().split(/\s+/)[0];
  if (!/^[\p{L}'׳-]{2,20}$/u.test(first)) return '';
  return ['משתמש', 'user', 'guest', 'אורח'].includes(first.toLowerCase()) ? '' : first;
}
