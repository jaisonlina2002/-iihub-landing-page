"use client";

import { ArrowDown, ArrowUp, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { checkImageFile, type CropRect, IMAGE_ACCEPT, MediaError, uploadImage } from "@/features/media/api/media";
import { getPostImages, POST_IMAGE_CAPTION_MAX, POST_IMAGES_MAX, savePostImages } from "@/features/post/api/post-images";

const ALT_MAX = 250;

/** Crop shapes offered for a post picture; the server applies the crop to its own clean copy. */
const SHAPES = [
  { id: "original", label: "Original", ratio: null },
  { id: "square", label: "Square", ratio: 1 },
  { id: "portrait", label: "Portrait 4:5", ratio: 4 / 5 },
  { id: "wide", label: "Wide 16:9", ratio: 16 / 9 },
] as const;
type ShapeId = (typeof SHAPES)[number]["id"];

interface Item {
  key: string;
  assetId: string | null;
  url: string | null;
  caption: string;
  altText: string;
  status: "uploading" | "ready" | "failed";
  error?: string;
}

/** The centred rectangle of the given shape inside a width x height picture (the picture as shown, upright). */
export function centredCrop(width: number, height: number, ratio: number | null): CropRect | null {
  if (!ratio) return null;
  let w = width;
  let h = Math.round(width / ratio);
  if (h > height) {
    h = height;
    w = Math.round(height * ratio);
  }
  return { x: Math.floor((width - w) / 2), y: Math.floor((height - h) / 2), width: w, height: h };
}

function naturalSize(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new MediaError("This picture could not be read."));
    };
    image.src = url;
  });
}

/**
 * A post's pictures: up to 5, in order, each with an optional caption and alt
 * text. Each picture is uploaded on its own (scanned, re-encoded and stripped
 * of location data on the server), then the list is saved to the post. The
 * post must exist first (it is a draft until published).
 */
