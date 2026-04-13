import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RefreshProvider } from "../lib/refresh-context";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30000, retry: 1 } },
});

interface ProviderProps {
  children: React.ReactNode;
}

export function Provider({ children }: ProviderProps) {
  return (
    <QueryClientProvider client={queryClient}>
      <RefreshProvider>
        {children}
      </RefreshProvider>
    </QueryClientProvider>
  );
}
