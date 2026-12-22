import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { decode, encode, isDefault } from "#/domain/pipeline.ts";
import { Below } from "#/ui/below.tsx";
import { Hero } from "#/ui/hero.tsx";

export const Route = createFileRoute("/")({
	validateSearch: ({ p }): { readonly p?: string } => {
		const pipeline = decode(p);
		return isDefault(pipeline) ? {} : { p: encode(pipeline) };
	},
	component: Home,
});

/**
 * One element for good, so that a new pipeline does not render these sections again: React would
 * empty those that are still waiting to become interactive.
 */
const BELOW = <Below />;

function Home() {
	const { p } = Route.useSearch();
	const navigate = useNavigate({ from: "/" });
	return (
		<>
			<Hero
				pipeline={decode(p)}
				onChange={(pipeline) => {
					void navigate({
						search: isDefault(pipeline) ? {} : { p: encode(pipeline) },
						resetScroll: false,
					});
				}}
			/>
			{BELOW}
		</>
	);
}
