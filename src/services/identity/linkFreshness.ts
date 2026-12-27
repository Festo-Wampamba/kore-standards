// Leave time for the ZITADEL sign-in inside the existing five-minute proof window.
export function freshLinkFactors(ages: readonly number[] | null | undefined, mfa: boolean, limit = 5) {
  const fresh = (age: number) => Number.isSafeInteger(age) && age >= 0 && age <= limit
  return !!ages && fresh(ages[0]) && (!mfa || fresh(ages[1]))
}
