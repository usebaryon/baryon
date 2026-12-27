import { ViewTransition, type ReactNode } from "react";

/**
 * Moving between pages: the page you leave lifts away, the next one rises in.
 * Only page changes animate; updates inside a page do not.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter="page-in" exit="page-out" default="none">
      {children}
    </ViewTransition>
  );
}
