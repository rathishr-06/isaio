const mongoose = require("mongoose");
const { belongsToBusiness } = require("../utils/tenant");

// Who comes when, and to whom. There is no field for a reason, symptoms or notes on purpose:
// medical details must not be stored here.
const appointmentSchema = new mongoose.Schema(
  {
    // null once the person is deleted. Their name is never copied here.
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", default: null },
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", default: null },
    date: { type: String, required: true }, // calendar day, such as "2026-12-30"
    start: { type: Number, required: true, min: 0, max: 1439 }, // minutes after midnight, Indian time
    minutes: { type: Number, required: true, min: 5, max: 480 },
    // "requested" is a time a customer asked for. It holds no slot until it is confirmed.
    status: { type: String, enum: ["requested", "booked", "arrived", "done", "missed", "cancelled"], default: "booked" },
    // Every bill made for this visit. Only the last can still be active.
    bills: [{ type: mongoose.Schema.Types.ObjectId, ref: "Sale" }],
    requestId: { type: String, required: true }, // so a second click can't book twice
  },
  { timestamps: true },
);

appointmentSchema.plugin(belongsToBusiness);
appointmentSchema.index({ business: 1, date: 1, start: 1 });
appointmentSchema.index({ business: 1, customer: 1 });
appointmentSchema.index({ business: 1, requestId: 1 }, { unique: true });

module.exports = mongoose.model("Appointment", appointmentSchema);
