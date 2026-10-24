import PublicOrgPage from '@/components/org/PublicOrgPage';

/** An institution's page, open to every signed-in user: /institution/<slug>. */
export default function InstitutionPage({ params }: { params: { slug: string } }) {
  return <PublicOrgPage kind="institution" slug={params.slug} />;
}
