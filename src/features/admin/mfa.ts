// Clerk reports -1 for a factor that has never been verified on this session.
export function hasAdminFactors(ages: readonly number[] | null | undefined) {
  return ages?.length === 2 && ages.every(age => Number.isSafeInteger(age) && age >= 0)
}

type AdminAccount = {
  id: string
  banned: boolean
  locked: boolean
  twoFactorEnabled: boolean
  totpEnabled: boolean
  primaryEmailAddress: { verification: { status: string | null } | null } | null
}

export function enrolledAdmin(id: string, account: AdminAccount | null) {
  return account?.id === id && !account.banned && !account.locked &&
    account.twoFactorEnabled && account.totpEnabled &&
    account.primaryEmailAddress?.verification?.status === "verified"
}
