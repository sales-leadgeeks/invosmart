import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/server/auth";
import { db } from "@/lib/db";
import ClientsClient from "./ClientsClient";
import { paidRevenueByClient } from "@/lib/invoices/revenue";
import { resolveWorkspaceContext, workspaceScope } from "@/lib/workspaces";

export const metadata = {
  title: "Clients | InvoSmart",
};

export default async function ClientsPage() {
  const session = await getServerSession(authOptions);
  
  if (!session?.user?.id) {
    redirect("/auth/login");
  }

  const workspace = await resolveWorkspaceContext(session.user.id);
  if (!workspace) {
    redirect("/app/workspaces");
  }
  const scope = workspaceScope(workspace);

  const initialClients = await db.client.findMany({
    where: scope,
    take: 10,
    orderBy: { createdAt: 'desc' },
    include: {
      _count: { select: { invoices: true } }
    }
  });

  const revenue = await paidRevenueByClient(db, scope, initialClients.map((client) => client.id));
  const clientsWithRevenue = initialClients.map((client) => ({
    ...client,
    revenue: revenue.get(client.id) ?? [],
    invoiceCount: client._count.invoices,
  }));

  return <ClientsClient initialClients={clientsWithRevenue} />;
}
