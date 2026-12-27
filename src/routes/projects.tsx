import { createFileRoute } from "@tanstack/react-router";
import { DomainPage } from "@/components/domain/domain-page";

export const Route = createFileRoute("/projects")({
  head: () => ({ meta: [{ title: "Projects · PROJECT 2027" }] }),
  component: () => <DomainPage domain="projects" />,
});
