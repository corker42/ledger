/** Match decimal places, not character indices. Grouping and currency never roll. */
export function changedPlaces(previous: string, next: string): boolean[] {
  const numeric = /^[¥￥$€£+\-\s]*[\d,]+(?:\.\d*)?$/;
  if (!numeric.test(previous) || !numeric.test(next)) return [];
  const clean = (v: string) => v.replace(/[^\d.]/g, '').split('.');
  const [oldUnits, oldFraction = ''] = clean(previous);
  const [units] = clean(next);
  let place = oldUnits.length - units.length;
  let decimal = false;
  return Array.from(next, character => {
    if (character === '.') { decimal = true; place = 0; }
    if (!/\d/.test(character)) return false;
    return character !== (decimal ? oldFraction : oldUnits)[place++];
  });
}
