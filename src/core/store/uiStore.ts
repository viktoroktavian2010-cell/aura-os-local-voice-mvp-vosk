import { create } from 'zustand';
import type { AuraPhase } from '../events/eventTypes';
import { eventBus } from '../events/eventBus';

export type ScreenId = 'dashboard' | 'day-center' | 'household' | 'health' | 'finance' | 'analytics' | 'voice-assistant' | 'shopping' | 'goals' | 'settings';
export type ModalId = 'finance-entry' | null;

interface UiState {
  activeScreen: ScreenId;
  sidebarCollapsed: boolean;
  moreMenuOpen: boolean;
  modal: ModalId;
  isListening: boolean;
  isLocked: boolean;
  auraPhase: AuraPhase;
  navigate: (screen: ScreenId) => void;
  toggleSidebar: () => void;
  toggleMoreMenu: () => void;
  setModal: (modal: ModalId) => void;
  setListening: (isListening: boolean) => void;
  setAuraPhase: (phase: AuraPhase) => void;
  setLocked: (isLocked: boolean) => void;
}

export const useUiStore = create<UiState>((set) => ({
  activeScreen: 'dashboard',
  sidebarCollapsed: false,
  moreMenuOpen: false,
  modal: null,
  isListening: false,
  isLocked: false,
  auraPhase: 'Idle',
  navigate: (activeScreen) => set({ activeScreen, moreMenuOpen: false }),
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  toggleMoreMenu: () => set((state) => ({ moreMenuOpen: !state.moreMenuOpen })),
  setModal: (modal) => set({ modal }),
  setListening: (isListening) => set({ isListening }),
  setAuraPhase: (auraPhase) => {
    set({ auraPhase });
    eventBus.emit('AURA_STATE_CHANGED', { phase: auraPhase });
  },
  setLocked: (isLocked) => set({ isLocked })
}));
