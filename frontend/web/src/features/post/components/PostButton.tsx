import Link from "next/link";

import Glyph from "../../../shared/ui/Glyph";

/**
 * The "Post" call to action. The header and the feed composer render this one
 * component, so the create-post button is the same wording and shape everywhere.
 *
 * `saffron` is the header button of the design: the saffron fill with navy text
 * and a plus (navy on saffron is about 8:1 contrast). `onLight` and `onDark` are
 * the plain, icon-free versions for a white card and a dark bar.
 */
const TONES = {
  saffron:
    "bg-[#FF9933] text-[#0F172A] hover:bg-[#F59E0B] active:bg-[#E08A12] focus-visible:outline-white",
  onDark: "bg-white text-[#0F172A] hover:bg-slate-200 active:bg-slate-300 focus-visible:outline-white",
  onLight: "bg-[#0F172A] text-white hover:bg-[#1E293B] active:bg-black focus-visible:outline-[#0F172A]",
} as const;

/** `md` sits in the header; `lg` matches the 44px composer input it stands beside. */
const SIZES = {
  md: "h-10 px-4 sm:h-9",
  lg: "h-11 px-5",
} as const;

export default function PostButton({
  tone = "onLight",
  size = "md",
}: {
  tone?: keyof typeof TONES;
  size?: keyof typeof SIZES;
}) {
  const rounded = tone === "saffron" ? "rounded-xl" : "rounded-md";
  // The header button is not shown on a phone (the feed has its own Post button); it appears from sm up.
  const phone = tone === "saffron" ? "max-sm:hidden" : "";
  return (
    <Link
      href="/create"
      aria-label="Create a post"
      className={`inline-flex shrink-0 items-center justify-center gap-1 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${rounded} ${SIZES[size]} ${phone} ${TONES[tone]}`}
    >
      {tone === "saffron" ? <Glyph d="M12 5v14M5 12h14" className="h-[18px] w-[18px]" /> : null}
      Post
    </Link>
  );
}
