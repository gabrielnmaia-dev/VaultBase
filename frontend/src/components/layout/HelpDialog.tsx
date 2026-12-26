import { Modal } from '../ui/Modal';

interface HelpDialogProps {
  onClose: () => void;
}

const TIPS: { keys: string; description: string }[] = [
  { keys: 'Ctrl/Cmd + K', description: 'Buscar notas pelo título ou conteúdo.' },
  {
    keys: 'Ctrl/Cmd + clique',
    description: 'Abrir uma nota ou database em uma nova aba (ou clique com o botão do meio).',
  },
  { keys: 'Arrastar aba', description: 'Reordenar as abas abertas.' },
  { keys: 'Botão do meio na aba', description: 'Fechar a aba clicada.' },
  { keys: 'Esc', description: 'Fechar menus, diálogos e a barra lateral no celular.' },
];

export function HelpDialog({ onClose }: HelpDialogProps) {
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Ajuda"
      description="Atalhos e gestos básicos do VaultBase."
      className="w-[min(92vw,520px)]"
    >
      <dl className="divide-y divide-border">
        {TIPS.map((tip) => (
          <div key={tip.keys} className="flex flex-col gap-1 py-2 sm:flex-row sm:gap-4">
            <dt className="w-48 shrink-0 font-mono text-xs text-fg">{tip.keys}</dt>
            <dd className="text-xs leading-relaxed text-muted">{tip.description}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}
