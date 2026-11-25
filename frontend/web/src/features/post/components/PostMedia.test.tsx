import { render, screen } from "@testing-library/react";
import type { FeedPost } from "@/features/feed/api/feed";
import PostMedia from "./PostMedia";

function makePost(overrides: Partial<FeedPost> = {}): FeedPost {
  return {
    id: "post-1",
    postType: "internship_opening",
    title: "EV Battery Management Intern",
    excerpt: "Work on BMS firmware.",
    author: {
      username: "asha",
      displayName: "Asha",
      avatarUrl: null,
      logoUrl: null,
      verified: false,
    },
    accountType: "organization",
    publishedAt: new Date().toISOString(),
    details: { company: "Acme", duration: "3 months", stipend: "15000", workMode: "Hybrid", skills: "C, STM32" },
    tags: [],
    stats: { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false },
    attachments: [],
    ...overrides,
  };
}

describe("PostMedia", () => {
  it("shows a download link for a clean PDF on internship_opening", () => {
    const post = makePost({
      postType: "internship_opening",
      attachments: [
        {
          id: "att-1",
          fileName: "EV_JD.pdf",
          contentType: "application/pdf",
          sizeBytes: 204800,
          clean: true,
          access: "open",
        },
      ],
    });

    render(<PostMedia post={post} />);

    expect(screen.getByText("1 file attached")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /EV_JD\.pdf/i });
    expect(link.getAttribute("href")).toMatch(/\/api\/feed\/post-1\/attachments\/att-1\/file$/);
  });

  it("shows no download link when the attachment is unscanned (clean=false)", () => {
    const post = makePost({
      postType: "internship_opening",
      attachments: [
        {
          id: "att-2",
          fileName: "pending_jd.pdf",
          contentType: "application/pdf",
          sizeBytes: 102400,
          clean: false,
          access: "open",
        },
      ],
    });

    render(<PostMedia post={post} />);

    expect(screen.getByText("pending_jd.pdf")).toBeInTheDocument();
    expect(screen.getByText(/Checking for viruses/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /pending_jd\.pdf/i })).not.toBeInTheDocument();
  });

  it("does not list document files inline on a workspace post type", () => {
    const post = makePost({
      postType: "ug_stem_project",
      attachments: [
        {
          id: "att-3",
          fileName: "report.pdf",
          contentType: "application/pdf",
          sizeBytes: 512000,
          clean: true,
          access: "open",
        },
      ],
    });

    render(<PostMedia post={post} />);

    expect(screen.getByText("1 file attached")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /report\.pdf/i })).not.toBeInTheDocument();
  });
});
