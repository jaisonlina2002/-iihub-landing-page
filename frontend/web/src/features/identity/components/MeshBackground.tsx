/**
 * The light colour-mesh page background shared by the sign-up screens and the
 * profile setup: a pale gradient with soft blue, saffron, green and violet
 * glows. Put `MESH_BG` on the page's root element and `<MeshOrbs />` as its
 * first child (the root needs `relative overflow-hidden`).
 */
export const MESH_BG =
  'bg-[linear-gradient(120deg,#e8f1ff_0%,#f3ecff_45%,#fff1e4_100%)]';

export function MeshOrbs() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      <div className="absolute -left-32 -top-32 h-[34rem] w-[34rem] rounded-full bg-[radial-gradient(closest-side,rgba(11,82,189,0.38),transparent)]" />
      <div className="absolute -right-24 top-1/4 h-[30rem] w-[30rem] rounded-full bg-[radial-gradient(closest-side,rgba(255,153,51,0.40),transparent)]" />
      <div className="absolute -bottom-40 left-1/4 h-[32rem] w-[32rem] rounded-full bg-[radial-gradient(closest-side,rgba(52,196,106,0.30),transparent)]" />
      <div className="absolute bottom-0 right-1/3 h-[24rem] w-[24rem] rounded-full bg-[radial-gradient(closest-side,rgba(139,92,246,0.22),transparent)]" />
    </div>
  );
}
