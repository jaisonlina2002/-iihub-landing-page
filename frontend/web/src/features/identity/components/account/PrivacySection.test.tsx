import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import PrivacySection from "./PrivacySection";
import { DEFAULT_PRIVACY, type PrivacyValues } from "@/features/profile/privacy";

function Harness({ initial = {}, error = null }: { initial?: Partial<PrivacyValues>; error?: string | null }) {
  const [values, setValues] = useState<PrivacyValues>({ ...DEFAULT_PRIVACY, ...initial });
  return (
    <>
      <PrivacySection
        values={values}
        onChange={(partial) => setValues((current) => ({ ...current, ...partial }))}
        error={error}
      />
      <output data-testid="state">{JSON.stringify(values)}</output>
    </>
  );
}

const state = (): PrivacyValues => JSON.parse(screen.getByTestId("state").textContent ?? "{}");

describe("Privacy section", () => {
  it("offers Public, Private and Custom", () => {
    render(<Harness />);
    expect(screen.getByRole("radio", { name: /Public/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /Private/ })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: /Custom/ })).not.toBeChecked();
    expect(screen.queryByText("Share with")).not.toBeInTheDocument();
  });

  it("shows the groups and the people box only for Custom", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("radio", { name: /Custom/ }));

    expect(screen.getByText("Share with")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /College/ })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Workplace/ })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /School/ })).toBeInTheDocument();
    expect(screen.getByLabelText("Specific people")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: /Private/ }));
    expect(screen.queryByText("Share with")).not.toBeInTheDocument();
  });

  it("picks groups for a custom profile", () => {
    render(<Harness initial={{ visibility: "Custom" }} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /College/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Workplace/ }));
    expect(state().visibilityAudience).toEqual(["College", "Workplace"]);

    fireEvent.click(screen.getByRole("checkbox", { name: /College/ }));
    expect(state().visibilityAudience).toEqual(["Workplace"]);
  });

  it("adds named people, cleaning the username, and removes them", () => {
    render(<Harness initial={{ visibility: "Custom" }} />);
    const box = screen.getByLabelText("Specific people");

    fireEvent.change(box, { target: { value: "@Ravi.S" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(state().visibilityPeople).toEqual(["ravi.s"]);
    expect(screen.getByText("@ravi.s")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove @ravi.s" }));
    expect(state().visibilityPeople).toEqual([]);
  });

  it("refuses a bad or repeated username with a message", () => {
    render(<Harness initial={{ visibility: "Custom", visibilityPeople: ["ravi.s"] }} />);
    const box = screen.getByLabelText("Specific people");

    fireEvent.change(box, { target: { value: "no way!" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/username/i);
    expect(state().visibilityPeople).toEqual(["ravi.s"]);

    fireEvent.change(box, { target: { value: "ravi.s" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/already added/i);
  });

  it("shows the error the page passes in", () => {
    render(
      <Harness
        initial={{ visibility: "Custom" }}
        error="Choose at least one group or person who can see your profile."
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Choose at least one group or person");
  });

  it("has a switch that hides contact details, on by default", () => {
    render(<Harness />);
    const toggle = screen.getByRole("switch", { name: "Hide my contact details" });
    expect(toggle).toHaveAttribute("aria-checked", "true");

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(state().hideContactInfo).toBe(false);
  });

  it("has a switch for letting alerts and suggestions use the profile, on by default", () => {
    render(<Harness />);
    const toggle = screen.getByRole("switch", { name: /Let alerts and suggestions use my profile/ });
    expect(toggle).toHaveAttribute("aria-checked", "true");

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(state().allowAlertMatching).toBe(false);
    // The other switch is a separate choice.
    expect(state().hideContactInfo).toBe(true);
  });
});
