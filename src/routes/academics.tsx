import { createFileRoute } from "@tanstack/react-router";
import { DomainPage } from "@/components/domain/domain-page";

export const Route = createFileRoute("/academics")({
  head: () => ({ meta: [{ title: "Academics · PROJECT 2027" }] }),
  component: () => <DomainPage domain="academics" />,
});
