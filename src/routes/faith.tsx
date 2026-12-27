import { createFileRoute } from "@tanstack/react-router";
import { DomainPage } from "@/components/domain/domain-page";

export const Route = createFileRoute("/faith")({
  head: () => ({ meta: [{ title: "Faith · PROJECT 2027" }] }),
  component: () => <DomainPage domain="faith" />,
});
