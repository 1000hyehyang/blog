import { fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { FocusModality } from "./focus-modality";

afterEach(() => {
  document.documentElement.removeAttribute("data-input-modality");
});

describe("FocusModality", () => {
  it("activates keyboard modality on Tab and clears it on pointerdown", () => {
    render(<FocusModality />);
    expect(document.documentElement).not.toHaveAttribute("data-input-modality");

    fireEvent.keyDown(window, { key: "Tab" });
    expect(document.documentElement).toHaveAttribute(
      "data-input-modality",
      "keyboard",
    );

    fireEvent.pointerDown(window);
    expect(document.documentElement).not.toHaveAttribute("data-input-modality");
  });

  it("ignores Escape, shortcuts, and arrow keys inside editable controls", () => {
    const { container } = render(
      <>
        <FocusModality />
        <input type="text" aria-label="입력" />
      </>,
    );
    const input = container.querySelector("input")!;

    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyDown(window, { key: "a" });
    fireEvent.keyDown(window, { key: "Tab", ctrlKey: true });
    fireEvent.keyDown(input, { key: "ArrowRight" });
    expect(document.documentElement).not.toHaveAttribute("data-input-modality");

    fireEvent.keyDown(input, { key: "Tab" });
    expect(document.documentElement).toHaveAttribute(
      "data-input-modality",
      "keyboard",
    );
  });

  it("activates keyboard modality for arrow navigation outside text inputs", () => {
    render(<FocusModality />);

    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(document.documentElement).toHaveAttribute(
      "data-input-modality",
      "keyboard",
    );
  });
});
