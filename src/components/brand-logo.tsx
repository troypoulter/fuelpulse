import { brandLabel, brandLogoSrc, resolveBrandId } from "@/lib/brands";
import { cn } from "@/lib/utils";

export function BrandLogo({
  brand,
  name,
  size = 20,
  className,
}: {
  brand: string;
  name?: string;
  size?: number;
  className?: string;
}) {
  const id = resolveBrandId(brand, name);
  return (
    <span
      className={cn("fuel-brand-logo inline-flex shrink-0", className)}
      data-brand-logo={id}
      title={brandLabel(brand, name)}
      style={{ width: size, height: size }}
    >
      <img src={brandLogoSrc(brand, name)} alt="" draggable={false} />
    </span>
  );
}
