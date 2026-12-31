import { useState } from "react";
import { bookAppointment, moveAppointment } from "../api";
import { formatClock } from "../format";
import CustomerPicker from "./CustomerPicker";
import { ErrorNotice } from "./ui";

const LENGTHS = [10, 15, 20, 30, 45, 60, 90, 120];

// Books an appointment. When `appointment` is given, moves it, or confirms it if a customer asked for it.
export default function AppointmentForm({ word, appointment, staff, date, today, onSaved, onCancel }) {
  const confirming = appointment?.status === "requested";
  const [person, setPerson] = useState(null);
  const [form, setForm] = useState({
    date: date < today ? today : date,
    time: appointment ? formatClock(appointment.start, true) : "",
    minutes: String(appointment?.minutes ?? 15),
    employeeId: staff.some((one) => one._id === appointment?.employee?._id) ? appointment.employee._id : "",
  });
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // Changed details are a different booking, so they get a new ID.
  function change(next) {
    setForm({ ...form, ...next });
    setRequestId(crypto.randomUUID());
    setError("");
  }
  const field = (key) => ({ value: form[key], onChange: (event) => change({ [key]: event.target.value }) });

  async function handleSubmit(event) {
    event.preventDefault();
    if (!appointment && !person) {
      setError(`Choose a ${word} first.`);
      return;
    }
    setSaving(true);
    setError("");
    const details = { date: form.date, time: form.time, minutes: Number(form.minutes), employeeId: form.employeeId || null };
    try {
      const saved = appointment ? await moveAppointment(appointment._id, details) : await bookAppointment({ ...details, requestId, customerId: person._id });
      onSaved(saved);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <div className="enroll">
      <h3 className="form-title">{appointment ? `${confirming ? "Confirm" : "Move"} ${appointment.customer?.name || "appointment"}` : "New appointment"}</h3>
      {!appointment && (
        <CustomerPicker
          required
          word={word}
          value={person}
          disabled={saving}
          onChange={(next) => {
            setPerson(next);
            change({});
          }}
        />
      )}
      <form className="form" onSubmit={handleSubmit}>
        <label>
          Day
          <input required type="date" min={today} {...field("date")} />
        </label>
        <label>
          Time
          <input required type="time" {...field("time")} />
        </label>
        <label>
          Length
          <select {...field("minutes")}>
            {LENGTHS.map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes} minutes
              </option>
            ))}
          </select>
        </label>
        {staff.length > 0 && (
          <label>
            With
            <select {...field("employeeId")}>
              <option value="">Anyone</option>
              {staff.map((one) => (
                <option key={one._id} value={one._id}>
                  {one.name}, {one.role}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="form-actions">
          <button type="submit" className="button" disabled={saving}>
            {saving ? "Saving…" : confirming ? "Confirm appointment" : appointment ? "Move appointment" : "Book appointment"}
          </button>
          <button type="button" className="button secondary" disabled={saving} onClick={onCancel}>
            Cancel
          </button>
        </div>
        {error && <ErrorNotice message={error} />}
      </form>
    </div>
  );
}
