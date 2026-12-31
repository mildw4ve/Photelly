import iconMarkup from '../../build/icon-source.svg?raw';

interface BrandLogoProps {
  size?: number;
  className?: string;
}

/**
 * Photelly brand mark rendered from the same vector source as the Windows icon, so it stays
 * crisp at 24 px in the title bar, 46 px on onboarding and 256 px in the About dialog.
 */
export function BrandLogo({ size = 28, className = '' }: BrandLogoProps) {
  return (
    <span
      className={`brand-logo ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: iconMarkup }}
    />
  );
}
