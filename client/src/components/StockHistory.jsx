import { formatDateTime, formatNumber } from "../format";
import { EmptyState } from "./ui";

const TYPES = {
  opening: "Opening stock",
  add: "Stock added",
  reduce: "Stock removed",
  sale: "Sale",
  cancel: "Sale cancelled",
};

export default function StockHistory({ movements }) {
  return (
    <section className="panel stock-history">
      <header>
        <h2>Stock history</h2>
        {movements.length === 50 && <p>Latest 50 changes</p>}
      </header>
      {movements.length === 0 ? (
        <EmptyState title="No stock changes yet">Every stock change is listed here from now on.</EmptyState>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Product</th>
                <th>Change</th>
                <th className="num">Before</th>
                <th className="num">Units</th>
                <th className="num">After</th>
                <th>Reason</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((movement) => (
                <tr key={movement._id}>
                  <td className="nowrap">{formatDateTime(movement.createdAt)}</td>
                  <td className="primary">{movement.productName}</td>
                  <td className="nowrap">{TYPES[movement.type]}</td>
                  <td className="num">{formatNumber(movement.previousQuantity)}</td>
                  <td className="num strong">
                    {movement.change > 0 ? "+" : "−"}
                    {formatNumber(Math.abs(movement.change))}
                  </td>
                  <td className="num">{formatNumber(movement.newQuantity)}</td>
                  <td>{movement.reason || "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
