
export async function longRunningTest(payload, { signal } = {}) {
  await new Promise((resolve, reject) => {
    if (signal?.aborted) {
      return reject(new Error("Handler aborted"));
    }

    const timer = setTimeout(resolve, 45000);

    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new Error("Handler aborted"));
      },
      { once: true },
    );
  });

  return {
    success: true,
    message: "Long-running job completed successfully",
  };
}
