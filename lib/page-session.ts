import { getServerSession } from "next-auth";
import { cache } from "react";

import { resolveWorkspaceContext } from "@/lib/workspaces";
import { authOptions } from "@/server/auth";

// A layout and its page both need these. Within one request the second one gets
// the answer of the first instead of asking the database again.

export const getPageSession = cache(() => getServerSession(authOptions));

export const getPageWorkspace = cache((userId: string) => resolveWorkspaceContext(userId));
