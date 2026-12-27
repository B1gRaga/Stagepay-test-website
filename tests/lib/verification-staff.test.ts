import { describe, it, expect, vi, beforeEach } from 'vitest'

// StagePay's own account is verified by being StagePay: an owner whose email is
// on STAGEPAY_ADMIN_EMAILS. Everyone else needs an approved verification.
let verificationRow: { status: string } | null = null
let profileEmail: string | null = null
vi.mock('@/lib/supabase/server', () => ({
  createServiceClient: () => ({
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === 'business_verifications' ? verificationRow : { email: profileEmail } }) }) }),
    }),
  }),
}))

import { isBusinessVerified } from '@/lib/verification'

describe('isBusinessVerified', () => {
  beforeEach(() => {
    verificationRow = null; profileEmail = null
    vi.stubEnv('STAGEPAY_ADMIN_EMAILS', 'Owner@StagePay.test, staff@stagepay.test')
  })

  it('accepts an approved verification', async () => {
    verificationRow = { status: 'approved' }
    expect(await isBusinessVerified('acct-1')).toBe(true)
  })

  it('accepts StagePay’s own account (owner on the staff list) without one', async () => {
    profileEmail = 'owner@stagepay.test'
    expect(await isBusinessVerified('acct-1')).toBe(true)
  })

  it('refuses anyone else, pending or not', async () => {
    profileEmail = 'someone@example.com'
    expect(await isBusinessVerified('acct-1')).toBe(false)
    verificationRow = { status: 'pending' }
    expect(await isBusinessVerified('acct-1')).toBe(false)
  })

  it('refuses everyone without a verification when no staff list is set', async () => {
    vi.stubEnv('STAGEPAY_ADMIN_EMAILS', '')
    profileEmail = 'owner@stagepay.test'
    expect(await isBusinessVerified('acct-1')).toBe(false)
  })
})
