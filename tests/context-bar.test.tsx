import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ContextBar, DeleteSessionButton } from "@/components/ContextBar";
import { UsageMeter } from "@/components/UsageMeter";
import { ja } from "@/lib/i18n/ja";

describe("ContextBar (Chourei sidebar contents)", () => {
  it("renders model, inline usage, and both required context fields", () => {
    const onDivisionChange = vi.fn();
    const onTopicChange = vi.fn();
    render(
      <ContextBar
        model=""
        onModelChange={() => undefined}
        division=""
        topic=""
        onDivisionChange={onDivisionChange}
        onTopicChange={onTopicChange}
        usageParts={{
          label: ja.usageTodayLabel,
          amount: "$0.00 / 0.0円",
          green: true,
        }}
      />,
    );

    expect(screen.getByLabelText(ja.llmLabel)).toBeInTheDocument();
    expect(screen.getByText(ja.usageTodayLabel)).toBeInTheDocument();
    expect(screen.getByText("$0.00 / 0.0円")).toBeInTheDocument();

    const division = screen.getByPlaceholderText(ja.divisionPlaceholder);
    const topic = screen.getByPlaceholderText(ja.topicPlaceholder);
    expect(division).toHaveAttribute("aria-required", "true");
    expect(topic).toHaveAttribute("aria-required", "true");
    fireEvent.change(division, { target: { value: "組立課" } });
    fireEvent.change(topic, { target: { value: "不具合" } });
    expect(onDivisionChange).toHaveBeenCalledWith("組立課");
    expect(onTopicChange).toHaveBeenCalledWith("不具合");
  });

  it("hides the usage row when usage is unavailable", () => {
    render(
      <ContextBar
        model=""
        onModelChange={() => undefined}
        division=""
        topic=""
        onDivisionChange={() => undefined}
        onTopicChange={() => undefined}
        usageParts={null}
      />,
    );
    expect(screen.queryByText(ja.usageTodayLabel)).toBeNull();
  });
});

describe("DeleteSessionButton", () => {
  it("opens the shared confirm dialog", async () => {
    const onDeleteSession = vi.fn();
    render(<DeleteSessionButton onDeleteSession={onDeleteSession} />);
    fireEvent.click(
      screen.getByRole("button", { name: ja.deleteSessionButton }),
    );
    expect(onDeleteSession).not.toHaveBeenCalled();
    expect(
      screen.getByText(ja.deleteSessionConfirmMessage),
    ).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: ja.deleteSessionButton,
      }),
    );
    await waitFor(() => {
      expect(onDeleteSession).toHaveBeenCalledTimes(1);
    });
  });

  it("cancel disarms without deleting", () => {
    const onDeleteSession = vi.fn();
    render(<DeleteSessionButton onDeleteSession={onDeleteSession} />);
    fireEvent.click(
      screen.getByRole("button", { name: ja.deleteSessionButton }),
    );
    fireEvent.click(screen.getByRole("button", { name: ja.cancelButton }));
    expect(onDeleteSession).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: ja.deleteSessionButton }),
    ).toBeInTheDocument();
  });
});

describe("UsageMeter variants", () => {
  const parts = { label: ja.usageRemainingLabel, amount: "42/50", green: false };

  it("stacked remains the default shared format", () => {
    const { container } = render(<UsageMeter parts={parts} />);
    expect(container.firstChild).toHaveClass("flex-col");
    expect(screen.getByText("42/50")).toHaveClass("text-ink");
  });

  it("inline puts label and amount on one row without ink", () => {
    const { container } = render(<UsageMeter parts={parts} variant="inline" />);
    expect(container.firstChild).not.toHaveClass("flex-col");
    expect(screen.getByText("42/50")).toHaveClass("text-graphite");
  });
});
