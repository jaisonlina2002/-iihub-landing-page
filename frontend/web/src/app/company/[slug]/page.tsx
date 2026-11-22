import PublicOrgPage from '@/features/organization/components/PublicOrgPage';

/** An organisation's page, open to every signed-in user: /company/<slug>. */
export default async function CompanyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <PublicOrgPage kind="organization" slug={slug} />;
}
