import { trpc } from "@/lib/trpc";
import { UNAUTHED_ERR_MSG } from '@shared/const';
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink, TRPCClientError } from "@trpc/client";
import { createRoot } from "react-dom/client";
import superjson from "superjson";
import App from "./App";
import { getLoginUrl } from "./const";
import "./index.css";

// Helper: detect transient server-restart errors (HTML response instead of JSON)
const isTransientError = (error: unknown): boolean => {
  if (!(error instanceof TRPCClientError)) return false;
  const msg = error.message ?? "";
  // 502 sandbox error or HTML doctype returned instead of JSON
  return (
    msg.includes("Unexpected token") ||
    msg.includes("<!doctype") ||
    msg.includes("502") ||
    msg.includes("Failed to fetch") ||
    msg.includes("NetworkError")
  );
};

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Retry up to 4 times with exponential backoff for transient errors
      retry: (failureCount, error) => {
        if (isTransientError(error)) return failureCount < 4;
        return false;
      },
      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 8000),
      // Keep stale data visible while retrying
      staleTime: 10_000,
    },
    mutations: {
      retry: (failureCount, error) => {
        if (isTransientError(error)) return failureCount < 2;
        return false;
      },
      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 4000),
    },
  },
});

const redirectToLoginIfUnauthorized = (error: unknown) => {
  if (!(error instanceof TRPCClientError)) return;
  if (typeof window === "undefined") return;

  const isUnauthorized = error.message === UNAUTHED_ERR_MSG;

  if (!isUnauthorized) return;

  window.location.href = getLoginUrl();
};

queryClient.getQueryCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.query.state.error;
    redirectToLoginIfUnauthorized(error);
    // Only log non-transient errors to avoid console noise
    if (!isTransientError(error)) {
      console.error("[API Query Error]", error);
    }
  }
});

queryClient.getMutationCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.mutation.state.error;
    redirectToLoginIfUnauthorized(error);
    if (!isTransientError(error)) {
      console.error("[API Mutation Error]", error);
    }
  }
});

// Fetch with retry for transient network errors
const fetchWithRetry = async (input: RequestInfo | URL, init?: RequestInit, retries = 3): Promise<Response> => {
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await globalThis.fetch(input, { ...(init ?? {}), credentials: "include" });
      // If we get a non-JSON response (502/HTML), treat as transient and retry
      if (!res.ok && (res.status === 502 || res.status === 503 || res.status === 504)) {
        if (i < retries) {
          await new Promise(r => setTimeout(r, 1000 * (i + 1)));
          continue;
        }
      }
      return res;
    } catch (err) {
      if (i < retries) {
        await new Promise(r => setTimeout(r, 1000 * (i + 1)));
        continue;
      }
      throw err;
    }
  }
  // Should never reach here
  return globalThis.fetch(input, { ...(init ?? {}), credentials: "include" });
};

const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      fetch: fetchWithRetry,
    }),
  ],
});

createRoot(document.getElementById("root")!).render(
  <trpc.Provider client={trpcClient} queryClient={queryClient}>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </trpc.Provider>
);
