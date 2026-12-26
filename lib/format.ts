export function formatPrice(price: number): string {
  return `${price.toFixed(1)}c`;
}

export function formatDistance(km: number): string {
  return `${km.toFixed(1)} km`;
}

export function formatSavings(amount: number): string {
  if (Math.abs(amount) < 0.005) return "$0.00";
  const sign = amount > 0 ? "-" : "+";
  return `${sign}$${Math.abs(amount).toFixed(2)}`;
}

export function formatTankCost(price: number, tankSize: number): string {
  return ((price / 100) * tankSize).toLocaleString("en-AU", {
    style: "currency",
    currency: "AUD",
  });
}
