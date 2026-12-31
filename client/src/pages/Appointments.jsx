import { useCallback, useEffect, useRef, useState } from "react";
import { billAppointment, getAppointments, setAppointmentStatus } from "../api";
import AppointmentForm from "../components/AppointmentForm";
import AppointmentRequests from "../components/AppointmentRequests";
import ConfirmDialog from "../components/ConfirmDialog";
import { EmptyState, ErrorNotice, LoadingBlock, StatCard } from "../components/ui";
import { formatClock, formatDate, formatDay, formatMoney, formatNumber, formatWeekday } from "../format";
import { useMenu } from "../navigation";

const STATUS = {
  booked: ["service", "Booked"],
  arrived: ["low", "Waiting"],
  done: ["healthy", "Seen"],
  missed: ["out", "Missed"],
  cancelled: ["neutral", "Cancelled"],
};

function BillForm({ appointment, services, onBilled, onCancel }) {
  const [serviceId, setServiceId] = useState(services.length === 1 ? services[0]._id : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const service = services.find((item) => item._id === serviceId);

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      onBilled(await billAppointment(appointment._id, serviceId));
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form className="bill-form" onSubmit={handleSubmit}>
      <select required autoFocus aria-label="Service to bill" value={serviceId} onChange={(event) => setServiceId(event.target.value)}>
        <option value="">Choose a service</option>
        {services.map((item) => (
          <option key={item._id} value={item._id}>
            {item.name}, {formatMoney(item.price)}
          </option>
        ))}
      </select>
      <button type="submit" className="button small" disabled={saving}>
        {saving ? "Saving…" : service ? `Record ${formatMoney(service.price)}` : "Record bill"}
      </button>
      <button type="button" className="button secondary small" disabled={saving} onClick={onCancel}>
        Close
      </button>
      {error && <ErrorNotice message={error} />}
    </form>
  );
}

// What can be done with one appointment right now
function RowActions({ row, name, future, busy, canBill, onMark, onBill, onMove, onCancel }) {
  const button = (label, onClick, className = "link plain") => (
    <button type="button" className={className} disabled={busy} aria-label={`${label}: ${name}, ${formatClock(row.start)}`} onClick={onClick}>
      {label}
    </button>
  );
  const { status } = row;
  return (
    <>
      {status === "booked" && !future && button("Arrived", () => onMark("arrived", "is waiting"))}
      {status === "arrived" && button("Seen", () => onMark("done", "marked as seen"))}
      {canBill && row.billed === null && ["arrived", "done"].includes(status) && button("Bill", onBill)}
      {status === "booked" && !future && button("Missed", () => onMark("missed", "marked as missed"))}
      {["booked", "missed"].includes(status) && row.customer && button("Move", onMove)}
      {status === "arrived" && row.billed === null && button("Undo", () => onMark("booked", "is booked again"))}
      {status === "done" && button("Undo", () => onMark("arrived", "is waiting again"))}
      {status === "booked" && button("Cancel", onCancel, "link")}
    </>
  );
}

