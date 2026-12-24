import { getServerSession } from "next-auth";
import { cache } from "react";

import { authOptions } from "@/server/auth";

/** For public pages that only change their links for a signed-in reader; never for access checks. */
export const isSignedIn = cache(async (): Promise<boolean> => Boolean((await getServerSession(authOptions))?.user));
