/**
 * "Indian Innovators Hub" in the colours of the national flag, as in the logo:
 * saffron, then ink (the white of the flag, which needs a dark letter to be
 * read), then green. Used wherever the name is written out beside the logo on
 * the sign-in and sign-up screens. The words stay one string for screen readers.
 */
export default function BrandName({ className = "" }: { className?: string }) {
  return (
    <span className={className}>
      <span className="text-[#F47B20]">Indian</span>{" "}
      <span className="text-[#0F172A]">Innovators</span>{" "}
      <span className="text-[#128807]">Hub</span>
    </span>
  );
}
