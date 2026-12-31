import { useState } from "react";
import { requestAppointment, withdrawRequest } from "../api";
import { formatClock, formatDate } from "../format";
import { EmptyState, ErrorNotice } from "./ui";

const STATUS = {
  requested: ["low", "Waiting for an answer"],
  notConfirmed: ["neutral", "Not confirmed"],
  booked: ["healthy", "Confirmed"],
  arrived: ["service", "Arrived"],
  done: ["neutral", "Done"],
  missed: ["out", "Missed"],
  cancelled: ["neutral", "Cancelled"],
};

function RequestForm({ today, onSent, onCancel }) {
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [requestId] = useState(() => crypto.randomUUID()); // a second click sends the same request
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await requestAppointment({ requestId, date, time });
      onSent();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      <label>
        Day
        <input required type="date" min={today} value={date} onChange={(event) => setDate(event.target.value)} />
      </label>
      <label>
        Time you prefer
        <input required type="time" value={time} onChange={(event) => setTime(event.target.value)} />
      </label>
      <div className="form-actions">
        <button type="submit" className="button" disabled={saving}>
          {saving ? "Sending…" : "Send request"}
        </button>
        <button type="button" className="button secondary" disabled={saving} onClick={onCancel}>
          Close
        </button>
      </div>
      {error && <ErrorNotice message={error} />}
    </form>
  );
}

export default function MyAppointments({ appointments, today, notify, onChanged }) {
  const [asking, setAsking] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  async function withdraw(id) {
    setBusyId(id);
    setError("");
    try {
      await withdrawRequest(id);
      notify("Request cancelled");
    } catch (err) {
      setError(err.message);
    }
    await onChanged();
    setBusyId("");
  }

  return (
    <section className="panel spaced-row">
      <header className="with-action wrap">
        <div>
          <h2>Appointments</h2>
          <p>Your request is final only when it shows Confirmed. To change a confirmed time, contact them.</p>
        </div>
        {!asking && (
          <button type="button" className="button" onClick={() => setAsking(true)}>
            Request appointment
          </button>
        )}
      </header>
      {error && <ErrorNotice message={error} />}
      {asking && (
        <RequestForm
          today={today}
          onCancel={() => setAsking(false)}
          onSent={() => {
            setAsking(false);
            notify("Request sent");
            onChanged();
          }}
        />
      )}
      {appointments.length === 0 && !asking && (
        <EmptyState title="No appointments yet">Send a request with the day and time you prefer.</EmptyState>
      )}
      <ul className="attention">
        {appointments.map((appointment) => (
          <li key={appointment._id}>
            <div>
              <strong>
                {formatDate(appointment.date)}, {formatClock(appointment.start)}
              </strong>
              {appointment.with && <span>With {appointment.with}</span>}
            </div>
            <div className="action-buttons">
              <span className={`badge ${STATUS[appointment.status][0]}`}>{STATUS[appointment.status][1]}</span>
              {appointment.status === "requested" && (
                <button
                  type="button"
                  className="link"
                  aria-label={`Cancel the request for ${formatDate(appointment.date)}`}
                  disabled={busyId === appointment._id}
                  onClick={() => withdraw(appointment._id)}
                >
                  Cancel request
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
