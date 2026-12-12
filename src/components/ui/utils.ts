/** Gabungkan kelas Tailwind secara sederhana (tanpa dependency tambahan). */
export function cn(
  ...classes: (string | false | null | undefined)[]
): string {
  return classes.filter(Boolean).join(" ");
}
