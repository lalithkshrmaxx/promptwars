import React from "react";

/**
 * Error boundary preventing unexpected UI exceptions from crashing the mission console.
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || "Unexpected rendering error." };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="m-6 rounded-lg border border-[#DC2626] bg-white p-6 text-[#14181F]"
        >
          <h2 className="text-base font-bold text-[#DC2626]">Display Recovery Mode</h2>
          <p className="mt-1 text-xs text-[#14181F]/80">{this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: "" })}
            className="mt-3 rounded-md bg-[#C24D08] px-4 py-2 text-xs font-semibold text-white"
          >
            Reload Interface
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
