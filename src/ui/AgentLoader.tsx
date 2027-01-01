import { createEffect, onCleanup, onSettled } from 'solid-js';
import type { ResolvedTheme } from '../shared/types';
import {
  AgentLoaderController,
  kickLoaderScheduler,
  registerLoaderController,
  type AgentLoaderState,
} from './agent-loader-engine';

export type AgentLoaderSurface = 'amber' | 'ai-button' | 'button' | 'card' | 'canvas';

export interface AgentLoaderProps {
  state: AgentLoaderState;
  size?: number;
  surface?: AgentLoaderSurface;
  theme?: ResolvedTheme;
  /** Nudges the 64-unit square 1px down to align with the optical middle of lowercase text. */
  alignText?: boolean;
  class?: string;
}

function resolveSurfacePalette(
  surface: AgentLoaderSurface,
  theme: ResolvedTheme,
): { bg: string; ink: string; errorInk: string } {
  switch (surface) {
    case 'amber':
      return { bg: '#f59e0b', ink: '#09090b', errorInk: '#7f1d1d' };
    case 'ai-button':
      return theme === 'dark'
        ? { bg: '#18181b', ink: '#fde68a', errorInk: '#f87171' }
        : { bg: '#fffbeb', ink: '#92400e', errorInk: '#dc2626' };
    case 'button':
      return theme === 'dark'
        ? { bg: '#27272a', ink: '#f4f4f5', errorInk: '#f87171' }
        : { bg: '#f5f5f4', ink: '#1c1917', errorInk: '#dc2626' };
    case 'card':
      return theme === 'dark'
        ? { bg: '#18181b', ink: '#f4f4f5', errorInk: '#f87171' }
        : { bg: '#ffffff', ink: '#1c1917', errorInk: '#dc2626' };
    case 'canvas':
    default:
      return theme === 'dark'
        ? { bg: '#09090b', ink: '#f4f4f5', errorInk: '#f87171' }
        : { bg: '#fafaf9', ink: '#1c1917', errorInk: '#dc2626' };
  }
}

/**
 * Shared state-morphing Ripple curve canvas loader.
 * Driven by one module-level `requestAnimationFrame` loop across all visible instances,
 * using opaque surface-to-ink color mixes and full `prefers-reduced-motion` support.
 */
export function AgentLoader(props: AgentLoaderProps) {
  let canvasRef: HTMLCanvasElement | undefined;
  let controller: AgentLoaderController | null = null;

  const sizePx = () => props.size ?? 20;
  const palette = () => resolveSurfacePalette(props.surface ?? 'card', props.theme ?? 'dark');

  onSettled(() => {
    if (!canvasRef) return;
    const mq =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    const p = palette();
    const ctrl = new AgentLoaderController(
      canvasRef,
      props.state,
      p.bg,
      p.ink,
      p.errorInk,
      Boolean(mq?.matches),
    );
    controller = ctrl;

    const unregister = registerLoaderController(ctrl);

    const onReducedChange = (e: MediaQueryListEvent) => {
      ctrl.setReducedMotion(e.matches);
      kickLoaderScheduler();
    };
    mq?.addEventListener('change', onReducedChange);

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          ctrl.setVisible(entry.isIntersecting);
          if (entry.isIntersecting) kickLoaderScheduler();
        },
        { threshold: 0.01 },
      );
      observer.observe(canvasRef);
    }

    onCleanup(() => {
      observer?.disconnect();
      mq?.removeEventListener('change', onReducedChange);
      unregister();
      controller = null;
    });
  });

  createEffect(
    () => props.state,
    (nextState) => {
      if (!controller) return;
      controller.setState(nextState);
      kickLoaderScheduler();
    },
  );

  createEffect(
    () => [props.surface, props.theme] as const,
    () => {
      if (!controller) return;
      const p = palette();
      controller.setColors(p.bg, p.ink, p.errorInk);
    },
  );

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-size={String(sizePx())}
      style={{
        width: `${sizePx()}px`,
        height: `${sizePx()}px`,
      }}
      class={[
        'block shrink-0',
        props.alignText ? 'translate-y-[1px]' : '',
        props.class ?? '',
      ]}
    />
  );
}
