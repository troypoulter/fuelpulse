export function directionsUrl(lat: number, lng: number, label?: string): string {
  const destination = `${lat},${lng}`;
  const isApple =
    typeof navigator !== "undefined" &&
    /iPad|iPhone|iPod|Macintosh/.test(navigator.userAgent) &&
    "ontouchend" in document;

  if (isApple) {
    return `https://maps.apple.com/?daddr=${destination}&q=${encodeURIComponent(label ?? "Fuel station")}`;
  }

  return `https://www.google.com/maps/dir/?api=1&destination=${destination}`;
}
