import {
  Download,
  File,
  FileArchive,
  FileCode,
  FileSpreadsheet,
  FileText,
  Presentation,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

import { attachmentUrl } from "@/features/feed/api/feed";

import DocumentAccessButton from "./DocumentAccessButton";

export interface HubFile {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  /** Only a file whose virus scan passed can be opened by a reader. */
  clean: boolean;
  /** From the server; older fixtures without it are treated as pending. */
  scanStatus?: "pending" | "clean" | "infected" | "failed" | "stalled";
  /** 'on_request': readers ask the owner first and download a watermarked copy. */
  access?: "open" | "on_request";
}

const EXT = (name: string) => {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
};

const CODE = new Set(["js", "jsx", "ts", "tsx", "py", "java", "c", "cpp", "h", "cs", "go", "rs", "rb", "php", "kt", "swift", "m", "ipynb", "sql", "sh", "json", "yaml", "yml", "xml", "html", "css"]);

/** What kind of file it is, in words, with its icon. */
export function fileType(file: Pick<HubFile, "fileName" | "contentType">): { label: string; Icon: LucideIcon } {
  const ext = EXT(file.fileName);
  const type = file.contentType.toLowerCase();
  if (ext === "pdf" || type === "application/pdf") return { label: "PDF document", Icon: FileText };
  if (["doc", "docx", "odt", "rtf"].includes(ext) || type.includes("wordprocessing") || type === "application/msword")
    return { label: "Word document", Icon: FileText };
  if (["xls", "xlsx", "ods", "csv"].includes(ext) || type.includes("spreadsheet") || type === "application/vnd.ms-excel")
    return { label: ext === "csv" ? "CSV spreadsheet" : "Excel spreadsheet", Icon: FileSpreadsheet };
  if (["ppt", "pptx", "odp"].includes(ext) || type.includes("presentation") || type === "application/vnd.ms-powerpoint")
    return { label: "PowerPoint presentation", Icon: Presentation };
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext) || type.includes("zip") || type.includes("compressed"))
    return { label: `${ext ? ext.toUpperCase() : "ZIP"} archive`, Icon: FileArchive };
  if (CODE.has(ext)) return { label: `Source code (.${ext})`, Icon: FileCode };
  if (ext === "txt" || ext === "md" || type.startsWith("text/")) return { label: "Text file", Icon: FileText };
  return { label: ext ? `${ext.toUpperCase()} file` : "File", Icon: File };
}

export function sizeLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

/**
 * The post's documents, code and archives (never its pictures, which are in
 * the post itself): file name, kind, size, a matching icon and a Download
 * action. A file is linked only once its virus scan has passed; until then it
 * is listed as being checked. The download goes through the attachments
 * endpoint, which checks that the reader may see the post. A file its owner
 * shares "on request" shows the access button instead (ask, wait, download a
 * watermarked copy); the owner gets a plain download there.
 */
export default function AttachmentList({ postId, files, isAuthor = false }: { postId: string; files: HubFile[]; isAuthor?: boolean }) {
  if (files.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2" aria-label="Files">
      {files.map((file) => {
        const { label, Icon } = fileType(file);
        const size = sizeLabel(file.sizeBytes);
        const meta = [label, size].filter(Boolean).join(" · ");
        const body = (
          <>
            <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-primary shadow-sm">
              <Icon className="h-5 w-5" strokeWidth={1.9} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block break-all text-sm font-semibold text-ink [overflow-wrap:anywhere]">{file.fileName}</span>
              <span className="block text-xs text-muted">{meta}</span>
            </span>
          </>
        );
        const status = file.scanStatus ?? (file.clean ? "clean" : "pending");
        // A failed or infected file is the author's business; readers see nothing.
        if (status === "failed" || status === "infected") {
          if (!isAuthor) return null;
          return (
            <li key={file.id}>
              <div className="flex items-center gap-3 rounded-xl bg-[#F8FAFC] p-3 opacity-70">
                {body}
                <span className="shrink-0 text-xs font-medium text-muted">
                  {status === "failed" ? "File unavailable. Upload it again." : "Failed the virus check. Remove it."}
                </span>
              </div>
            </li>
          );
        }
        if (status !== "clean") {
          const label = isAuthor ? "Checking file… (only you can open it)" : "Checking file…";
          const inner = (
            <>
              {body}
              <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-muted">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                {label}
              </span>
            </>
          );
          return (
            <li key={file.id}>
              {isAuthor ? (
                <a href={attachmentUrl(postId, file.id)} className="flex items-center gap-3 rounded-xl bg-[#F8FAFC] p-3 opacity-70">
                  {inner}
                </a>
              ) : (
                <div className="flex items-center gap-3 rounded-xl bg-[#F8FAFC] p-3 opacity-70">{inner}</div>
              )}
            </li>
          );
        }
        if (file.access === "on_request") {
          return (
            <li key={file.id}>
              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[#F8FAFC] p-3">
                {body}
                <span className="shrink-0 rounded-full bg-[#0F172A] px-2 py-0.5 text-[10px] font-bold text-white">On request</span>
                <DocumentAccessButton postId={postId} attachmentId={file.id} fileName={file.fileName} />
              </div>
            </li>
          );
        }
        return (
          <li key={file.id}>
            <a
              href={attachmentUrl(postId, file.id)}
              download={file.fileName}
              className="relative z-10 flex items-center gap-3 rounded-xl bg-[#F8FAFC] p-3 transition-colors hover:bg-[#e5eeff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {body}
              <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-primary">
                <Download className="h-4 w-4" aria-hidden="true" />
                Download
                <span className="sr-only"> {file.fileName}</span>
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
