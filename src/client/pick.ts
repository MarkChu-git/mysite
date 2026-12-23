import { createAtom } from "@tanstack/react-store";

export const FIRST_PICK = 586;

/**
 * The wavelength that the visitor has chosen. The summary and the spectrum show the same one. The
 * router brings this store with it, while Effect's would add 50 KB to the first load.
 */
export const pickAtom = createAtom(FIRST_PICK);
