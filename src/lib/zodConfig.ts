import { z } from 'zod'

/**
 * Configure Zod v4 to skip JIT `new Function` probing so strict CSP environments
 * never emit `securitypolicyviolation` console errors.
 */
z.config({ jitless: true })

export { z }
