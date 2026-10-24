"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import AppShell from "@/components/app/AppShell";
import { POST_DOMAINS } from "@/components/landing/content";
import { addDraft, parseTags } from "@/lib/posts/drafts";

/**
 * Create post: pick one of the 15 post types, then write it. Publishing needs
 * the posts service, which does not exist yet, so for now the post is saved as
 * a draft on this device and shows in the Feed. The page says so.
 */

const TONES = [
  { ring: "ring-indigo-200 bg-indigo-50", on: "bg-indigo-600 text-white ring-indigo-600", dot: "bg-indigo-500" },
  { ring: "ring-emerald-200 bg-emerald-50", on: "bg-emerald-600 text-white ring-emerald-600", dot: "bg-emerald-500" },
  { ring: "ring-amber-200 bg-amber-50", on: "bg-amber-500 text-slate-900 ring-amber-500", dot: "bg-amber-500" },
  { ring: "ring-sky-200 bg-sky-50", on: "bg-sky-600 text-white ring-sky-600", dot: "bg-sky-500" },
] as const;

const field =
  "w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 hover:border-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100";

export default function CreatePostPage() {
  const router = useRouter();
  const [type, setType] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tags, setTags] = useState("");
  const [errors, setErrors] = useState<{ type?: string; title?: string; body?: string; save?: string }>({});

  function submit() {
    const next: typeof errors = {};
    if (!type) next.type = "Choose what you are posting.";
    if (title.trim().length < 3) next.title = "Give it a title of at least 3 characters.";
    if (body.trim().length < 10) next.body = "Say a little more: at least 10 characters.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    const saved = addDraft({ type, title: title.trim(), body: body.trim(), tags: parseTags(tags) });
    if (!saved) {
      setErrors({ save: "This browser would not save the draft. Check that storage is allowed and try again." });
      return;
    }
    router.push("/feed");
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
        <header>
          <h1 className="font-heading text-3xl font-extrabold tracking-tight text-slate-900">Create a post</h1>
          <p className="mt-1 text-sm text-slate-600">Choose what you are sharing, then write it up.</p>
        </header>

        <p role="note" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Publishing is coming soon. For now your post is saved as a draft on this device and appears in your{" "}
          <Link href="/feed" className="font-semibold underline">feed</Link>.
        </p>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="type-heading">
          <h2 id="type-heading" className="font-heading text-lg font-bold text-slate-900">1. What are you posting?</h2>
          <div className="space-y-4">
            {POST_DOMAINS.map((domain, i) => {
              const tone = TONES[i % TONES.length];
              return (
                <fieldset key={domain.title}>
                  <legend className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                    <span className={`h-2 w-2 rounded-full ${tone.dot}`} aria-hidden="true" />
                    {domain.title}
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {domain.items.map((item) => {
                      const selected = type === item;
                      return (
                        <label key={item} className={`cursor-pointer rounded-full px-4 py-2 text-sm font-semibold ring-1 transition focus-within:ring-4 focus-within:ring-brand-orange/50 ${selected ? tone.on : `${tone.ring} text-slate-800 hover:brightness-95`}`}>
                          <input type="radio" name="post-type" value={item} checked={selected} onChange={() => { setType(item); setErrors((e) => ({ ...e, type: undefined })); }} className="sr-only" />
                          {item}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              );
            })}
          </div>
          {errors.type ? <p role="alert" className="text-sm font-medium text-rose-600">{errors.type}</p> : null}
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="write-heading">
          <h2 id="write-heading" className="font-heading text-lg font-bold text-slate-900">2. Write it</h2>

          <div>
            <label htmlFor="post-title" className="mb-1.5 block text-[13px] font-semibold text-slate-700">Title</label>
            <input id="post-title" value={title} maxLength={120} onChange={(e) => { setTitle(e.target.value); setErrors((x) => ({ ...x, title: undefined })); }} placeholder="A short, clear title" aria-invalid={!!errors.title} className={field} />
            {errors.title ? <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600">{errors.title}</p> : null}
          </div>

          <div>
            <label htmlFor="post-body" className="mb-1.5 block text-[13px] font-semibold text-slate-700">Details</label>
            <textarea id="post-body" rows={6} value={body} maxLength={5000} onChange={(e) => { setBody(e.target.value); setErrors((x) => ({ ...x, body: undefined })); }} placeholder="What is it, who is it for, and what do you need?" aria-invalid={!!errors.body} className={`${field} resize-y`} />
            <p className="mt-1 text-right text-xs text-slate-500">{body.length}/5000</p>
            {errors.body ? <p role="alert" className="text-xs font-medium text-rose-600">{errors.body}</p> : null}
          </div>

          <div>
            <label htmlFor="post-tags" className="mb-1.5 block text-[13px] font-semibold text-slate-700">
              Tags <span className="font-normal text-slate-500">(optional, separated by commas)</span>
            </label>
            <input id="post-tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="robotics, iot, agriculture" className={field} />
          </div>

          {errors.save ? <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{errors.save}</p> : null}

          <div className="flex justify-end gap-3 border-t border-slate-100 pt-5">
            <Link href="/home" className="inline-flex min-h-[44px] items-center rounded-xl px-5 text-sm font-semibold text-slate-600 hover:bg-slate-100">Cancel</Link>
            <button type="button" onClick={submit} className="inline-flex min-h-[44px] items-center rounded-xl bg-brand-navy px-6 text-sm font-semibold text-white shadow-md shadow-brand-navy/25 transition hover:bg-brand-ink">
              Save draft
            </button>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
