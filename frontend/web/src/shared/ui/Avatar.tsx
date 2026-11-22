/* eslint-disable @next/next/no-img-element */

/** A round photo, or the person's initial when there is none. */
export default function Avatar({
  src,
  name,
  size = 48,
  className = '',
}: {
  src?: string;
  name?: string;
  size?: number;
  className?: string;
}) {
  const style = { width: size, height: size };
  if (src) {
    return <img loading="lazy" decoding="async" src={src} alt="" style={style} className={`shrink-0 rounded-full object-cover ${className}`} />;
  }
  return (
    <span
      aria-hidden="true"
      style={{ ...style, fontSize: size * 0.4 }}
      className={`flex shrink-0 items-center justify-center rounded-full bg-slate-200 font-semibold uppercase text-slate-600 ${className}`}
    >
      {(name ?? '').trim().charAt(0) || '·'}
    </span>
  );
}
