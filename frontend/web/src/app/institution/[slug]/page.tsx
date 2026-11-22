import PublicOrgPage from '@/features/organization/components/PublicOrgPage';

/** An institution's page, open to every signed-in user: /institution/<slug>. */
export default async function InstitutionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <PublicOrgPage kind="institution" slug={slug} />;
}
