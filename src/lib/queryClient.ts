import { QueryClient } from '@tanstack/react-query'

export function createAcademyQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: 60_000,
        gcTime: 10 * 60_000,
        refetchOnWindowFocus: false,
      },
    },
  })
}

export const academyQueryClient = createAcademyQueryClient()
