import * as stylex from "@stylexjs/stylex";
import { MotionConfig, Reorder } from "motion/react";
import { useRef, useState, type KeyboardEvent } from "react";

import { GLASSES, move, nudge, type Glass, type Order } from "#/domain/glass.ts";
import { m } from "#/paraglide/messages.js";

import { playGlass } from "./player.ts";
import { Stage } from "./stage.tsx";

const NAMES: Readonly<Record<Glass, () => string>> = {
	prism: m.glass_prism,
	reeds: m.glass_reeds,
	lens: m.glass_lens,
};

/** The name behind three pieces of glass, which can be moved by dragging, touching or arrow keys. */
export const Table = () => {
	const [order, setOrder] = useState<Order>(GLASSES);
	const wasDragged = useRef(false);

	const put = (next: Order) => {
		if (next !== order) {
			setOrder(next);
			playGlass();
		}
	};
	const onKeyDown = (glass: Glass) => (event: KeyboardEvent) => {
		const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
		if (by !== undefined) {
			event.preventDefault();
			put(move(order, glass, by));
		}
	};

	return (
		<MotionConfig reducedMotion="user">
			<section {...stylex.props(styles.table)}>
				<Stage order={order} />
				<Reorder.Group
					as="ol"
					axis="x"
					values={[...order]}
					onReorder={setOrder}
					aria-label={m.glass_label()}
					{...stylex.props(styles.group)}
				>
					{order.map((glass, index) => (
						<Reorder.Item
							key={glass}
							value={glass}
							data-stage={glass}
							// The button inside takes the keyboard.
							tabIndex={-1}
							onPointerDown={() => {
								wasDragged.current = false;
							}}
							onDragStart={() => {
								wasDragged.current = true;
							}}
							onDragEnd={playGlass}
							transition={{ type: "spring", stiffness: 320, damping: 34 }}
							{...stylex.props(styles.item)}
						>
							<button
								type="button"
								aria-label={m.glass_place({ name: NAMES[glass](), place: index + 1 })}
								onKeyDown={onKeyDown(glass)}
								onClick={() => {
									if (!wasDragged.current) {
										put(nudge(order, glass));
									}
									wasDragged.current = false;
								}}
								{...stylex.props(styles.touch)}
							/>
						</Reorder.Item>
					))}
				</Reorder.Group>
			</section>
		</MotionConfig>
	);
};

const styles = stylex.create({
	// The picture is wider than the page, so that its light does not end at an edge.
	table: {
		position: "relative",
		isolation: "isolate",
		overflowX: "clip",
		marginBlock: "clamp(1rem, 6svh, 4rem) clamp(3rem, 10svh, 7rem)",
	},
	group: {
		position: "relative",
		display: "flex",
		justifyContent: "center",
		marginInline: "var(--aside) calc(-1 * var(--aside))",
		height: "var(--table)",
	},
	item: {
		display: "flex",
		alignItems: "flex-end",
		justifyContent: "center",
		flexShrink: 0,
		width: "var(--slot)",
		// Up and down still scrolls the page.
		touchAction: "pan-y",
		userSelect: "none",
		WebkitUserSelect: "none",
	},
	// Lies over the glass that is drawn behind it.
	touch: {
		width: "calc(var(--unit) * 1.2)",
		height: "calc(var(--unit) * 1.24)",
		cursor: { default: "grab", ":active": "grabbing" },
		borderRadius: 24,
	},
});
