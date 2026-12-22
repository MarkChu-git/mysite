import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import "../styles/global.css";
export const Route = createRootRoute({ head: () => ({ meta: [{ charSet: "utf-8" }, { name: "viewport", content: "width=device-width, initial-scale=1" }, { title: "Mark Chu" }] }), component: Root });
function Root() { return <html lang="en"><head><HeadContent /></head><body><Outlet /><Scripts /></body></html>; }
