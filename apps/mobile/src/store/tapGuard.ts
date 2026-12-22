export const TAP_GUARD_MS = 400;

/** Çift dokunuşta ikinci kaydı engeller: son kabul edilen dokunuştan `ms` geçmeden false döner. */
export function createTapGuard(ms = TAP_GUARD_MS): (now?: number) => boolean {
  let last = -Infinity;
  return (now = Date.now()) => {
    const elapsed = now - last;
    if (elapsed >= 0 && elapsed < ms) return false;
    last = now;
    return true;
  };
}
