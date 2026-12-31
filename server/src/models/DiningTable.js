const mongoose = require("mongoose");
const { belongsToBusiness } = require("../utils/tenant");

const diningTableSchema = new mongoose.Schema({ name: { type: String, required: true, trim: true, maxlength: 30 } }, { timestamps: true });

diningTableSchema.plugin(belongsToBusiness);
// "table 1" and "Table 1" are the same table.
diningTableSchema.index({ business: 1, name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });

module.exports = mongoose.model("DiningTable", diningTableSchema);
