// A server render asks every external store for a server snapshot, which the page's own stores
// never give: the client snapshot stands in. Use as `vi.mock("react", serverStores)`.

export async function serverStores(
  original: () => Promise<unknown>,
): Promise<unknown> {
  const react = (await original()) as typeof import("react");
  const useSyncExternalStore: typeof react.useSyncExternalStore = (
    subscribe,
    get,
    server,
  ) => react.useSyncExternalStore(subscribe, get, server ?? get);
  return { ...react, useSyncExternalStore };
}
