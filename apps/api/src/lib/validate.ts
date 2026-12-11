/** zod validation for routes, answering a bad input with our own error shape (400). */
import { zValidator } from '@hono/zod-validator'
import type { ValidationTargets } from 'hono'
import type { ZodType } from 'zod'

export function valid<Target extends keyof ValidationTargets, Schema extends ZodType>(target: Target, schema: Schema) {
  return zValidator(target, schema, (result, c) => {
    if (!result.success) {
      const issues = result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }))
      return c.json({ error: 'bad-request', message: issues[0]?.message ?? 'Bad request', issues }, 400)
    }
  })
}
