import { formatMoney, formatNumber, stockStatus } from "../format";
import CostCell from "./CostCell";
import { StatusBadge } from "./ui";

// Selling price minus cost, or null when the cost isn't known yet
function profitPerUnit(product) {
  if (typeof product.costPrice !== "number") return null;
  return Math.round((product.price - product.costPrice) * 100) / 100;
}

function ProductRow({ product, canManage, onCostSaved, onEdit, onDelete }) {
  const profit = profitPerUnit(product);
  return (
    <tr>
      <td className="primary">{product.name}</td>
      <td>{product.category}</td>
      <td className="num">{formatMoney(product.price)}</td>
      {canManage && (
        <td className="num">
          <CostCell product={product} onSaved={onCostSaved} />
        </td>
      )}
      {canManage && (
        <td className={profit < 0 ? "num negative" : "num"}>{profit === null ? "–" : formatMoney(profit)}</td>
      )}
      <td className="num">{product.type === "service" ? "–" : formatNumber(product.quantity)}</td>
      <td>
        <StatusBadge status={stockStatus(product)} />
      </td>
      {canManage && (
        <td className="action">
          <button type="button" className="link plain" aria-label={`Edit ${product.name}`} onClick={() => onEdit(product)}>
            Edit
          </button>
          <button type="button" className="link" aria-label={`Delete ${product.name}`} onClick={() => onDelete(product)}>
            Delete
          </button>
        </td>
      )}
    </tr>
  );
}

// Staff see prices and stock. Costs, profit and changes are for owners and managers.
export default function ProductTable({ products, canManage, onCostSaved, onEdit, onDelete }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Category</th>
            <th className="num">Price</th>
            {canManage && <th className="num">Cost</th>}
            {canManage && <th className="num">Profit per unit</th>}
            <th className="num">Stock</th>
            <th>Status</th>
            {canManage && (
              <th>
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {products.map((product) => (
            <ProductRow
              key={product._id}
              product={product}
              canManage={canManage}
              onCostSaved={onCostSaved}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
