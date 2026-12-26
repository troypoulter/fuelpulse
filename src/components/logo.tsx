import { ActivitySquare } from "lucide-react";
import { Link } from "@tanstack/react-router";

export const Logo = () => {
  return (
    <Link to="/">
      <div className="flex flex-row items-center gap-x-1 hover:opacity-75 transition-opacity">
        <ActivitySquare size={28} color="#007DFC" />
        <div className="font-semibold text-lg text-[#007DFC]">Fuel Pulse</div>
      </div>
    </Link>
  );
};
