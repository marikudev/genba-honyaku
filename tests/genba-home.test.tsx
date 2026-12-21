vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import GenbaHomePage from "@/app/page";
import { storeAck } from "@/lib/cards";
import { ja } from "@/lib/i18n/ja";

// The Genba Honyaku home: one shared gate for both products.
// With a consent record in this tab the gate is already passed
// and the home offers the product choice; without one, the gate
// (with its landing) is what renders.
describe("GenbaHomePage — product choice after the shared gate", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  it("offers the three products once the gate is passed", async () => {
    storeAck(window.sessionStorage, {
      acknowledgedAt: "2025-06-01T00:00:00.000Z",
    });
    render(<GenbaHomePage />);

    expect(
      await screen.findByRole("heading", { name: ja.genbaTitle }),
    ).toBeInTheDocument();
    // No hub: the landing entries are the chooser.
    expect(screen.getByText(ja.genbaLead)).toBeInTheDocument();
    expect(screen.getByText(ja.choureiTagline)).toBeInTheDocument();

    expect(screen.getByText(ja.mendanName)).toBeInTheDocument();
    expect(screen.getByText(ja.mendanTagline)).toBeInTheDocument();

    // All three products are active with their own workspaces;
    // no coming label remains anywhere on the home.
    expect(screen.getByText(ja.kyouikuName)).toBeInTheDocument();
    expect(screen.getByText(ja.kyouikuTagline)).toBeInTheDocument();
    expect(screen.queryByText(ja.mendanComingLabel)).toBeNull();

    expect(
      screen.getByRole("button", { name: ja.deleteSessionButton }),
    ).toBeInTheDocument();
  });

  it("shows the gate (not the product choice) without a consent record", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 401 })),
    );
    render(<GenbaHomePage />);
    // The landing's start button is the gate flow's first step.
    expect(
      await screen.findByRole("button", { name: ja.homeStartButton }),
    ).toBeInTheDocument();
    
  });
});
