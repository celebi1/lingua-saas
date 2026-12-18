/** Extracts digits only from input and formats as Turkish mobile: 0 (5XX) XXX XX XX */
export function formatTrPhone(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('90') && digits.length >= 12) digits = '0' + digits.slice(2);
  else if (digits.length === 10 && digits.startsWith('5')) digits = '0' + digits;
  if (digits.length > 11) digits = digits.slice(0, 11);
  if (!digits) return '';
  const a = digits.slice(0, 1);
  const b = digits.slice(1, 4);
  const c = digits.slice(4, 7);
  const d = digits.slice(7, 9);
  const e = digits.slice(9, 11);
  let out = a;
  if (b) out += ` (${b}${b.length === 3 ? ')' : ''}`;
  if (c) out += ` ${c}`;
  if (d) out += ` ${d}`;
  if (e) out += ` ${e}`;
  return out;
}

/** Strips non-digits; returns normalized 905XXXXXXXXX if valid, else raw digits (server validates too). */
export function normalizeTrPhoneOrEmpty(masked: string): string | null {
  const digits = masked.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 10 && digits.startsWith('5')) return '90' + digits;
  if (digits.length === 11 && digits.startsWith('05')) return '90' + digits.slice(1);
  if (digits.length === 12 && digits.startsWith('905')) return digits;
  return digits;
}
