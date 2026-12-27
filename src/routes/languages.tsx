import { createFileRoute } from "@tanstack/react-router";
import { DomainPage } from "@/components/domain/domain-page";

export const Route = createFileRoute("/languages")({
  head: () => ({ meta: [{ title: "Languages · PROJECT 2027" }] }),
  component: () => <DomainPage domain="languages" />,
});
