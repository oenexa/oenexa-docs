import { z } from '../lib/zodConfig'

export const academySearchSchema = z.object({
  query: z.string().max(120, 'Search query must be 120 characters or fewer'),
})

export type AcademySearchFormValues = z.infer<typeof academySearchSchema>
