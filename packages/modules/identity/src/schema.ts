import { z } from 'zod'

const role = z.enum(['owner', 'manager', 'staff'])
const text = z.string().trim().min(1)
const workProfile = z.enum(['sales', 'delivery', 'consultant'])

/** Input of `inviteMember`. */
export const inviteMemberSchema = z.object({ email: z.string().trim().toLowerCase().pipe(z.email()), role })

/** Input of the commands that act on one invitation or group. */
export const recordIdSchema = z.object({ id: text })

/** Input of `saveMember`; form posts send booleans as strings and an empty `reportsTo` for none. */
export const saveMemberSchema = z.object({
  id: text,
  role,
  workProfile: workProfile.default('delivery'),
  active: z
    .union([z.boolean(), z.literal('true'), z.literal('false')])
    .transform((value) => value === true || value === 'true'),
  groups: z.array(z.string()).default([]),
  reportsTo: z
    .string()
    .nullable()
    .optional()
    .transform((value) => (value === undefined || value === null || value.trim() === '' ? null : value.trim())),
})

/** Input of `saveGroup`; an id updates, no id creates. */
export const saveGroupSchema = z.object({ id: z.string().optional(), name: text })

/** Input of `createAgent`: an owner-made, token-only staff member. */
export const createAgentSchema = z
  .object({
    name: z.string().trim().min(1, 'Give the agent a name.').max(80, 'Use up to 80 characters.'),
    description: z.string().trim().max(300, 'Use up to 300 characters.').optional(),
    groupIds: z.array(text).max(50).optional(),
  })
  .strict()

/** Input of `mintMemberToken`; `memberId` comes from the path. */
export const mintTokenSchema = z
  .object({
    memberId: text,
    name: z.string().trim().min(1, 'Give the token a name.').max(60, 'Use up to 60 characters.'),
    expiresInDays: z.number().int().min(1).max(365).optional(),
    readOnly: z.boolean().optional(),
  })
  .strict()

/** Input of the token list and revoke commands; ids come from the path. */
export const memberTokenSchema = z.object({ memberId: text, tokenId: text.max(64).optional() }).strict()
