// Opening screens safely: each is downloaded when first needed, and one that fails doesn't blank the app.
import { Component, lazy, type ComponentType, type ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Center } from "@astryxdesign/core/Center";
import { EmptyState } from "@astryxdesign/core/EmptyState";

const RELOADED = "sk-reloaded-at";

// After an update, a tab that was already open asks for files that are gone. Loading the page again
// gets the new version, on the same screen. Not twice in a row, so a real fault can't cause a loop.
export function screen<P extends object>(load: () => Promise<ComponentType<P>>) {
  return lazy(async () => {
    try {
      return { default: await load() };
    } catch (err) {
      if (!navigator.onLine || !reloadOnce()) throw err;
      return new Promise<never>(() => {}); // the page is on its way out
    }
  });
}

function reloadOnce() {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED)) < 60_000) return false;
    sessionStorage.setItem(RELOADED, String(Date.now()));
  } catch {
    return false; // no storage, so no way to know if this was tried already
  }
  location.reload();
  return true;
}

export class ScreenGuard extends Component<{ children: ReactNode }, { hasFailed: boolean }> {
  state = { hasFailed: false };
  static getDerivedStateFromError() {
    return { hasFailed: true };
  }
  render() {
    if (!this.state.hasFailed) return this.props.children;
    return (
      <Center minHeight="60dvh" padding={6} role="alert">
        <EmptyState
          title="This page didn't open" description="Check your internet connection, then try again."
          actions={<Button label="Try again" variant="primary" onClick={() => location.reload()} />}
        />
      </Center>
    );
  }
}
