import { createFileRoute } from "@tanstack/react-router";

import { loadHistory } from "#/client/history.ts";
import { Below } from "#/ui/below.tsx";
import { Projects } from "#/ui/projects.tsx";
import { StudentCard } from "#/ui/student-card.tsx";
import { Summary } from "#/ui/summary.tsx";
import { Table } from "#/ui/table.tsx";

export const Route = createFileRoute("/")({ loader: () => loadHistory(), component: Home });

function Home() {
	const history = Route.useLoaderData();
	return (
		<>
			<Summary history={history} />
			<Table />
			<Below history={history} />
			<Projects />
			<StudentCard />
		</>
	);
}
