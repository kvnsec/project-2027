import { createFileRoute } from "@tanstack/react-router";
import { DomainPage } from "@/components/domain/domain-page";

export const Route = createFileRoute("/career")({
  head: () => ({ meta: [{ title: "Career · PROJECT 2027" }] }),
  component: () => <DomainPage domain="career" />,
});
