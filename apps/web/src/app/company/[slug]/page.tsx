import PublicOrgPage from '@/components/org/PublicOrgPage';

/** An organisation's page, open to every signed-in user: /company/<slug>. */
export default function CompanyPage({ params }: { params: { slug: string } }) {
  return <PublicOrgPage kind="organization" slug={params.slug} />;
}
