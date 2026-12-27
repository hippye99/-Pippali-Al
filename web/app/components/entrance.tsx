import type { ReactNode } from "react";
import { StudioLogo } from "./studio-context";

export function Entrance({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return <div className="studio-shell entrance"><main className="entrance-card"><StudioLogo className="entrance-logo" /><h1>{title}</h1>{hint && <p>{hint}</p>}{children}</main></div>;
}
