import { informedSourcesAdapter, informedSourcesSaAdapter } from "./informedSources";
import { nswTasAdapter } from "./nswTas";
import { vicAdapter } from "./vic";
import { waAdapter } from "./wa";
import type { FuelAdapter } from "../types";

export const fuelAdapters: FuelAdapter[] = [
  nswTasAdapter,
  waAdapter,
  vicAdapter,
  informedSourcesAdapter,
  informedSourcesSaAdapter,
];

export function enabledAdapters(): FuelAdapter[] {
  return fuelAdapters.filter((adapter) => adapter.enabled());
}
