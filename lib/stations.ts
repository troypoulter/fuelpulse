import { getStationCount } from "@/lib/db/queries";

export async function getStationsCount() {
  return getStationCount();
}
