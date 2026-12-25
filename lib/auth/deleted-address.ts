const SUFFIX = "@deleted.invalid";

/** What a deleted account keeps instead of its address: unique, and nothing can be delivered to it. */
export const deletedAddress = (userId: string): string => `${userId}${SUFFIX}`;

export const isDeletedAddress = (email: string): boolean => email.endsWith(SUFFIX);
