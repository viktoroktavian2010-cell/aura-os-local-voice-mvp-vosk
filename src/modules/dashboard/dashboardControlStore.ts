import { create } from 'zustand';
import type { DashboardVoiceAction, DashboardWidgetId } from '../../core/events/eventTypes';

export type DashboardSummaryDays = 7 | 30;

interface DashboardControlState {
  /** Detailed weather overlay currently shown on the dashboard. */
  isExpanded: boolean;
  /** Day-summary focus/expanded state controlled by voice without changing the layout. */
  isDaySummaryOpen: boolean;
  /** Quick-action menu shown in the dashboard dock. */
  isMoreOpen: boolean;
  /** Period used to calculate the dashboard activity card. */
  summaryDays: DashboardSummaryDays;
  /** Tile Aura most recently focused or highlighted. */
  focusedWidget: DashboardWidgetId | null;
  /** Bumped for repeated focus requests targeting the same tile. */
  focusRevision: number;
  /** Last spoken command result, announced on the dashboard. */
  voiceStatus: string;
  toggleExpanded: () => void;
  setExpanded: (isExpanded: boolean) => void;
  toggleMoreOpen: () => void;
  setMoreOpen: (isMoreOpen: boolean) => void;
  applyVoiceAction: (action: DashboardVoiceAction, message: string) => void;
  clearVoiceStatus: () => void;
}

export const useDashboardControlStore = create<DashboardControlState>((set) => ({
  isExpanded: false,
  isDaySummaryOpen: false,
  isMoreOpen: false,
  summaryDays: 7,
  focusedWidget: null,
  focusRevision: 0,
  voiceStatus: '',
  toggleExpanded: () => set((state) => ({ isExpanded: !state.isExpanded })),
  setExpanded: (isExpanded) => set({ isExpanded }),
  toggleMoreOpen: () => set((state) => ({ isMoreOpen: !state.isMoreOpen })),
  setMoreOpen: (isMoreOpen) => set({ isMoreOpen }),
  applyVoiceAction: (action, message) => set((state) => {
    const common = { voiceStatus: message, focusRevision: state.focusRevision + 1 };
    switch (action.type) {
      case 'weather.open':
        return { ...common, isExpanded: true, isDaySummaryOpen: false, isMoreOpen: false, focusedWidget: 'weather' };
      case 'weather.close':
        return { ...common, isExpanded: false, focusedWidget: state.focusedWidget === 'weather' ? null : state.focusedWidget };
      case 'summary.open':
        return { ...common, isDaySummaryOpen: true, isExpanded: false, isMoreOpen: false, focusedWidget: 'day-center' };
      case 'summary.close':
        return { ...common, isDaySummaryOpen: false, focusedWidget: state.focusedWidget === 'day-center' ? null : state.focusedWidget };
      case 'dashboard.reset':
        return { ...common, isDaySummaryOpen: false, isExpanded: false, isMoreOpen: false, focusedWidget: null };
      case 'menu.open':
        return { ...common, isMoreOpen: true, isExpanded: false, isDaySummaryOpen: false, focusedWidget: null };
      case 'menu.close':
        return { ...common, isMoreOpen: false };
      case 'activity.period':
        return { ...common, summaryDays: action.days, isExpanded: false, isDaySummaryOpen: false, isMoreOpen: false, focusedWidget: 'analytics' };
      case 'widget.focus':
        return { ...common, focusedWidget: action.widget, isExpanded: action.widget === 'weather', isDaySummaryOpen: false, isMoreOpen: false };
      case 'widget.clear-focus':
        return { ...common, isDaySummaryOpen: false, focusedWidget: null };
    }
  }),
  clearVoiceStatus: () => set({ voiceStatus: '' })
}));
