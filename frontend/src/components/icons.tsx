import {
  ArrowLeft,
  CircleHelp,
  Database,
  FileText,
  Menu,
  Network,
  Plus,
  RefreshCw,
  Search,
  TriangleAlert,
  X,
  type LucideIcon,
  type LucideProps,
} from 'lucide-react';

type IconProps = LucideProps;

/**
 * Envolve um ícone do lucide-react com o padrão do VaultBase: 16 px, traço
 * fino (1.75) e decorativo para leitores de tela (a menos que tenha rótulo).
 * Os nomes antigos continuam exportados para não quebrar imports existentes.
 */
function icon(Icon: LucideIcon) {
  return function VaultBaseIcon({ size = 16, strokeWidth = 1.75, ...props }: IconProps) {
    const labelled = props['aria-label'] !== undefined;
    return (
      <Icon
        size={size}
        strokeWidth={strokeWidth}
        aria-hidden={labelled ? undefined : true}
        {...props}
      />
    );
  };
}

export const MenuIcon = icon(Menu);
export const CloseIcon = icon(X);
export const SearchIcon = icon(Search);
export const RefreshIcon = icon(RefreshCw);
export const GraphIcon = icon(Network);
export const NoteIcon = icon(FileText);
export const WarningIcon = icon(TriangleAlert);
export const ArrowLeftIcon = icon(ArrowLeft);
export const DatabaseIcon = icon(Database);
export const PlusIcon = icon(Plus);
export const HelpIcon = icon(CircleHelp);
