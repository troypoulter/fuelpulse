import { useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ChevronDown, Fuel, Loader2, LocateFixed, Radius } from "lucide-react";
import { fuelTypes } from "@/lib/constants";
import { SuburbSearch } from "@/src/components/suburb-search";
import { DEFAULT_SEARCH_FILTERS } from "@/lib/search-defaults";
import { cn } from "@/lib/utils";

export const SearchInputs = () => {
  const navigate = useNavigate({ from: "/search" });
  const search = useSearch({ from: "/search" });

  const [loading, setLoading] = useState(false);
  const [latitude, setLatitude] = useState<number | undefined>(search.lat);
  const [longitude, setLongitude] = useState<number | undefined>(search.long);
  const [location, setLocation] = useState(search.location ?? "");
  const [fuelType, setFuelType] = useState(
    search.fuelType ?? DEFAULT_SEARCH_FILTERS.fuelType,
  );
  const [sortBy, setSortBy] = useState(
    search.sortBy ?? DEFAULT_SEARCH_FILTERS.sortBy,
  );
  const [radius, setRadius] = useState([
    search.radius ?? DEFAULT_SEARCH_FILTERS.radius,
  ]);
  const [tankSize, setTankSize] = useState([
    search.tankSize ?? DEFAULT_SEARCH_FILTERS.tankSize,
  ]);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const applyLocation = (
    lat: number,
    lng: number,
    nextLocation?: string,
  ) => {
    setLatitude(lat);
    setLongitude(lng);
    setLocation(nextLocation ?? "");
  };

  const setGeolocationInURL = () => {
    setLoading(true);
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          applyLocation(
            position.coords.latitude,
            position.coords.longitude,
            "Near you",
          );
          setLoading(false);
        },
        () => {
          setLoading(false);
        },
        {
          enableHighAccuracy: true,
          timeout: 5000,
          maximumAge: 0,
        },
      );
    } else {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (latitude === undefined || longitude === undefined) {
      return;
    }

    void navigate({
      search: {
        lat: latitude,
        long: longitude,
        location: location || undefined,
        fuelType,
        sortBy,
        radius: radius[0] ?? DEFAULT_SEARCH_FILTERS.radius,
        tankSize: tankSize[0] ?? DEFAULT_SEARCH_FILTERS.tankSize,
      },
      replace: true,
    });
  }, [
    fuelType,
    radius,
    latitude,
    longitude,
    tankSize,
    sortBy,
    location,
    navigate,
  ]);

  useEffect(() => {
    if (search.lat !== undefined) {
      setLatitude(search.lat);
    }
    if (search.long !== undefined) {
      setLongitude(search.long);
    }
    if (search.location !== undefined) {
      setLocation(search.location);
    }
    if (search.fuelType) {
      setFuelType(search.fuelType);
    }
    if (search.sortBy) {
      setSortBy(search.sortBy);
    }
    if (search.radius !== undefined) {
      setRadius([search.radius]);
    }
    if (search.tankSize !== undefined) {
      setTankSize([search.tankSize]);
    }
  }, [
    search.lat,
    search.long,
    search.location,
    search.fuelType,
    search.sortBy,
    search.radius,
    search.tankSize,
  ]);

  return (
    <div className="rounded-2xl border bg-white p-3 shadow-sm sm:p-4">
      <div className="flex flex-col gap-3">
        <div className="flex flex-row gap-2">
          <SuburbSearch
            defaultValue={location === "Near you" ? "" : location}
            onSelect={(match) =>
              applyLocation(match.lat, match.lng, match.label)
            }
          />
          <Button
            disabled={loading}
            variant="outline"
            className="h-12 shrink-0 rounded-xl px-3"
            onClick={() => setGeolocationInURL()}
            aria-label="Use my location"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin sm:mr-1" />
            ) : (
              <LocateFixed className="h-4 w-4 sm:mr-1" />
            )}
            <span className="hidden sm:inline">Use my location</span>
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <Select value={fuelType} onValueChange={setFuelType}>
            <SelectTrigger className="h-11 rounded-xl">
              <SelectValue placeholder="Fuel type" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>Fuel Types</SelectLabel>
                {fuelTypes.map((type) => (
                  <SelectItem key={type.code} value={type.code}>
                    {type.name} ({type.code})
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Select value={sortBy} onValueChange={setSortBy}>
            <SelectTrigger className="h-11 rounded-xl">
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="price">Sort by price</SelectItem>
              <SelectItem value="distance">Sort by distance</SelectItem>
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            className="col-span-2 h-11 rounded-xl sm:col-span-1"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            Radius & tank
            <ChevronDown
              className={cn(
                "ml-1 h-4 w-4 transition-transform",
                filtersOpen && "rotate-180",
              )}
            />
          </Button>
        </div>

        {filtersOpen ? (
          <div className="grid gap-4 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Radius className="h-4 w-4" />
                  <Label htmlFor="radius">Radius (km)</Label>
                </div>
                <Input
                  id="radius"
                  type="number"
                  className="h-8 w-16 text-right"
                  value={radius[0]}
                  onChange={(e) => setRadius([Number(e.target.value)])}
                />
              </div>
              <Slider
                value={radius}
                onValueChange={setRadius}
                max={50}
                min={2}
                step={2}
                aria-label="radius"
              />
            </div>
            <div className="grid gap-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Fuel className="h-4 w-4" />
                  <Label htmlFor="tankSize">Tank Size (L)</Label>
                </div>
                <Input
                  id="tankSize"
                  type="number"
                  className="h-8 w-20 text-right"
                  value={tankSize[0]}
                  onChange={(e) => setTankSize([Number(e.target.value)])}
                />
              </div>
              <Slider
                value={tankSize}
                onValueChange={setTankSize}
                max={200}
                min={10}
                step={5}
                aria-label="tankSize"
              />
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
