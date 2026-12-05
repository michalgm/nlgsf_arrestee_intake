// Shared vitest setup. Only touches the DOM when a test runs under jsdom.
import { afterEach, vi } from "vitest";

if (typeof window !== "undefined") {
  await import("@testing-library/jest-dom/vitest");
  const { cleanup } = await import("@testing-library/react");
  afterEach(() => cleanup());

  // jsdom doesn't implement scrolling.
  window.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
}
