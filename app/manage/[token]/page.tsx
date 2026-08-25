import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { EventGoLogo } from "../../components/eventgo-logo";
import { ManageDashboard } from "./manage-dashboard";
import { loadManagedDashboardPage } from "./page-data";

type ManagePageProps = { params: Promise<{ token: string }> };

export default async function ManagePage({ params }: ManagePageProps) {
  const [{ token }, requestHeaders] = await Promise.all([params, headers()]);
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const protocol = requestHeaders.get("x-forwarded-proto") ?? "https";
  const model = host
    ? await loadManagedDashboardPage(fetch, `${protocol}://${host}`, token)
    : { kind: "error" as const };

  if (model.kind === "not-found") notFound();

  return (
    <main className="manage-shell">
      <header className="site-header private-header">
        <EventGoLogo />
        <p>Private host controls</p>
      </header>
      {model.kind === "ready" ? (
        <ManageDashboard
          managementToken={token}
          initialPayload={model.initialPayload}
          slots={model.slots}
          lockWindows={model.lockWindows}
          publicUrl={model.publicUrl}
        />
      ) : (
        <ManageDashboard managementToken={token} initialPayload={null} slots={[]} lockWindows={[]} />
      )}
    </main>
  );
}
