import { brandLabel, brandLogoMarkup, resolveBrandId } from "@/lib/brands";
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
      className={cn("fuel-brand-logo inline-flex shrink-0 overflow-hidden rounded-md", className)}
      data-brand-logo={id}
      title={brandLabel(brand, name)}
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: brandLogoMarkup(brand, name) }}
    />
  );
}
