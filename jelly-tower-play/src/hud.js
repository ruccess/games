/** Play-screen HUD rules. Purchases and ads stay on the pre-round and game-over screens. */

export function hudBombTap(bombs) {
  if (bombs > 0) return { event: "button_press", arm: true };
  return { event: "button_denied", arm: false };
}

export function purchaseAllowed(screen) {
  return screen === "prep" || screen === "over";
}
