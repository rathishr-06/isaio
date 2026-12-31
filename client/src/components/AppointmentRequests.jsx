import { formatClock, formatDate } from "../format";

// Times that customers asked for and nobody has answered yet.
export default function AppointmentRequests({ requests, busy, onConfirm, onDecline }) {
  if (requests.length === 0) return null;

  return (
    <section className="panel requests">
      <header>
        <h2>Requests to confirm</h2>
        <p>These don&apos;t hold a time until you confirm them.</p>
      </header>
      <ul className="attention">
        {requests.map((request) => {
          const name = request.customer?.name || "Unknown";
          return (
            <li key={request._id}>
              <div>
                <strong>{name}</strong>
                <span>
                  {formatDate(request.date)}, {formatClock(request.start)}
                  {request.customer?.phone && `, ${request.customer.phone}`}
                </span>
              </div>
              <div className="action-buttons">
                <button
                  type="button"
                  className="button small"
                  aria-label={`Confirm the request from ${name}`}
                  disabled={busy}
                  onClick={() => onConfirm(request)}
                >
                  Confirm
                </button>
                <button
                  type="button"
                  className="button secondary small"
                  aria-label={`Decline the request from ${name}`}
                  disabled={busy}
                  onClick={() => onDecline(request)}
                >
                  Decline
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
