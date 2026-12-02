export const publicationPriceMax = 10_000_000;
export const publicationCapacityMax = 10;
export type PublicationKind = "Arrendador" | "Compartida";

export function boundedNumber(value: string | number, min: number, max: number): string {
  if (String(value).trim() === "") return "";
  const number = Number(value);
  return Number.isNaN(number) ? "" : String(Math.min(max, Math.max(min, Math.trunc(number))));
}

export function clampNumericInput(input: HTMLInputElement, min: number, max: number) {
  input.value = boundedNumber(input.value, min, max);
}