export default function Appointments({ notify }) {
  const menu = useMenu();
  const word = menu.customerWord;
  const [date, setDate] = useState(""); // empty means today, by the server's clock
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState(null); // null: closed, {}: new, otherwise the one being moved
  const [billing, setBilling] = useState("");
  const [cancelling, setCancelling] = useState(null);
  const [busy, setBusy] = useState("");
  const latest = useRef(0);
  const top = useRef(null);

  const load = useCallback(() => {
    // Only the newest request may update the page.
    const request = ++latest.current;
    getAppointments(date)
      .then((result) => {
        if (request !== latest.current) return;
        setData(result);
        setError("");
      })
      .catch((err) => request === latest.current && setError(err.message));
  }, [date]);

  useEffect(load, [load]);

  // The form opens above the list, which may be off screen.
  useEffect(() => {
    if (form?._id) top.current?.scrollIntoView();
  }, [form]);

  if (!data) return error ? <ErrorNotice message={error} onRetry={load} /> : <LoadingBlock label="Loading appointments" />;

  const { appointments, requests, staff, services, today, week } = data;
  const count = (status) => appointments.filter((row) => row.status === status).length;
  const future = data.date > today;
  const nameOf = (row) => row.customer?.name || `Deleted ${word}`;

  async function mark(row, status, message) {
    setBusy(row._id);
    try {
      await setAppointmentStatus(row._id, status);
      notify(`${nameOf(row)} ${message}`);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  function openDay(day) {
    setDate(day);
    setForm(null);
    setBilling("");
  }

  return (
    <>
      {error && <ErrorNotice message={error} onRetry={load} />}
      <section className="stats" aria-label="Appointments">
        <StatCard label="Still to come" value={formatNumber(count("booked"))} note={formatDate(data.date)} />
        <StatCard label="Waiting" value={formatNumber(count("arrived"))} note="Arrived, not seen yet" tone={count("arrived") ? "warn" : ""} />
        <StatCard label="Seen" value={formatNumber(count("done"))} note={`${formatNumber(appointments.filter((row) => row.status === "done" && row.billed === null).length)} without a bill`} />
        <StatCard label="Missed" value={formatNumber(count("missed"))} note="Didn't come" />
      </section>

      <AppointmentRequests
        requests={requests}
        busy={busy !== ""}
        onConfirm={(request) => setForm({ ...request, status: "requested" })}
        onDecline={setCancelling}
      />

      <div className="day-bar" ref={top}>
        <div className="days" role="group" aria-label="Choose a day">
          {week.map((day) => (
            <button key={day.date} type="button" aria-pressed={day.date === data.date} onClick={() => openDay(day.date)}>
              <span>{day.date === today ? "Today" : formatWeekday(day.date)}</span>
              <strong>{formatDay(day.date)}</strong>
              <small>{day.count === 0 ? "Free" : `${formatNumber(day.count)} booked`}</small>
            </button>
          ))}
        </div>
        <label>
          Another day
          <input type="date" value={data.date} onChange={(event) => event.target.value && openDay(event.target.value)} />
        </label>
      </div>

      <section className="panel">
        <header className="with-action wrap">
          <div>
            <h2>{data.date === today ? "Today" : formatDate(data.date)}</h2>
            <p>Names and times only. Don&apos;t keep medical details in this app.</p>
          </div>
          {!form && data.date >= today && (
            <button type="button" className="button" onClick={() => setForm({})}>
              Book appointment
            </button>
          )}
        </header>
        {form && (
          <AppointmentForm
            key={form._id || "new"}
            word={word}
            appointment={form._id ? form : null}
            staff={staff}
            date={form.date || data.date}
            today={today}
            onCancel={() => setForm(null)}
            onSaved={(saved) => {
              setForm(null);
              notify(`${form.status === "requested" ? "Confirmed for" : form._id ? "Moved to" : "Booked for"} ${formatDay(saved.date)}, ${formatClock(saved.start)}`);
              if (saved.date === data.date) load();
              else openDay(saved.date);
            }}
          />
        )}
        {appointments.length === 0 ? (
          !form && <EmptyState title="No appointments on this day">{data.date >= today ? `Book one for a ${word}, and it appears here.` : "Nothing was booked."}</EmptyState>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>{word[0].toUpperCase() + word.slice(1)}</th>
                  <th>With</th>
                  <th>Status</th>
                  <th className="num">Bill</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {appointments.map((row) => (
                  <tr key={row._id} className={row.status === "cancelled" ? "cancelled" : ""}>
                    <td className="primary nowrap">
                      {formatClock(row.start)}
                      <small>{row.minutes} minutes</small>
                    </td>
                    <td>
                      {nameOf(row)}
                      <small className="sub">{row.customer?.phone}</small>
                    </td>
                    <td>{row.employee?.name || "Anyone"}</td>
                    <td>
                      <span className={`badge ${STATUS[row.status][0]}`}>{STATUS[row.status][1]}</span>
                    </td>
                    <td className="num strong">{row.billed === null ? "–" : formatMoney(row.billed)}</td>
                    <td className="action">
                      {billing === row._id ? (
                        <BillForm
                          appointment={row}
                          services={services}
                          onCancel={() => setBilling("")}
                          onBilled={({ total }) => {
                            setBilling("");
                            notify(`${formatMoney(total)} bill saved`);
                            load();
                          }}
                        />
                      ) : (
                        <RowActions
                          row={row}
                          name={nameOf(row)}
                          future={future}
                          busy={busy === row._id}
                          canBill={services.length > 0}
                          onMark={(status, message) => mark(row, status, message)}
                          onBill={() => setBilling(row._id)}
                          onMove={() => setForm(row)}
                          onCancel={() => setCancelling(row)}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {services.length === 0 && appointments.length > 0 && <p className="footnote">To bill a visit here, first add a service with its fee under {menu.label("Products")}.</p>}
      </section>

      {cancelling && (
        <ConfirmDialog
          title={cancelling.status ? "Cancel this appointment?" : "Decline this request?"}
          confirm={cancelling.status ? "Cancel appointment" : "Decline request"}
          busyText="Saving…"
          keep="Keep it"
          onClose={() => setCancelling(null)}
          onConfirm={async () => {
            await setAppointmentStatus(cancelling._id, "cancelled");
            setCancelling(null);
            notify(cancelling.status ? "Appointment cancelled" : "Request declined");
            load();
          }}
        >
          {nameOf(cancelling)}, {formatDay(cancelling.date || data.date)} at {formatClock(cancelling.start)}. No message is sent, so tell them yourself.
        </ConfirmDialog>
      )}
    </>
  );
}
