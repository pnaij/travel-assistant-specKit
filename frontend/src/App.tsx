import ConversationPage from "./pages/ConversationPage";

export default function App() {
  return (
    <div className="app">
      <header className="app-header">
        <svg
          className="app-mark"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 21s-6-5.6-6-11a6 6 0 1 1 12 0c0 5.4-6 11-6 11Z" />
          <circle cx="12" cy="10" r="2" />
        </svg>
        <h1 className="app-title">旅行助手</h1>
      </header>
      <ConversationPage />
    </div>
  );
}