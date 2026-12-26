import { navigateToSettings } from '../../app/router';
import { ThemeSelect } from '../../components/ThemeSelect';
import {
  resolveSettingsSection,
  SETTINGS_SECTIONS,
} from '../../settings/sections';

interface SettingsPageProps {
  section?: string;
}

/**
 * Página de Configurações. Nesta etapa (shell) entrega a navegação por seções e
 * o controle de tema; as demais seções e a persistência versionada completa
 * entram na etapa 2 do plano.
 */
export function SettingsPage({ section }: SettingsPageProps) {
  const active = resolveSettingsSection(section);
  const activeSection = SETTINGS_SECTIONS.find((item) => item.id === active);

  return (
    <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col gap-6 px-6 py-8 md:flex-row md:gap-10">
      <div className="w-full shrink-0 md:w-48">
        <h1 className="px-2 text-lg font-semibold tracking-tight text-fg">
          Configurações
        </h1>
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

      <section className="min-w-0 flex-1" aria-label={activeSection?.label}>
        <h2 className="text-base font-semibold text-fg">{activeSection?.label}</h2>
        {active === 'appearance' ? (
          <div className="mt-4 max-w-md rounded-md border border-border bg-panel p-4">
            <label
              htmlFor="settings-theme"
              className="mb-2 block text-[13px] font-medium text-fg"
            >
              Tema
            </label>
            <ThemeSelect />
            <p className="mt-2 text-xs leading-relaxed text-muted">
              Escuro, Claro ou Sistema. A cor de destaque e os demais ajustes de
              aparência entram na etapa de Configurações.
            </p>
          </div>
        ) : (
          <p className="mt-3 max-w-md text-[13px] leading-relaxed text-muted">
            Esta seção será preenchida na próxima etapa do redesign (persistência
            versionada e Configurações).
          </p>
        )}
      </section>
    </div>
  );
}
