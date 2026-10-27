import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import Select from "./Select";

const OPTIONS = [
  { value: "", label: "Select level" },
  { value: "school", label: "School" },
  { value: "bachelor", label: "Bachelor" },
  { value: "master", label: "Master" },
];

function Harness({ initial = "" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <label htmlFor="level">Education level</label>
      <Select id="level" value={value} onChange={setValue} options={OPTIONS} placeholder="Select level" />
      <output data-testid="value">{value}</output>
    </>
  );
}

const trigger = () => screen.getByRole("combobox", { name: "Education level" });

describe("Select", () => {
  it("shows the placeholder, then the chosen label", () => {
    const { unmount } = render(<Harness />);
    expect(trigger()).toHaveTextContent("Select level");
    unmount();

    render(<Harness initial="master" />);
    expect(trigger()).toHaveTextContent("Master");
  });

  it("opens a list of options and chooses one with the mouse", () => {
    render(<Harness />);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    fireEvent.click(trigger());
    expect(trigger()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("option")).toHaveLength(4);

    fireEvent.click(screen.getByRole("option", { name: "Bachelor" }));
    expect(screen.getByTestId("value")).toHaveTextContent("bachelor");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(trigger()).toHaveTextContent("Bachelor");
  });

  it("marks the current choice as selected", () => {
    render(<Harness initial="school" />);
    fireEvent.click(trigger());
    expect(screen.getByRole("option", { name: "School" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("option", { name: "Master" })).toHaveAttribute("aria-selected", "false");
  });

  it("works from the keyboard: arrows, Enter, and Escape to close", () => {
    render(<Harness />);
    fireEvent.keyDown(trigger(), { key: "ArrowDown" });
    expect(screen.getByRole("listbox")).toBeInTheDocument();

    fireEvent.keyDown(trigger(), { key: "ArrowDown" });
    fireEvent.keyDown(trigger(), { key: "ArrowDown" });
    fireEvent.keyDown(trigger(), { key: "Enter" });
    expect(screen.getByTestId("value")).toHaveTextContent("bachelor");

    fireEvent.keyDown(trigger(), { key: " " });
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    fireEvent.keyDown(trigger(), { key: "Escape" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.getByTestId("value")).toHaveTextContent("bachelor");
  });

  it("jumps to a choice when you type its first letters", () => {
    render(<Harness />);
    fireEvent.keyDown(trigger(), { key: "Enter" });
    fireEvent.keyDown(trigger(), { key: "m" });
    fireEvent.keyDown(trigger(), { key: "Enter" });
    expect(screen.getByTestId("value")).toHaveTextContent("master");
  });

  it("closes on an outside click without changing the value", () => {
    render(<Harness initial="school" />);
    fireEvent.click(trigger());
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.getByTestId("value")).toHaveTextContent("school");
  });

  it("does not open when disabled", () => {
    render(<Select value="" onChange={() => undefined} options={OPTIONS} disabled aria-label="Level" />);
    fireEvent.click(screen.getByRole("combobox", { name: "Level" }));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
});
