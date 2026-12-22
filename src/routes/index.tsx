import * as stylex from "@stylexjs/stylex";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
const s = stylex.create({ h: { fontSize: 80, color: { default: "tomato", ":hover": "teal" } } });
export const Route = createFileRoute("/")({ component: () => { const [n, set] = useState("ssr"); useEffect(() => set("hydrated"), []); return <h1 {...stylex.props(s.h)}>Spike {n}</h1>; } });
