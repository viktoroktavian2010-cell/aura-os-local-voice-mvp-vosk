import type { AuraEvents } from './eventTypes';

type Listener<T> = (payload: T) => void;

class TypedEventBus<Events extends object> {
  private listeners = new Map<keyof Events, Set<Listener<never>>>();

  on<K extends keyof Events>(event: K, listener: Listener<Events[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set<Listener<never>>();
      this.listeners.set(event, set);
    }
    set.add(listener as Listener<never>);
    return () => this.off(event, listener);
  }

  once<K extends keyof Events>(event: K, listener: Listener<Events[K]>): () => void {
    let unsubscribe: () => void = () => {};
    unsubscribe = this.on(event, (payload) => {
      unsubscribe();
      listener(payload);
    });
    return unsubscribe;
  }

  off<K extends keyof Events>(event: K, listener: Listener<Events[K]>): void {
    this.listeners.get(event)?.delete(listener as Listener<never>);
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    const subscribers = [...(this.listeners.get(event) ?? [])];
    for (const listener of subscribers) {
      try {
        (listener as Listener<Events[K]>)(payload);
      } catch (error) {
        console.error(`Event listener failed: ${String(event)}`, error);
      }
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}

export const eventBus = new TypedEventBus<AuraEvents>();
