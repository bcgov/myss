import { Component, type ReactNode } from "react";

interface ViewerBoundaryProps {
  /** Called once when the viewer throws while rendering. */
  onError: () => void;
  children: ReactNode;
}

// Keeps a viewer that throws while rendering inside the preview: it renders
// nothing and lets the preview show its failure message instead.
export default class ViewerBoundary extends Component<
  ViewerBoundaryProps,
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
