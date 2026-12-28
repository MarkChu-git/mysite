import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";

import DitherVeil from "#/bits/DitherVeil.tsx";

const PICTURE = "/portrait.webp";

/** A picture made of dots, which a pointer burns through. Without WebGL it is just the picture. */
export const Portrait = () => {
	const [canDraw, setCanDraw] = useState(false);
	useEffect(() => {
		setCanDraw(document.createElement("canvas").getContext("webgl2") !== null);
	}, []);
	return (
		<div {...stylex.props(styles.frame)}>
			<img src={PICTURE} alt="" loading="lazy" {...stylex.props(styles.picture)} />
			{canDraw && (
				<div {...stylex.props(styles.veil)}>
					<DitherVeil src={PICTURE} inkColor="#080808" paperColor="#f4f4f2" />
				</div>
			)}
		</div>
	);
};

const styles = stylex.create({
	frame: {
		position: "relative",
		width: "min(17rem, 52vw)",
		aspectRatio: "700 / 970",
		borderRadius: 20,
		overflow: "clip",
		cursor: "crosshair",
		// A finger on it brings out the colours, and does not take the page along.
		touchAction: "none",
		userSelect: "none",
		WebkitUserSelect: "none",
	},
	picture: { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" },
	veil: { position: "absolute", inset: 0 },
});
