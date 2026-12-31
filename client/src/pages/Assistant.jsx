import { useCallback, useEffect, useRef, useState } from "react";
import { askAssistant, getAiStatus, warmUpAi } from "../api";
import IdeaList from "../components/IdeaList";
import { ErrorNotice } from "../components/ui";

const SUGGESTIONS = [
  "How can I improve my business?",
  "How can I increase my profit?",
  "Give me my daily briefing",
  "Is money leaking anywhere?",
  "What are my business risks?",
  "What if sales fall 20%?",
  "What should I do today?",
  "What should I order, and how much?",
  "How is my business performing?",
];

export default function Assistant({ initialQuestion, onInitialQuestionUsed }) {
  const [entries, setEntries] = useState([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [ai, setAi] = useState(null);
  const controller = useRef(null);
  const end = useRef(null);

  const ask = useCallback(async (text) => {
    const value = text.trim();
    if (!value) return;

    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    const id = crypto.randomUUID();
    const update = (change) =>
      setEntries((list) => list.map((entry) => (entry.id === id ? { ...entry, ...change(entry) } : entry)));

    setEntries((list) => [...list, { id, question: value, answer: "", ideas: [], suggestions: [], explanation: "", explaining: false, error: "", pending: true }]);
    setQuestion("");
    setBusy(true);

    try {
      await askAssistant(
        value,
        (event) => {
          if (event.type === "answer") update(() => ({ answer: event.text }));
          if (event.type === "suggestions") update(() => ({ suggestions: event.questions }));
          if (event.type === "ideas") update(() => ({ ideas: event.ideas }));
          if (event.type === "explaining") update(() => ({ explaining: true }));
          if (event.type === "explanation") {
            update((entry) => ({ explanation: `${entry.explanation} ${event.text}`.trim() }));
          }
        },
        current.signal,
      );
    } catch (err) {
      update(() => ({ error: err.name === "AbortError" ? "Stopped." : err.message }));
    } finally {
      update(() => ({ pending: false, explaining: false }));
      if (controller.current === current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    getAiStatus()
      .then((status) => {
        setAi(status);
        if (status.ready) return warmUpAi();
      })
      .catch(() => {});
    return () => controller.current?.abort();
  }, []);

  useEffect(() => {
    if (!initialQuestion) return undefined;
    // The timer lets React's development double-mount cancel the first run,
    // so the question is only sent (and paid for) once.
    const timer = setTimeout(() => {
      onInitialQuestionUsed();
      ask(initialQuestion);
    }, 0);
    return () => clearTimeout(timer);
  }, [initialQuestion, onInitialQuestionUsed, ask]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [entries]);

  return (
    <section className="panel assistant">
      {ai?.ready === false && (
        <div className="notice">
          The local AI ({ai.model}) isn't available, so some questions may be misunderstood and ideas come without an explanation. Figures
          still come from your own data. If the app runs on your computer, open Ollama and reload this page.
        </div>
      )}

      <div className="thread" aria-live="polite">
        {entries.length === 0 && (
          <div className="starter">
            <h2>What would you like to know?</h2>
            <p>Ask in English, in your own words. Answers use your latest sales, expense, staff and stock figures.</p>
            <div className="chips">
              {SUGGESTIONS.map((text) => (
                <button type="button" key={text} onClick={() => ask(text)}>
                  {text}
                </button>
              ))}
            </div>
          </div>
        )}

        {entries.map((entry) => (
          <article key={entry.id}>
            <p className="question">{entry.question}</p>
            <div className="answer">
              {entry.answer}
              {entry.pending && !entry.answer && (
                <span className="loading">
                  <i className="spinner" /> Reading your figures
                </span>
              )}
              {entry.suggestions.length > 0 && (
                <div className="did-you-mean">
                  <p>Did you mean something else?</p>
                  <div className="chips">
                    {entry.suggestions.map((text) => (
                      <button type="button" key={text} disabled={busy} onClick={() => ask(text)}>
                        {text}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {entry.ideas.length > 0 && (
                <IdeaList ideas={entry.ideas} explanation={entry.explanation} explaining={entry.explaining} />
              )}
              {entry.error && <ErrorNotice message={entry.error} />}
            </div>
          </article>
        ))}
        <div ref={end} />
      </div>

      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) ask(question);
        }}
      >
        <input
          aria-label="Your question"
          placeholder="Ask about your sales, expenses or stock"
          maxLength={500}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        {busy ? (
          <button type="button" className="button secondary" onClick={() => controller.current?.abort()}>
            Stop
          </button>
        ) : (
          <button type="submit" className="button" disabled={!question.trim()}>
            Ask
          </button>
        )}
      </form>
    </section>
  );
}
