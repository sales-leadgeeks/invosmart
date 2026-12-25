import { getPageSession } from "@/lib/page-session";

/** For public pages that only change their links for a signed-in reader; never for access checks. */
export const isSignedIn = async (): Promise<boolean> => Boolean((await getPageSession())?.user);
