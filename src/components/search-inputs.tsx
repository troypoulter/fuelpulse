import { useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowUpDown,
  Fuel,
  Loader2,
  LocateFixed,
  Radius,
} from "lucide-react";
import { fuelTypes } from "@/lib/constants";

const DEFAULT_LAT = "-33.8930404";
const DEFAULT_LNG = "151.2765367";

export const SearchInputs = () => {
  const navigate = useNavigate({ from: "/search" });
  const search = useSearch({ from: "/search" });

  const [loading, setLoading] = useState(false);
  const [latitude, setLatitude] = useState<number | undefined>(search.lat);
  const [longitude, setLongitude] = useState<number | undefined>(search.long);
  const [fuelType, setFuelType] = useState(search.fuelType ?? "E10");
  const [sortBy, setSortBy] = useState(search.sortBy ?? "price");
  const [radius, setRadius] = useState([search.radius ?? 5]);
  const [tankSize, setTankSize] = useState([search.tankSize ?? 30]);

  const setGeolocationInURL = () => {
    setLoading(true);
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setLatitude(position.coords.latitude);
          setLongitude(position.coords.longitude);
          setLoading(false);
        },
        (error) => {
          console.log(error);
          setLatitude(Number(DEFAULT_LAT));
          setLongitude(Number(DEFAULT_LNG));
          setLoading(false);
        },
        {
          enableHighAccuracy: true,
          timeout: 5000,
          maximumAge: 0,
        },
      );
    } else {
      console.log("Geolocation is not supported by this browser.");
      setLatitude(Number(DEFAULT_LAT));
      setLongitude(Number(DEFAULT_LNG));
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!latitude || !longitude) {
      return;
    }

    void navigate({
      search: {
        lat: latitude,
        long: longitude,
        fuelType,
        sortBy,
        radius: radius[0] ?? 5,
        tankSize: tankSize[0] ?? 30,
      },
      replace: true,
    });
  }, [fuelType, radius, latitude, longitude, tankSize, sortBy, navigate]);

  useEffect(() => {
    if (search.lat !== undefined) {
      setLatitude(search.lat);
    }
    if (search.long !== undefined) {
      setLongitude(search.long);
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
    if (search.lat === undefined && search.long === undefined) {
      setGeolocationInURL();
    }
  }, [
    search.lat,
    search.long,
    search.fuelType,
    search.sortBy,
    search.radius,
    search.tankSize,
  ]);

  return (
    <div className="flex flex-row flex-wrap items-center justify-center gap-x-4 gap-y-2">
      <Button
        disabled={loading}
        variant="outline"
        onClick={() => setGeolocationInURL()}
      >
        {loading ? (
          <Loader2 className="mr-1 h-4 w-4 animate-spin" />
        ) : (
          <LocateFixed className="mr-1 h-4 w-4" />
        )}{" "}
        Use my location
      </Button>
      <Select value={fuelType} onValueChange={setFuelType}>
        <SelectTrigger className="w-[160px]">
          <SelectValue placeholder="Select a fuel type" />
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
      <div className="grid gap-1 items-baseline">
        <div className="flex items-center space-x-2">
          <ArrowUpDown className="h-4 w-4" />
          <Label htmlFor="sortBy">Sort By</Label>
        </div>
        <RadioGroup
          value={sortBy}
          onValueChange={setSortBy}
          defaultValue="price"
          className="grid-flow-col"
        >
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="price" id="price" />
            <Label htmlFor="price">Price</Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="distance" id="distance" />
            <Label htmlFor="distance">Distance</Label>
          </div>
        </RadioGroup>
      </div>
      <div className="grid gap-2 w-[160px]">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Radius className="h-4 w-4" />
            <Label htmlFor="radius">Radius (km)</Label>
          </div>
          <Input
            type="number"
            className="text-right tex-sm text-muted-foreground w-16 h-6"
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
      <div className="grid gap-2 w-[160px]">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Fuel className="h-4 w-4" />
            <Label htmlFor="tankSize">Tank Size (L)</Label>
          </div>
          <Input
            type="number"
            className="text-right tex-sm text-muted-foreground w-20 h-6"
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
  );
};
