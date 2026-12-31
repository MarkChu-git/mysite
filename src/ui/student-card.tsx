import * as stylex from "@stylexjs/stylex";
import { lazy, Suspense, useEffect, useRef, useState } from "react";

import { m } from "#/paraglide/messages.js";

import { Close } from "./close.tsx";
import { closesBeside } from "./controls.ts";
import { color, ease } from "./tokens.stylex.ts";

/** It brings Three.js along, so it only loads for those who ask for the card. */
const Lanyard = lazy(() => import("#/bits/Lanyard.tsx"));

const FRONT = "/card/front.webp";
const BACK = "/card/back.webp";
const FADE_MS = 240;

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
		let timer: ReturnType<typeof setTimeout> | undefined;
		// React does not pass this event on from a dialog that came with the page.
		current.addEventListener(
			"toggle",
			() => {
				clearTimeout(timer);
				if (current.open) {
					setIsOpen(true);
				} else {
					// The lanyard hangs there until nobody can see it any more.
					timer = setTimeout(setIsOpen, FADE_MS, false);
				}
			},
			{ signal },
		);
		// The lanyard keeps what lands on the card. All else is next to it, and puts the card away.
		const end = closesBeside(current, (event) => {
			const target = event.target as HTMLElement;
			// It may have swung away since the pointer last moved, which still says it is there.
			const isOnCard = event.defaultPrevented || target.style.cursor === "grab";
			return !isOnCard && target.closest("button") === null;
		});
		return () => {
			clearTimeout(timer);
			end();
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

/** Safari only knows `:open` since 26.5, and without it the card would be there but not be seen. */
const OPEN = ":is([open])";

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
		opacity: { default: 0, [OPEN]: { default: 1, "@starting-style": 0 } },
		transitionProperty: "opacity, display, overlay",
		transitionBehavior: "allow-discrete",
		transitionDuration: `${FADE_MS}ms`,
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
