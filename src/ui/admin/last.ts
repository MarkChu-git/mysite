import { useState } from "react";

/** What was chosen last, which a drawer still shows while it slides away. */
export const useLast = <T>(value: T | undefined): T | undefined => {
	const [last, setLast] = useState(value);
	if (value !== undefined && value !== last) {
		setLast(value);
	}
	return value ?? last;
};
