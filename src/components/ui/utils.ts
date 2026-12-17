import { twMerge } from "tailwind-merge";

/**
 * Gabungkan kelas Tailwind dengan resolusi konflik (padanan cn shadcn/ui).
 * Contoh: cn("p-6 pt-3", "p-0") => "p-0" sehingga override padding dari
 * pemanggil Card/CardHeader/CardContent benar-benar menang.
 */
export function cn(
  ...classes: (string | false | null | undefined)[]
): string {
  return twMerge(classes.filter(Boolean).join(" "));
}
