// Antes do React pintar, aplica o tema salvo/sistema para evitar flash. Fica
// fora do HTML para a CSP de release poder usar script-src 'self' sem inline.
(function () {
  try {
    var stored = localStorage.getItem('vaultbase:theme');
    var theme =
      stored === 'light' || stored === 'dark'
        ? stored
        : window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches
          ? 'light'
          : 'dark';
    document.documentElement.dataset.theme = theme;
  } catch (error) {
    document.documentElement.dataset.theme = 'dark';
  }
})();
