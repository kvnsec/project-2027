import { createFileRoute } from "@tanstack/react-router";
import { DomainPage } from "@/components/domain/domain-page";

export const Route = createFileRoute("/swimming")({
  head: () => ({ meta: [{ title: "Swimming · PROJECT 2027" }] }),
  component: () => <DomainPage domain="swimming" />,
});
