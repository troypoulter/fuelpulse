import { ActivitySquare } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { appSearch } from "@/lib/url-state";

export const Logo = () => {
  return (
    <Link to="/" search={appSearch()}>
      <div className="flex flex-row items-center gap-x-1 hover:opacity-75 transition-opacity">
        <ActivitySquare size={22} className="text-foreground" />
        <div className="text-[15px] font-medium tracking-tight">Fuel Pulse</div>
      </div>
    </Link>
  );
};
