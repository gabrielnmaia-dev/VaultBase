import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useDebouncedValue } from './useDebouncedValue';

afterEach(() => {
  vi.useRealTimers();
});

describe('useDebouncedValue', () => {
  it('só atualiza o valor depois do atraso configurado', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(
      ({ value }) => useDebouncedValue(value, 250),
      {
        initialProps: { value: '' },
      },
    );

    rerender({ value: 'obs' });
    expect(result.current).toBe('');

    act(() => {
      vi.advanceTimersByTime(249);
    });
    expect(result.current).toBe('');

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe('obs');
  });

  it('cancela o timer anterior quando o valor muda rápido', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(
      ({ value }) => useDebouncedValue(value, 250),
      {
        initialProps: { value: '' },
      },
    );

    rerender({ value: 'o' });
    act(() => {
      vi.advanceTimersByTime(150);
    });
    rerender({ value: 'ob' });
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(result.current).toBe('');

    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(result.current).toBe('ob');
  });
});
