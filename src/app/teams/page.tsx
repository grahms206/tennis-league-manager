import { redirect } from "next/navigation";

/** The teams list was retired: Standings lists every team, each linking to its roster and schedule. */
export default function TeamsPage() {
  redirect("/standings");
}
