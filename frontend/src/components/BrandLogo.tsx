import brandIcon from '../assets/vaultbase-icon.svg';

type BrandLogoSize = 'sm' | 'lg';

interface BrandLogoProps {
  className?: string;
  size?: BrandLogoSize;
}

const SIZES: Record<BrandLogoSize, { icon: string; gap: string; wordmark: string }> = {
  sm: { icon: 'h-7 w-7', gap: 'gap-2', wordmark: 'text-[15px]' },
  lg: { icon: 'h-12 w-12', gap: 'gap-3', wordmark: 'text-2xl' },
};

/**
 * Marca do VaultBase (icone + wordmark). O wordmark usa tokens de tema em vez
 * do SVG completo para continuar legivel nos temas escuro e claro.
 */
export function BrandLogo({ className = '', size = 'sm' }: BrandLogoProps) {
  const classes = SIZES[size];
  return (
    <span
      role="img"
      aria-label="VaultBase"
      className={`inline-flex items-center ${classes.gap} select-none ${className}`}
    >
      <img
        src={brandIcon}
        alt=""
        aria-hidden="true"
        className={`shrink-0 rounded-lg ${classes.icon}`}
      />
      <span
        aria-hidden="true"
        className={`font-extrabold tracking-tight text-fg ${classes.wordmark}`}
      >
        Vault<span className="font-normal text-accent">Base</span>
      </span>
    </span>
  );
}
