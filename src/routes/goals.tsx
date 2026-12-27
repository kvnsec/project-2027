import { createFileRoute } from "@tanstack/react-router";
import { DomainPage } from "@/components/domain/domain-page";

export const Route = createFileRoute("/goals")({
  head: () => ({ meta: [{ title: "Goals · PROJECT 2027" }] }),
  component: () => <DomainPage domain="goals" />,
});
