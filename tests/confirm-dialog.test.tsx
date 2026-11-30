import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import { useConfirmDialog } from "@/components/ConfirmDialog";
import { ja } from "@/lib/i18n/ja";

// The shared modal that replaced the browser's confirm and
// alert: it names the action, starts focus on the safe
// choice, and resolves false on Cancel, Escape, or a
// backdrop click — true only on the confirm button. A
// notice has a single OK button.
function Harness() {
  const { askConfirm, askNotify, confirmDialog } = useConfirmDialog();
  const [result, setResult] = useState<string>("none");
  return (
    <div>
      <button
        type="button"
        onClick={() => {
          void (async () => {
            const ok = await askConfirm({
              message: "削除しますか？",
              confirmLabel: "削除する",
              danger: true,
            });
            setResult(ok ? "confirmed" : "cancelled");
          })();
        }}
      >
        open-confirm
      </button>
      <button
        type="button"
        onClick={() => {
          void (async () => {
            await askNotify("読み込めませんでした。");
            setResult("notified");
          })();
        }}
      >
        open-notify
      </button>
      <p>{result}</p>
      {confirmDialog}
    </div>
  );
}

describe("ConfirmDialog", () => {
  it("confirms only from the confirm button", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "open-confirm" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("削除しますか？");
    // Focus starts on the safe choice.
    expect(screen.getByRole("button", { name: ja.cancelButton })).toBe(
      document.activeElement,
    );
    fireEvent.click(screen.getByRole("button", { name: "削除する" }));
    expect(await screen.findByText("confirmed")).toBeInTheDocument();
  });

  it("cancels from Cancel and from Escape", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "open-confirm" }));
    await screen.findByRole("alertdialog");
    fireEvent.click(screen.getByRole("button", { name: ja.cancelButton }));
    expect(await screen.findByText("cancelled")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "open-confirm" }));
    await screen.findByRole("alertdialog");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(await screen.findByText("cancelled")).toBeInTheDocument();
  });

  it("shows a notice with a single OK button", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "open-notify" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("読み込めませんでした。");
    expect(
      screen.queryByRole("button", { name: ja.cancelButton }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: ja.confirmOkButton }),
    );
    expect(await screen.findByText("notified")).toBeInTheDocument();
  });
});
