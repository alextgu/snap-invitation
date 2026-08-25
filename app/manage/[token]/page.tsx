import { env } from "cloudflare:workers";
import { notFound } from "next/navigation";
import { createApiRuntime, type ApiEnvironment } from "../../api/runtime";
import { EventGoLogo } from "../../components/eventgo-logo";
import { ManageDashboard } from "./manage-dashboard";
import { loadManagedDashboardPage } from "./page-data";

type ManagePageProps = { params: Promise<{ token: string }> };

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function readManagedEvent(managementToken: string): Promise<unknown | null> {
  const { service } = await createApiRuntime(env as unknown as ApiEnvironment);
  return service.getManagedEvent(managementToken);
}

export default async function ManagePage({ params }: ManagePageProps) {
  const { token } = await params;
  const model = await loadManagedDashboardPage(readManagedEvent, token);

  if (model.kind === "not-found") notFound();

  return (
    <main className="manage-shell">
      <header className="site-header private-header">
        <EventGoLogo />
        <p>Private host controls</p>
      </header>
      {model.kind === "ready" ? (
        <ManageDashboard
          initialPayload={model.initialPayload}
          slots={model.slots}
          lockWindows={model.lockWindows}
        />
      ) : (
        <ManageDashboard initialPayload={null} slots={[]} lockWindows={[]} />
      )}
    </main>
  );
}
