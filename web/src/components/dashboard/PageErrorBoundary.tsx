import { Component, type ReactNode } from 'react'
import { AlertCircle } from 'lucide-react'

type Props = { children: ReactNode; onBack: () => void }
export class PageErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return <section className="panel hc-error-boundary" role="alert"><AlertCircle size={24}/><h2>This page could not be displayed</h2><p>Try reloading or return to the overview. If you were saving changes, check whether they were saved before retrying. If the issue continues, contact your administrator.</p><div className="page-actions"><button type="button" className="button button-secondary" onClick={this.props.onBack}>Back to overview</button><button type="button" className="button button-primary" onClick={()=>window.location.reload()}>Reload page</button></div></section>
  }
}
