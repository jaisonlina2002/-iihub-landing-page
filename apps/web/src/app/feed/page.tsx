import { redirect } from "next/navigation";

/** The feed lives on Home; this keeps old links working. */
export default function FeedPage() {
  redirect("/home");
}
