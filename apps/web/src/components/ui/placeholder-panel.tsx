import type { ReactNode } from "react";

export function PlaceholderPanel({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="placeholder-panel">
      <h2>{title}</h2>
      <div className="placeholder-panel-body">{children}</div>
    </section>
  );
}
