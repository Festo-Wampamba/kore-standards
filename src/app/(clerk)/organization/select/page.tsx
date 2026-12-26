import { getTrialSession } from "@/services/identity/session";
import { redirect as navigate } from "next/navigation";
import { OrganizationList } from "@clerk/nextjs";
import { Suspense } from "react";

type Props = {
  searchParams: Promise<{ redirect?: string }>;
};

export default async function OrganizationSelectPage(props: Props) {
  return (
    <Suspense>
      <SuspendedPage {...props} />
    </Suspense>
  );
}

async function SuspendedPage({ searchParams }: Props) {
  if (await getTrialSession()) navigate("/auth/trial/organizations");
  const { redirect } = await searchParams;
  // Never reopen a listing belonging to the previously active organization.
  const redirectUrl = redirect === "/employer/pricing" || redirect === "/employer/job-listings/new"
    ? redirect
    : "/employer";

  return (
    <OrganizationList
      hidePersonal
      skipInvitationScreen
      afterSelectOrganizationUrl={redirectUrl}
      afterCreateOrganizationUrl={redirectUrl}
    />
  );
}
