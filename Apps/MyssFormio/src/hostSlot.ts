import { stockComponent, textOf } from "./bcgovField";

// bcgovHostSlot: an empty element inside a form that the app hosting it draws
// into (with a React portal). It lets the app place something of its own among
// the questions, with Form.io deciding by the slot's `conditional` when it
// shows. Carries no value, and is not in the form builder: the host app adds it
// to its copy of a spec, so it never reaches a stored one.

/** Told where the slot is each time it is drawn, and null when it goes away. */
export type HostSlotListener = (element: HTMLElement | null) => void;

/** The Form.io option that carries the listeners, by the slot's key. */
export interface HostSlotOptions {
  hostSlots?: Readonly<Record<string, HostSlotListener>>;
}

const BaseComponent = stockComponent("component");

/** Draws the slot, and tells the host app where it is. */
export class BcgovHostSlotComponent extends BaseComponent {
  private filled = false;

  static schema(...extend: unknown[]): Record<string, unknown> {
    return (
      BaseComponent as unknown as {
        schema(...extend: unknown[]): Record<string, unknown>;
      }
    ).schema(
      { type: "bcgovHostSlot", key: "bcgovHostSlot", input: false },
      ...extend,
    );
  }

  override render(): string {
    return super.render('<div ref="hostSlot"></div>');
  }

  override attach(element: HTMLElement): Promise<void> {
    this.loadRefs(element, { hostSlot: "single" });
    // Absent while the slot's condition hides it.
    const slot = this.refs.hostSlot;
    if (slot instanceof HTMLElement) {
      this.filled = true;
      this.tellHost(slot);
    }
    return super.attach(element);
  }

  override detach(): void {
    if (this.filled) {
      this.filled = false;
      this.tellHost(null);
    }
    super.detach();
  }

  private tellHost(element: HTMLElement | null): void {
    const { hostSlots } = (this.options ?? {}) as HostSlotOptions;
    hostSlots?.[textOf(this.component.key)]?.(element);
  }
}
