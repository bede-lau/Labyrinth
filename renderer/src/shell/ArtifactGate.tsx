// Loading / error / data gate for artifact-backed views. A view never renders blank: it shows a
// loading line, a named error panel, or its content. Feature views wrap useArtifact() state in it.
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Panel } from '../design';
import type { ArtifactState } from '../lib/artifacts';

export interface ArtifactErrorPanelProps {
  /** View name, used as the panel eyebrow ("W7-X Model"). */
  view: string;
  /** Files the view needed, named in the message ("artifacts/geometry.json"). */
  files: string[];
  message: string;
}

/** Says in plain words that the view has nothing to show and names the file; the message and the command are one click away. */
export function ArtifactErrorPanel({ view, files, message }: ArtifactErrorPanelProps) {
  const names = files.join(', ');
  const isArtifact = files.some((f) => f.startsWith('artifacts/'));
  return (
    <Panel eyebrow={view} title="These results could not be loaded" subtitle={`Could not load ${names}`}>
      <p>The file may be missing or damaged. Try reloading the page.</p>
      <details className="shell-error__more">
        <summary>Technical details</summary>
        <p className="lab-mono shell-error__message">{message}</p>
        {isArtifact && (
          <p>
            Regenerate the artifacts with <code className="lab-mono">python3 -m labyrinth_main.build_artifacts</code> (from{' '}
            <code className="lab-mono">main/</code>), then reload.
          </p>
        )}
      </details>
    </Panel>
  );
}

export interface ArtifactGateProps<T> {
  state: ArtifactState<T>;
  view: string;
  /** Repo-relative file name ("artifacts/geometry.json"). */
  file: string;
  /** Optional structural check beyond schemaVersion; return a message to reject the data. */
  validate?: (data: T) => string | null;
  children: (data: T) => ReactNode;
}

export function ArtifactGate<T>({ state, view, file, validate, children }: ArtifactGateProps<T>) {
  if (state.status === 'loading') {
    return (
      <div className="shell-loading" role="status">
        Loading {file}…
      </div>
    );
  }
  if (state.status === 'error') return <ArtifactErrorPanel view={view} files={[state.file]} message={state.message} />;
  const problem = validate?.(state.data) ?? null;
  if (problem) return <ArtifactErrorPanel view={view} files={[file]} message={`${file}: ${problem}`} />;
  return <>{children(state.data)}</>;
}

interface BoundaryProps {
  view: string;
  files: string[];
  /** Told when the view fails (the shell then stops pointing at controls inside it: FE2-1). */
  onError?: (error: Error) => void;
  children: ReactNode;
}

/** Catches a view that throws while rendering (e.g. an artifact with an unexpected shape). */
export class ViewErrorBoundary extends Component<BoundaryProps, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn(`[labyrinth] ${this.props.view} failed to render`, error, info.componentStack);
    this.props.onError?.(error);
  }

  render() {
    if (this.state.error) {
      return <ArtifactErrorPanel view={this.props.view} files={this.props.files} message={this.state.error.message} />;
    }
    return this.props.children;
  }
}
