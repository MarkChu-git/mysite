import * as stylex from "@stylexjs/stylex";
import { lazy, Suspense, useEffect, useRef, useState } from "react";

import { m } from "#/paraglide/messages.js";

import { Close } from "./close.tsx";
import { color, ease } from "./tokens.stylex.ts";

/** It brings Three.js along, so it only loads for those who ask for the card. */
const Lanyard = lazy(() => import("#/bits/Lanyard.tsx"));

const FRONT = "/card/front.webp";
const BACK = "/card/back.webp";

/**
 * A student card on a lanyard, which drops from above. Without WebGL, or a graphics card to run it,
 * it is a picture of the card.
 */
export const StudentCard = () => {
	const [isOpen, setIsOpen] = useState(false);
	const card = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		const { current } = card;
		if (current === null) {
			return;
		}
		const listening = new AbortController();
		const { signal } = listening;
		// React does not pass this event on from a dialog that came with the page.
		current.addEventListener(
			"toggle",
			() => {
				setIsOpen(current.open);
			},
			{ signal },
		);
		// The lanyard keeps what lands on the card. All else is next to it, and puts the card away.
		let isBeside = false;
		current.addEventListener(
			"pointerdown",
			(event) => {
				const target = event.target as HTMLElement;
				// It may have swung away since the pointer last moved, which still says it is there.
				const isOnCard = event.defaultPrevented || target.style.cursor === "grab";
				isBeside = !isOnCard && target.closest("button") === null;
			},
			{ signal },
		);
		// Not before the press is over: it would take the focus from where the card was opened.
		current.addEventListener(
			"click",
			() => {
				if (isBeside) {
					current.close();
				}
			},
			{ signal },
		);
		return () => {
			listening.abort();
		};
	}, []);
	const [canDraw, setCanDraw] = useState(false);
	useEffect(() => {
		if (isOpen) {
			// Without a graphics card it would fall in slow motion, and a picture is better than that.
			const context = document
				.createElement("canvas")
				.getContext("webgl2", { failIfMajorPerformanceCaveat: true });
			setCanDraw(context !== null);
		}
	}, [isOpen]);
	return (
		<dialog
			ref={card}
			id="student"
			closedby="any"
			aria-label={m.student_card()}
			{...stylex.props(styles.dialog)}
		>
			{isOpen && canDraw ? (
				<Suspense>
					<Lanyard
						frontImage={FRONT}
						backImage={BACK}
						cardColor="#f4f4f3"
						orientation="landscape"
						finish="glossy"
						metal="graphite"
						strapColor="#12387a"
						size={0.56}
						strapLength={0.42}
						breeze={0.2}
					/>
				</Suspense>
			) : (
				<img
					src={FRONT}
					alt=""
					width={1080}
					height={768}
					loading="lazy"
					{...stylex.props(styles.still)}
				/>
			)}
			<div {...stylex.props(styles.close)}>
				<Close card="student" />
			</div>
		</dialog>
	);
};

const styles = stylex.create({
	dialog: {
		width: "100vw",
		height: "100dvh",
		maxWidth: "none",
		maxHeight: "none",
		marginBlock: 0,
		marginInline: "auto",
		padding: 0,
		borderWidth: 0,
		color: color.text,
		backgroundColor: "transparent",
		overflow: "clip",
		opacity: { default: 0, ":open": { default: 1, "@starting-style": 0 } },
		transitionProperty: "opacity, display, overlay",
		transitionBehavior: "allow-discrete",
		transitionDuration: "240ms",
		transitionTimingFunction: ease.out,
		"::backdrop": {
			backgroundColor: "rgb(8 8 8 / 0.62)",
			backdropFilter: "blur(18px)",
		},
	},
	still: {
		position: "absolute",
		inset: 0,
		margin: "auto",
		width: "min(44rem, 92vw)",
		height: "auto",
		borderRadius: 22,
	},
	close: {
		position: "absolute",
		insetInline: 0,
		bottom: "max(1.25rem, env(safe-area-inset-bottom))",
		display: "grid",
		justifyItems: "center",
	},
});
