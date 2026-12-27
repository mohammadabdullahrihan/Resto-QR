import { Component } from 'react';

/**
 * Wraps an optional lazy piece of the menu (banners, call button, cart bar...). If its chunk cannot be fetched (no signal, a
 * deploy in between) the menu keeps working: `fallback` shows instead (nothing by default) and `onError` can say so.
 */
export default class Quiet extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError?.();
  }

  render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
  }
}
