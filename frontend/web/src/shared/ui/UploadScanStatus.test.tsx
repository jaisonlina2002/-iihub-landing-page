import { render, screen } from "@testing-library/react";

import { UploadScanStatus } from "./UploadScanStatus";

describe("UploadScanStatus", () => {
  it("shows spinner and Uploading for pending (uploader)", () => {
    render(<UploadScanStatus status="pending" />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent("Uploading…");
    expect(status.querySelector("svg")).toBeInTheDocument();
  });

  it("shows spinner and Uploading for stalled (uploader)", () => {
    render(<UploadScanStatus status="stalled" />);
    expect(screen.getByRole("status")).toHaveTextContent("Uploading…");
  });

  it("shows spinner and Loading for pending (reader)", () => {
    render(<UploadScanStatus status="pending" viewer="reader" />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
  });

  it("shows Uploaded for clean", () => {
    render(<UploadScanStatus status="clean" />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Uploaded");
    expect(status.querySelector("svg")).not.toBeInTheDocument();
  });

  it("renders nothing for clean when showClean is false", () => {
    const { container } = render(<UploadScanStatus status="clean" showClean={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows neutral message for infected", () => {
    render(<UploadScanStatus status="infected" />);
    expect(screen.getByRole("status")).toHaveTextContent("Couldn't upload this file. Try another one.");
  });

  it("shows neutral message for failed", () => {
    render(<UploadScanStatus status="failed" />);
    expect(screen.getByRole("status")).toHaveTextContent("Upload failed. Try again.");
  });
});
