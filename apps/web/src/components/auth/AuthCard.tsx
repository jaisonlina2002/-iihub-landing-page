import type { ReactNode } from "react";

interface AuthCardProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

export default function AuthCard({
  title,
  subtitle,
  children,
}: AuthCardProps) {
  return (
    <div className="min-h-screen bg-slate-900/60 flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        {/* IIHub Header */}
        <div className="flex items-center gap-2">
          <div className="flex items-center justify-center rounded-lg bg-slate-900 p-1.5 font-black text-xs">
            <span className="text-[#FF9933]">I</span>
            <span className="text-white">I</span>
            <span className="text-[#128807]">H</span>
          </div>

          <h3 className="text-sm font-extrabold text-slate-900">
            {title}
          </h3>
        </div>

        {/* Subtitle */}
        <p className="mt-3 text-xs leading-relaxed text-slate-500">
          {subtitle}
        </p>

        {/* Page Content */}
        <div className="mt-4">
          {children}
        </div>
      </div>
    </div>
  );
}