import { getServerSession } from "next-auth";
import { notFound, redirect } from "next/navigation";
import { authOptions } from "@/server/auth";
import { db } from "@/lib/db";
import ClientDetailClient from "./ClientDetailClient";
import { sumInvoicesByCurrency } from "@/lib/invoices/revenue";
import { resolveWorkspaceContext, workspaceScope } from "@/lib/workspaces";

export const metadata = {
  title: "Client Detail | InvoSmart",
};

export default async function ClientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  
  if (!session?.user?.id) {
    redirect("/auth/login");
  }

  const workspace = await resolveWorkspaceContext(session.user.id);
  if (!workspace) {
    redirect("/app/workspaces");
  }
  const scope = workspaceScope(workspace);

  const { id } = await params;
  
  const client = await db.client.findUnique({
    where: { id, ...scope },
    include: {
      invoices: {
        where: scope,
        orderBy: { createdAt: 'desc' },
        take: 10
      }
    }
  });

  if (!client) {
    notFound();
  }

  const invoicesOfClient = { clientId: id, ...scope };
  const [totalRevenue, outstanding, invoiceCount] = await Promise.all([
    sumInvoicesByCurrency(db, { ...invoicesOfClient, status: "PAID" }),
    sumInvoicesByCurrency(db, { ...invoicesOfClient, status: { in: ["UNPAID", "OVERDUE", "SENT"] } }),
    db.invoice.count({ where: invoicesOfClient }),
  ]);
  const stats = { totalRevenue, outstanding, invoiceCount };

  return <ClientDetailClient client={client} stats={stats} />;
}
