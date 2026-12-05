// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { compileForm } from "../core/index.js";
import { Formality } from "../react";
import { FormLayout, Markdown, createMuiFields } from ".";

const html = (ui) => render(ui).container.innerHTML;

describe("Markdown", () => {
  it("renders block markdown: paragraphs, emphasis, lists; a list of strings is a list of paragraphs", () => {
    render(<Markdown>{["**Bold** and _italic_.", "- one\n- two"]}</Markdown>);
    expect(screen.getByText("Bold").tagName).toBe("STRONG");
    expect(screen.getByText("italic").tagName).toBe("EM");
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["one", "two"]);
    expect(document.querySelectorAll("p")).toHaveLength(1);
  });

  it("opens links in a new tab, so following one doesn't lose the form", () => {
    render(<Markdown>{"See [our policy](https://example.org/privacy)."}</Markdown>);
    const link = screen.getByRole("link", { name: "our policy" });
    expect(link).toHaveAttribute("href", "https://example.org/privacy");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("doesn't parse raw HTML or keep script URLs", () => {
    const out = html(<Markdown>{'<img src=x onerror="alert(1)"> [click](javascript:alert(1))'}</Markdown>);
    expect(document.querySelector("img")).toBeNull();
    expect(out).not.toContain("javascript:");
    expect(screen.getByText(/onerror/)).toBeInTheDocument(); // shown as text
  });

  it("renders inline markdown without paragraphs, for helper text and labels", () => {
    render(
      <p data-testid="host">
        <Markdown inline>{"**a** b"}</Markdown>
      </p>,
    );
    expect(screen.getByTestId("host").querySelector("p")).toBeNull();
    expect(screen.getByText("a").tagName).toBe("STRONG");
  });

  it("renders nothing for empty text", () => {
    expect(html(<Markdown>{[]}</Markdown>)).toBe("");
    expect(html(<Markdown>{undefined}</Markdown>)).toBe("");
  });
});

describe("markdown in forms", () => {
  afterEach(() => vi.restoreAllMocks());

  it("renders descriptions, checkbox labels, section descriptions and element text without React warnings", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const form = compileForm({
      pages: [
        {
          sections: [
            {
              description: "Section with **bold**.",
              fields: {
                note: { display: "alert", title: "**Heads** up", text: ["First [link](https://a.example).", "- item"] },
                name: { description: "Your _legal_ name" },
                agree: { type: "boolean", label: "I agree to the [privacy policy](https://b.example)" },
                tip: { display: "paragraph", text: "Some `code`" },
              },
            },
          ],
        },
      ],
    });
    render(
      <Formality form={form} components={createMuiFields()} onSubmit={vi.fn()}>
        <FormLayout />
      </Formality>,
    );
    expect(screen.getByText("bold").tagName).toBe("STRONG");
    expect(screen.getByText("Heads").tagName).toBe("STRONG");
    expect(screen.getByRole("link", { name: "link" })).toHaveAttribute("target", "_blank");
    expect(screen.getByText("legal").tagName).toBe("EM");
    expect(screen.getByRole("link", { name: "privacy policy" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "I agree to the privacy policy" })).toBeInTheDocument();
    expect(screen.getByText("code").tagName).toBe("CODE");
    expect(consoleError).not.toHaveBeenCalled(); // e.g. no <p> inside <p>
  });
});
