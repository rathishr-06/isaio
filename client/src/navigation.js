import { createContext, useContext } from "react";
import { isStaff } from "./access";

// The page for each finished module. The server's configuration decides which ones a business has.
const MODULE_PAGES = { products: "Products", inventory: "Inventory", sales: "Sales", customers: "Customers", memberships: "Memberships", appointments: "Appointments", orders: "Orders", suppliers: "Suppliers", expenses: "Expenses", employees: "Employees", reports: "Reports" };
const LABELS = { "AI Assistant": "AI Business Brain" };

// Builds the menu from the open business and the person's role.
export function buildMenu(user, business) {
  // Plans and appointments belong to people, so they need the customer list.
  const people = business.modules.some((module) => module.id === "customers");
  const ready = business.modules.filter((module) => module.ready && MODULE_PAGES[module.id] && (people || !["memberships", "appointments"].includes(module.id)));
  const names = Object.fromEntries(ready.map((module) => [MODULE_PAGES[module.id], module.label]));
  const operations = Object.keys(names).filter((page) => !isStaff(user) || ["Sales", "Products", "Appointments", "Orders"].includes(page));
  const groups = [
    { title: "Overview", pages: isStaff(user) ? [] : ["Dashboard", "Action Center", "Planner", "AI Assistant"] },
    { title: "Operations", pages: isStaff(user) ? operations.toSorted((a, b) => (b === "Sales") - (a === "Sales")) : operations },
    { title: "Business", pages: ["Settings"] },
  ].filter((group) => group.pages.length > 0);
  const pages = groups.flatMap((group) => group.pages);
  return {
    groups,
    pages,
    planned: isStaff(user) ? [] : business.modules.filter((module) => !module.ready).map((module) => module.label),
    label: (page) => names[page] || LABELS[page] || page,
    // What this business calls one customer, or "" when the module is off. Staff need it while billing.
    customerWord: (business.modules.find((module) => module.id === "customers" && module.ready)?.label || "").slice(0, -1).toLowerCase(),
    has: (page) => pages.includes(page),
  };
}

export const MenuContext = createContext(null);
export const useMenu = () => useContext(MenuContext);
