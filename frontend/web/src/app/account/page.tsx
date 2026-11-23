import { redirect } from "next/navigation";

/**
 * "My account" used to be a page of its own. Its contents (name, account
 * details, resume) now live in Settings & privacy, the one place for the
 * account, so old links and bookmarks land there.
 */
export default function AccountPage(): never {
  redirect("/settings#account");
}
