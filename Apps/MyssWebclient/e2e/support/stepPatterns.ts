import { escapeRegExp } from "../pages/fieldName";

/** A step pattern's group matching one of `names`, for a step parameter. */
export function oneOf(names: readonly string[]): string {
  return `(${names.map(escapeRegExp).join("|")})`;
}
