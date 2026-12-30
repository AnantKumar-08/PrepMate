import PageHeader from "@/components/layout/page-header";
import EmptyState from "@/components/ui/empty-state";

/**
 * Temporary route shell for modules that arrive in later phases.
 * Shows no fake data and no non-working controls.
 */
export default function ModuleShell({ title, description, icon, note }) {
  return (
    <div>
      <PageHeader title={title} description={description} />
      <EmptyState
        icon={icon}
        title="This module is not built yet"
        description={note || "It arrives in a later phase of the build."}
      />
    </div>
  );
}