export default function PostImagesUploader({ postId }: { postId: string | null }) {
  const [items, setItems] = useState<Item[]>([]);
  const [shape, setShape] = useState<ShapeId>("original");
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const counter = useRef(0);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The post's saved pictures, when editing.
  useEffect(() => {
    if (!postId) return;
    let cancelled = false;
    getPostImages(postId)
      .then((saved) => {
        if (cancelled) return;
        setItems(
          saved.map((s) => ({
            key: `saved-${s.assetId}`,
            assetId: s.assetId,
            url: s.url,
            caption: s.caption ?? "",
            altText: s.altText ?? "",
            status: "ready",
          })),
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [postId]);

  // Saves the ready pictures in their order, shortly after the last change.
  function scheduleSave(next: Item[]) {
    if (!postId) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const ready = next.filter((i) => i.status === "ready" && i.assetId);
      setSaving(true);
      savePostImages(
        postId,
        ready.map((i) => ({ assetId: i.assetId!, caption: i.caption.trim() || null, altText: i.altText.trim() || null })),
      )
        .then(() => setMessage(null))
        .catch((error: unknown) => setMessage(error instanceof Error ? error.message : "The pictures could not be saved."))
        .finally(() => setSaving(false));
    }, 600);
  }

  function update(next: Item[]) {
    setItems(next);
    scheduleSave(next);
  }

  async function add(files: FileList | null) {
    if (!files || !postId) return;
    const room = POST_IMAGES_MAX - items.length;
    const picked = Array.from(files).slice(0, room);
    if (files.length > room) setMessage(`A post can have at most ${POST_IMAGES_MAX} pictures.`);
    const ratio = SHAPES.find((s) => s.id === shape)?.ratio ?? null;
    for (const file of picked) {
      const key = `new-${(counter.current += 1)}`;
      const problem = checkImageFile(file);
      if (problem) {
        setMessage(problem);
        continue;
      }
      setItems((current) => [...current, { key, assetId: null, url: null, caption: "", altText: "", status: "uploading" }]);
      try {
        const { width, height } = await naturalSize(file);
        const image = await uploadImage(file, "post-image", { crop: centredCrop(width, height, ratio) });
        setItems((current) => {
          const next = current.map((i) =>
            i.key === key ? { ...i, assetId: image.id, url: image.urls["480"] ?? image.url, status: "ready" as const } : i,
          );
          scheduleSave(next);
          return next;
        });
      } catch (error) {
        const text = error instanceof Error ? error.message : "This picture could not be used.";
        setItems((current) => current.map((i) => (i.key === key ? { ...i, status: "failed", error: text } : i)));
      }
    }
  }

  function move(index: number, by: -1 | 1) {
    const target = index + by;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target]!, next[index]!];
    update(next);
  }

  if (!postId) {
    return <p className="text-xs text-[#565e74]">Pictures can be added once the draft is saved.</p>;
  }

  return (
    <section aria-label="Pictures" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-[#1e2235]">Pictures</span>
        <span className="text-xs text-[#565e74]">
          {items.length}/{POST_IMAGES_MAX} · JPEG, PNG or WebP · up to 20 MB
        </span>
        {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin text-[#565e74]" aria-label="Saving" /> : null}
      </div>

      <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Crop shape for new pictures">
        {SHAPES.map((s) => (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={shape === s.id}
            onClick={() => setShape(s.id)}
            className={`rounded-full border px-3 py-1 text-xs ${shape === s.id ? "border-primary bg-primary/10 text-primary" : "border-[#d8dce8] text-[#565e74]"}`}
          >
            {s.label}
          </button>
        ))}
        <button
          type="button"
          disabled={items.length >= POST_IMAGES_MAX}
          onClick={() => input.current?.click()}
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-[#d8dce8] px-3 py-1.5 text-sm text-[#1e2235] disabled:opacity-50"
        >
          <ImagePlus className="h-4 w-4" aria-hidden="true" /> Add pictures
        </button>
        <input
          ref={input}
          type="file"
          accept={IMAGE_ACCEPT}
          multiple
          className="hidden"
          onChange={(event) => {
            void add(event.target.files);
            event.target.value = "";
          }}
        />
      </div>

      {message ? (
        <p role="alert" className="text-xs text-[#b42318]">
          {message}
        </p>
      ) : null}

      <ol className="space-y-3">
        {items.map((item, index) => (
          <li key={item.key} className="flex gap-3 rounded-lg border border-[#e4e7ef] p-2">
            <div className="h-20 w-20 shrink-0 overflow-hidden rounded bg-[#f3f4f8]">
              {item.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.url} alt={item.altText || `Picture ${index + 1}`} className="h-full w-full object-cover" />
              ) : item.status === "uploading" ? (
                <div className="flex h-full items-center justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-[#565e74]" aria-label="Uploading" />
                </div>
              ) : null}
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              {item.status === "failed" ? (
                <p className="text-xs text-[#b42318]">{item.error}</p>
              ) : (
                <>
                  <input
                    type="text"
                    value={item.caption}
                    maxLength={POST_IMAGE_CAPTION_MAX}
                    placeholder="Caption (optional)"
                    aria-label={`Caption for picture ${index + 1}`}
                    onChange={(event) => update(items.map((i) => (i.key === item.key ? { ...i, caption: event.target.value } : i)))}
                    className="w-full rounded border border-[#d8dce8] px-2 py-1 text-sm"
                  />
                  <input
                    type="text"
                    value={item.altText}
                    maxLength={ALT_MAX}
                    placeholder="Alt text (optional)"
                    aria-label={`Alt text for picture ${index + 1}`}
                    onChange={(event) => update(items.map((i) => (i.key === item.key ? { ...i, altText: event.target.value } : i)))}
                    className="w-full rounded border border-[#d8dce8] px-2 py-1 text-xs"
                  />
                </>
              )}
            </div>
            <div className="flex flex-col gap-1">
              <button type="button" aria-label={`Move picture ${index + 1} up`} disabled={index === 0} onClick={() => move(index, -1)} className="rounded p-1 text-[#565e74] disabled:opacity-30">
                <ArrowUp className="h-4 w-4" />
              </button>
              <button type="button" aria-label={`Move picture ${index + 1} down`} disabled={index === items.length - 1} onClick={() => move(index, 1)} className="rounded p-1 text-[#565e74] disabled:opacity-30">
                <ArrowDown className="h-4 w-4" />
              </button>
              <button type="button" aria-label={`Remove picture ${index + 1}`} onClick={() => update(items.filter((i) => i.key !== item.key))} className="rounded p-1 text-[#b42318]">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
