import { createFileRoute } from "@tanstack/react-router";
import { DomainPage } from "@/components/domain/domain-page";

export const Route = createFileRoute("/fitness")({
  head: () => ({ meta: [{ title: "Fitness · PROJECT 2027" }] }),
  component: () => <DomainPage domain="fitness" />,
});
