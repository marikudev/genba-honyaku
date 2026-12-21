import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ProductSwitcher } from "@/components/ProductSwitcher";
import { ja } from "@/lib/i18n/ja";

describe("ProductSwitcher", () => {
  it("the current product's name opens a menu of plain links to all three products", () => {
    render(<ProductSwitcher current="chourei" />);
    const toggle = screen.getByRole("button", { name: ja.appTitle });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    // No umbrella title, no chevron decoration.
    expect(toggle.textContent).toBe(ja.appTitle);

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    // Every entry is a plain link with no current-page mark —
    // the title itself says where the operator is.
    const items = screen.getAllByRole("menuitem");
    expect(items.map((item) => item.getAttribute("href"))).toEqual([
      "/chourei",
      "/kyouiku",
      "/mendan",
    ]);
    for (const item of items) {
      expect(item.tagName).toBe("A");
      expect(item).not.toHaveAttribute("aria-current");
      expect(item.textContent).not.toContain("✓");
    }
  });

  it("the sidebar variant lists products in the 朝礼・教育・面談 order", () => {
    render(<ProductSwitcher current="chourei" variant="sidebar" />);
    const toggle = screen.getByRole("button", { name: ja.appTitle });
    fireEvent.click(toggle);
    const items = screen.getAllByRole("menuitem");
    expect(items.map((item) => item.getAttribute("href"))).toEqual([
      "/chourei",
      "/kyouiku",
      "/mendan",
    ]);
    expect(items.map((item) => item.textContent)).toEqual([
      `${ja.appTitle} Workspace`,
      `${ja.kyouikuName} Workspace`,
      `${ja.mendanName} Workspace`,
    ]);
  });

  it("Escape closes the menu", () => {
    render(<ProductSwitcher current="kyouiku" />);
    const toggle = screen.getByRole("button", { name: ja.kyouikuName });
    fireEvent.click(toggle);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.keyDown(toggle, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
