import { formatMoney } from "../format";

export default function IdeaList({ ideas, explanation, explaining }) {
  return (
    <ol className="ideas">
      {ideas.map((idea, index) => (
        <li key={idea.id}>
          <div className="idea-head">
            <h3>{idea.title}</h3>
            {idea.amount > 0 && (
              <p>
                <b>{formatMoney(idea.amount)}</b> {idea.amountLabel}
              </p>
            )}
          </div>
          <p>
            <b>Why:</b> {idea.why}
          </p>
          <p>
            <b>How:</b> {idea.how}
          </p>
          <p>
            <b>Result:</b> {idea.gain}
          </p>
          {index === 0 && (explaining || explanation) && (
            <p className="explanation">
              {explanation && (
                <>
                  <b>AI explains:</b> {explanation}{" "}
                </>
              )}
              {explaining && (
                <span className="loading">
                  <i className="spinner" /> AI is explaining this idea
                </span>
              )}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}
