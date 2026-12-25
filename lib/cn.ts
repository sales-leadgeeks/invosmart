/** Joins class names, skipping empty values. */
export const cn = (...values: Array<string | false | null | undefined>) => values.filter(Boolean).join(" ");
