import { isOutsideCoverage, stateFromLatLng } from "./states";

export function isOutsideNsw(lat: number, lng: number): boolean {
  return lat < -37.505 || lat > -28.157 || lng < 140.999 || lng > 153.552;
}

export { isOutsideCoverage, stateFromLatLng };
