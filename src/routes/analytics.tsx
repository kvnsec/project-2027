import { createFileRoute } from "@tanstack/react-router";
import { AnalyticsPage } from "@/components/analytics/analytics-page";

export const Route = createFileRoute("/analytics")({
  head: () => ({ meta: [{ title: "Analytics · PROJECT 2027" }] }),
  component: AnalyticsPage,
});
