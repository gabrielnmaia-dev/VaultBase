import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Database, FileText, Folder, HardDrive, RefreshCw, Link2, Tags, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { clearIndex, getIndexStatus, rebuildIndex } from '../../api/client';
import { getApiErrorMessage } from '../../api/errors';
import { navigateToSettings } from '../../app/router';
import { useLayout } from '../../app/useLayout';
import { useSettings } from '../../app/useSettings';
import { useTheme } from '../../app/useTheme';
import { Button } from '../../components/ui/Button';
import { Kbd } from '../../components/ui/Kbd';
import { useToast } from '../../components/ui/useToast';
import { ThemeSelect } from '../../components/ThemeSelect';
import {
  ACCENT_PRESETS,
  EDITOR_FONTS,
  UI_FONTS,
  type AccentPreset,
  type Density,
  type EditorFont,
  type UiFont,
} from '../../settings/settings';
import {
  resolveSettingsSection,
  SETTINGS_SECTIONS,
} from '../../settings/sections';

interface SettingsPageProps {
  section?: string;
}

function Card({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-panel p-4">
      <h3 className="text-[13px] font-semibold text-fg">{title}</h3>
      {description ? (
        <p className="mt-1 text-xs leading-relaxed text-muted">{description}</p>
      ) : null}
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5">
      <div className="min-w-0 max-w-sm">
        <span className="block text-xs font-medium text-fg">{label}</span>
        {hint ? <span className="mt-0.5 block text-[11px] leading-relaxed text-muted">{hint}</span> : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

const inputClass =
  'h-8 rounded-md border border-border bg-surface px-2 text-xs text-fg outline-none transition-colors hover:border-border-strong focus-visible:border-accent';

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 shrink-0 rounded-full border transition-colors ${
        checked ? 'border-accent bg-accent' : 'border-border-strong bg-surface'
      }`}
    >
      <span
        aria-hidden="true"
        className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-surface transition-transform ${
          checked ? 'translate-x-[18px] bg-accent-fg' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

export function SettingsPage({ section }: SettingsPageProps) {
  const active = resolveSettingsSection(section);
  const activeSection = SETTINGS_SECTIONS.find((item) => item.id === active);
  const { settings, updateSettings, resetSettings } = useSettings();
  const { theme, resolvedTheme } = useTheme();
  const { layout, updateLayout } = useLayout();
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [confirmingClear, setConfirmingClear] = useState(false);

  const indexStatus = useQuery({
    queryKey: ['index-status'],
    queryFn: getIndexStatus,
    enabled: active === 'vault',
    retry: false,
  });

  const reindex = useMutation({
    mutationFn: rebuildIndex,
    onSuccess: async () => {
      await invalidateVault();
      notify('Índice reconstruído.', 'success');
    },
    onError: (error) => notify(getApiErrorMessage(error, 'Não foi possível reindexar.'), 'error'),
  });

  const clear = useMutation({
    mutationFn: clearIndex,
    onSuccess: async () => {
      setConfirmingClear(false);
      await invalidateVault();
      notify('Índice limpo e reconstruído a partir da vault.', 'success');
    },
    onError: (error) => {
      setConfirmingClear(false);
      notify(getApiErrorMessage(error, 'Não foi possível limpar o índice.'), 'error');
    },
  });

  async function invalidateVault() {
    await queryClient.invalidateQueries({ queryKey: ['index-status'] });
    await queryClient.invalidateQueries({ queryKey: ['notes'] });
    await queryClient.invalidateQueries({ queryKey: ['tags'] });
    await queryClient.invalidateQueries({ queryKey: ['graph'] });
    await queryClient.invalidateQueries({ queryKey: ['databases'] });
  }

  const accentColor =
    settings.accent === 'custom'
      ? settings.customAccent
      : ACCENT_PRESETS.find((item) => item.id === settings.accent)?.color;

  return (
    <div className="mx-auto flex min-h-full w-full max-w-5xl flex-col gap-6 px-6 py-8 md:flex-row md:gap-10">
      <div className="w-full shrink-0 md:w-48">
        <h1 className="px-2 text-lg font-semibold tracking-tight text-fg">Configurações</h1>
        <nav aria-label="Seções de configurações" className="mt-3">
          <ul className="space-y-0.5">
            {SETTINGS_SECTIONS.map((item) => {
              const selected = item.id === active;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-current={selected ? 'page' : undefined}
                    onClick={() => navigateToSettings(item.id)}
                    className={`w-full rounded-md px-2 py-1.5 text-left text-[13px] transition-colors ${
                      selected
                        ? 'bg-active text-fg'
                        : 'text-muted hover:bg-hover hover:text-fg'
                    }`}
                  >
                    {item.label}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      <section className="min-w-0 flex-1 space-y-4" aria-label={activeSection?.label}>
        <div>
          <h2 className="text-base font-semibold text-fg">{activeSection?.label}</h2>
          <p className="mt-0.5 text-xs text-muted">
            Preferências locais deste dispositivo (fora da vault), aplicadas na hora.
          </p>
        </div>
        {renderSection()}
      </section>
    </div>
  );

  function renderSection() {
    if (active === 'appearance') {
      return (
        <>
          <Card title="Tema" description="Modo de cor da interface. O Hack The Box reproduz o tema do VS Code (paleta azul-escura com destaque verde-limão).">
            <Field label="Tema da interface">
              <ThemeSelect />
            </Field>
            <Field label="Cor de destaque" hint="Aplicada a botões, foco, abas e links.">
              <span className="flex items-center gap-2">
                {accentColor ? (
                  <span
                    aria-hidden="true"
                    className="h-5 w-5 rounded-full border border-border-strong"
                    style={{ background: accentColor }}
                  />
                ) : null}
                <select
                  aria-label="Cor de destaque"
                  value={settings.accent}
                  onChange={(event) =>
                    updateSettings({ accent: event.target.value as AccentPreset })
                  }
                  className={inputClass}
                >
                  {ACCENT_PRESETS.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
                {settings.accent === 'custom' ? (
                  <input
                    type="color"
                    aria-label="Cor personalizada"
                    value={settings.customAccent}
                    onChange={(event) => updateSettings({ customAccent: event.target.value })}
                    className="h-8 w-9 cursor-pointer rounded border border-border bg-surface p-0.5"
                  />
                ) : null}
              </span>
            </Field>
            <Field label="Fonte da interface">
              <select
                aria-label="Fonte da interface"
                value={settings.uiFont}
                onChange={(event) => updateSettings({ uiFont: event.target.value as UiFont })}
                className={inputClass}
              >
                {UI_FONTS.map((font) => (
                  <option key={font.id} value={font.id}>
                    {font.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Largura da página" hint="Largura padrão de leitura ou ocupando toda a área.">
              <select
                aria-label="Largura da página"
                value={layout.pageWidth}
                onChange={(event) =>
                  updateLayout({ pageWidth: event.target.value as 'default' | 'full' })
                }
                className={inputClass}
              >
                <option value="default">Padrão</option>
                <option value="full">Total</option>
              </select>
            </Field>
            <Field label="Densidade" hint="Espaçamento vertical do conteúdo.">
              <select
                aria-label="Densidade"
                value={settings.density}
                onChange={(event) => updateSettings({ density: event.target.value as Density })}
                className={inputClass}
              >
                <option value="compact">Compacta</option>
                <option value="normal">Normal</option>
                <option value="comfortable">Confortável</option>
              </select>
            </Field>
          </Card>
          <div className="flex justify-end">
            <Button variant="ghost" onClick={resetSettings}>
              Restaurar padrões
            </Button>
          </div>
        </>
      );
    }

    if (active === 'editor') {
      return (
        <Card title="Editor" description="Aparência e comportamento do editor de notas.">
          <Field label="Fonte do editor">
            <select
              aria-label="Fonte do editor"
              value={settings.editorFont}
              onChange={(event) =>
                updateSettings({ editorFont: event.target.value as EditorFont })
              }
              className={inputClass}
            >
              {EDITOR_FONTS.map((font) => (
                <option key={font.id} value={font.id}>
                  {font.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Tamanho da fonte" hint={`${settings.editorFontSize}px`}>
            <input
              type="range"
              aria-label="Tamanho da fonte do editor"
              min={13}
              max={24}
              step={1}
              value={settings.editorFontSize}
              onChange={(event) =>
                updateSettings({ editorFontSize: Number(event.target.value) })
              }
              className="w-40 accent-accent"
            />
          </Field>
          <Field label="Altura da linha" hint={settings.editorLineHeight.toFixed(2)}>
            <input
              type="range"
              aria-label="Altura da linha"
              min={1.3}
              max={2.2}
              step={0.05}
              value={settings.editorLineHeight}
              onChange={(event) =>
                updateSettings({ editorLineHeight: Number(event.target.value) })
              }
              className="w-40 accent-accent"
            />
          </Field>
          <Field label="Atraso do salvamento automático" hint={`${settings.autosaveDelayMs} ms depois de parar de digitar`}>
            <input
              type="number"
              aria-label="Atraso do salvamento automático em milissegundos"
              min={250}
              max={5000}
              step={50}
              value={settings.autosaveDelayMs}
              onChange={(event) =>
                updateSettings({ autosaveDelayMs: Number(event.target.value) || 900 })
              }
              className={`${inputClass} w-24 tabular-nums`}
            />
          </Field>
          <Field label="Quebra automática de linha">
            <Toggle
              label="Quebra automática de linha"
              checked={settings.wordWrap}
              onChange={(wordWrap) => updateSettings({ wordWrap })}
            />
          </Field>
          <Field label="Corretor ortográfico">
            <Toggle
              label="Corretor ortográfico"
              checked={settings.spellcheck}
              onChange={(spellcheck) => updateSettings({ spellcheck })}
            />
          </Field>
        </Card>
      );
    }

    if (active === 'files') {
      return (
        <>
          <Card title="Arquivos e links" description="Como a vault trata renomeações e a lixeira.">
            <Field
              label="Atualizar wikilinks ao renomear ou mover"
              hint="A pré-visualização (dry-run) mostra as notas afetadas antes de confirmar."
            >
              <Toggle
                label="Atualizar wikilinks ao renomear ou mover"
                checked={settings.updateLinksOnRename}
                onChange={(updateLinksOnRename) => updateSettings({ updateLinksOnRename })}
              />
            </Field>
            <Field
              label="Lixeira"
              hint="Notas excluídas vão para .trash/ dentro da vault e saem do índice; nada é apagado de vez."
            >
              <span className="text-xs text-muted">.trash/</span>
            </Field>
          </Card>
        </>
      );
    }

    if (active === 'graph') {
      return (
        <Card title="Grafo" description="Padrões ao abrir o grafo global como aba.">
          <Field label="Mostrar rótulos dos nós" hint="Também pode ser alternado no painel flutuante do grafo.">
            <Toggle
              label="Mostrar rótulos dos nós"
              checked={settings.graphShowLabels}
              onChange={(graphShowLabels) => updateSettings({ graphShowLabels })}
            />
          </Field>
          <Field label="Painel de controles" hint="Filtros, Grupos, Tela e Forças começam recolhidos por padrão.">
            <span className="text-xs text-muted">Recolhido</span>
          </Field>
        </Card>
      );
    }

    if (active === 'vault') {
      const status = indexStatus.data;
      return (
        <>
          <Card title="Status do índice" description="Resumo do índice SQLite derivado da vault.">
            {indexStatus.isPending ? (
              <p role="status" className="text-xs text-muted">Carregando status…</p>
            ) : indexStatus.isError ? (
              <div role="alert" className="text-xs text-danger">
                {getApiErrorMessage(indexStatus.error, 'Não foi possível consultar o índice.')}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  <HardDrive size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span className="break-all font-mono">{status?.vault_path}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {[
                    { label: 'Notas', value: status?.note_count ?? 0, icon: <FileText size={14} strokeWidth={1.75} aria-hidden="true" /> },
                    { label: 'Pastas', value: status?.folder_count ?? 0, icon: <Folder size={14} strokeWidth={1.75} aria-hidden="true" /> },
                    { label: 'Databases', value: status?.database_count ?? 0, icon: <Database size={14} strokeWidth={1.75} aria-hidden="true" /> },
                    { label: 'Tags', value: status?.tag_count ?? 0, icon: <Tags size={14} strokeWidth={1.75} aria-hidden="true" /> },
                    { label: 'Links', value: status?.link_count ?? 0, icon: <Link2 size={14} strokeWidth={1.75} aria-hidden="true" /> },
                  ].map((item) => (
                    <div key={item.label} className="rounded-md border border-border bg-surface px-2.5 py-2">
                      <div className="flex items-center gap-1.5 text-[11px] text-subtle">
                        {item.icon}
                        {item.label}
                      </div>
                      <div className="mt-0.5 text-base font-semibold tabular-nums text-fg">
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-muted">
                  Última reconstrução:{' '}
                  {status?.last_rebuild_at
                    ? new Date(status.last_rebuild_at * 1000).toLocaleString('pt-BR')
                    : 'ainda não registrada'}
                  {status ? ` · ${status.last_rebuild_ok ? 'ok' : 'com erro'}` : ''}
                </p>
              </>
            )}
          </Card>
          <Card title="Manutenção" description="Operações seguras: a vault em disco é sempre a fonte da verdade.">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                disabled={reindex.isPending}
                onClick={() => reindex.mutate()}
                icon={<RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />}
              >
                {reindex.isPending ? 'Reindexando…' : 'Reindexar vault'}
              </Button>
              {confirmingClear ? (
                <>
                  <span className="text-xs text-muted">Limpar o índice e reconstruir do disco?</span>
                  <Button
                    variant="danger"
                    disabled={clear.isPending}
                    onClick={() => clear.mutate()}
                    icon={<Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />}
                  >
                    {clear.isPending ? 'Limpando…' : 'Confirmar limpeza'}
                  </Button>
                  <Button variant="ghost" onClick={() => setConfirmingClear(false)}>
                    Cancelar
                  </Button>
                </>
              ) : (
                <Button
                  variant="danger"
                  onClick={() => setConfirmingClear(true)}
                  icon={<Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />}
                >
                  Limpar índice
                </Button>
              )}
            </div>
          </Card>
        </>
      );
    }

    if (active === 'shortcuts') {
      const shortcuts: { keys: string[]; action: string }[] = [
        { keys: ['Ctrl/Cmd', 'K'], action: 'Busca rápida de notas' },
        { keys: ['Ctrl/Cmd', 'O'], action: 'Abrir nota pelo caminho' },
        { keys: ['Ctrl/Cmd', 'P'], action: 'Paleta de comandos' },
        { keys: ['Ctrl/Cmd', 'N'], action: 'Nova nota' },
        { keys: ['Ctrl/Cmd', ','], action: 'Configurações' },
        { keys: ['Ctrl/Cmd', 'S'], action: 'Salvar agora (autosave já ativo)' },
        { keys: ['Ctrl/Cmd', 'clique'], action: 'Abrir nota em nova aba' },
        { keys: ['F2'], action: 'Renomear ou mover nota na árvore' },
        { keys: ['Delete'], action: 'Mover nota para a lixeira (com confirmação)' },
        { keys: ['Enter'], action: 'Abrir nota ou alternar pasta na árvore' },
        { keys: ['↑', '↓', '←', '→'], action: 'Navegar pela árvore de arquivos' },
      ];
      return (
        <Card title="Atalhos de teclado" description="Funcionam no navegador com Ctrl e no desktop com Cmd no macOS.">
          <ul className="divide-y divide-border">
            {shortcuts.map((item) => (
              <li key={item.action + item.keys.join('+')} className="flex items-center justify-between gap-4 py-2 text-xs">
                <span className="text-fg">{item.action}</span>
                <span className="flex shrink-0 items-center gap-1">
                  {item.keys.map((key) => (
                    <Kbd key={key}>{key}</Kbd>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      );
    }

    if (active === 'about') {
      return (
        <Card title="Sobre o VaultBase" description="Notas em Markdown com databases, grafo e links [[wikilink]] — tudo local.">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-xs">
            <dt className="text-subtle">Versão</dt>
            <dd className="text-fg">0.1.0</dd>
            <dt className="text-subtle">Tema</dt>
            <dd className="text-fg">
              {theme} ({resolvedTheme})
            </dd>
            <dt className="text-subtle">Armazenamento</dt>
            <dd className="text-fg">Vault local em Markdown; índice SQLite local; preferências no dispositivo.</dd>
            <dt className="text-subtle">Privacidade</dt>
            <dd className="text-fg">Sem telemetria, sem CDN e sem chamadas externas.</dd>
          </dl>
        </Card>
      );
    }

    return (
      <Card title="Geral" description="Resumo do ambiente de uso.">
        <p className="text-xs leading-relaxed text-muted">
          O VaultBase abre sem aba obrigatória: use a barra lateral para abrir notas,
          buscar, consultar databases ou a paleta de comandos (Ctrl/Cmd+P). O painel
          direito fica fechado por padrão e mostra backlinks, grafo local, propriedades
          e sumário da nota ativa.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => navigateToSettings('appearance')}>Abrir Aparência</Button>
          <Button onClick={() => navigateToSettings('vault')}>Abrir Vault</Button>
        </div>
      </Card>
    );
  }
}
