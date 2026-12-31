// What each kind of login can do. The server checks the same rules on every request.
export const ROLES = {
  owner: { label: "Owner", summary: "Everything, including settings and who can sign in" },
  manager: { label: "Manager", summary: "Sales, stock, products, expenses, employees, planner and AI Business Brain" },
  customer: { label: "Customer", summary: "Sees only their own bills, plans and appointments" },
  staff: { label: "Staff", summary: "Records sales, handles appointments and table orders, and sees prices, stock and their own sales" },
};

export const isStaff = (user) => user.role === "staff";
export const isCustomer = (user) => user.role === "customer";
export const isOwner = (user) => user.role === "owner";
