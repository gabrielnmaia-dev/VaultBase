import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Com globals desligado no Vitest, o cleanup automático do Testing Library não roda.
afterEach(() => {
  cleanup();
});
