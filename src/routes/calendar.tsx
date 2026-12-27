import { createFileRoute } from "@tanstack/react-router";
import { CalendarPage } from "@/components/calendar/calendar-page";

export const Route = createFileRoute("/calendar")({
  head: () => ({ meta: [{ title: "Calendar · PROJECT 2027" }] }),
  component: CalendarPage,
});
