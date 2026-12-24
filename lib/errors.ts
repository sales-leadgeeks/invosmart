/**
 * An expected failure of a business rule. Routes turn it into a JSON response
 * with `status`; `code` is stable, so clients can translate it. Anything else
 * that is thrown is a bug and becomes a 500.
 */
export class DomainError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number = 400,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export const notFoundError = (entity: string) =>
  new DomainError(`${entity.toUpperCase().replace(/\s+/g, "_")}_NOT_FOUND`, `${entity} not found`, 404);
