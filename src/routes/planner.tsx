import { createFileRoute } from "@tanstack/react-router";
import { PlannerPage } from "@/components/planner/planner-page";

export const Route = createFileRoute("/planner")({
  head: () => ({ meta: [{ title: "Planner · PROJECT 2027" }] }),
  component: PlannerPage,
});
