/**
 * Hook startowy Next.js. Kod serwera (scheduler CONTROL) ładujemy tylko w runtime Node.
 * Warunek MUSI mieć postać `if (process.env.NEXT_RUNTIME === "nodejs") { await import(...) }` —
 * tylko taki kształt Next wycina statycznie z bundla Edge (wczesny `return` nie wystarcza,
 * wtedy webpack próbuje spakować node:crypto i build się wywraca).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startControlTick } = await import("./instrumentation-node");
    startControlTick();
  }
}
