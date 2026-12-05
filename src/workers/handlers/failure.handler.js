
export async function alwaysFail(payload) {
  throw new Error(
    payload?.message || "Intentional failure for retry testing",
  );
}
