import { redirect } from "next/navigation";

/** The feed is the signed-in landing screen; this keeps old links working. */
export default function HomePage() {
  redirect("/feed");
}
