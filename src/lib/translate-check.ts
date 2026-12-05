// English words of a short selection (up to 3 words) that come back unchanged in its "translation".
export function untranslated(selection: string, answer: string): string[] {
  const words = selection.toLowerCase().match(/[a-z][a-z'’-]*/g) ?? [];
  if (words.length === 0 || words.length > 3) return [];
  const said = new Set(answer.toLowerCase().match(/[a-z][a-z'’-]*/g) ?? []);
  // Short words ("a", "of", "to") also spell Urdu words, so only check real words.
  return words.filter((w) => w.length >= 4 && said.has(w));
}
