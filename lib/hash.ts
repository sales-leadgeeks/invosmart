import bcrypt from "bcrypt";

/** Hash of a random value that nobody knows, with the same cost as the real ones. */
const NO_PASSWORD_HASH = "$2b$10$lLLG0g8V41N5hPeqVNID0ON7vkYiW.Ixug2GAh9SakuqGMxZgk3X2";

export const hash = (value: string) => bcrypt.hash(value, 10);

/**
 * Compares a password with the stored hash. Without a hash (no such account, or
 * one that signs in with Google) it takes just as long and answers false.
 */
export const verify = async (value: string, hashed: string | null | undefined): Promise<boolean> =>
  (await bcrypt.compare(value, hashed || NO_PASSWORD_HASH)) && Boolean(hashed);
