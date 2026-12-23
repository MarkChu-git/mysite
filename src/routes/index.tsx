import { createFileRoute } from "@tanstack/react-router";

import { Below } from "#/ui/below.tsx";
import { Projects } from "#/ui/projects.tsx";
import { StudentCard } from "#/ui/student-card.tsx";
import { Summary } from "#/ui/summary.tsx";
import { Table } from "#/ui/table.tsx";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
	return (
		<>
			<Summary />
			<Table />
			<Below />
			<Projects />
			<StudentCard />
		</>
	);
}
