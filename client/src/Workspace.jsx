import { useCallback, useEffect, useMemo, useState } from "react";
import { isStaff } from "./access";
import { checkBackend } from "./api";
import Icon from "./components/Icon";
import Sidebar from "./components/Sidebar";
import { dashboardFor } from "./dashboardConfig";
import { MenuContext, buildMenu } from "./navigation";
import ActionCenter from "./pages/ActionCenter";
import Appointments from "./pages/Appointments";
import Assistant from "./pages/Assistant";
import Customers from "./pages/Customers";
import Dashboard from "./pages/Dashboard";
import Employees from "./pages/Employees";
import Expenses from "./pages/Expenses";
import Inventory from "./pages/Inventory";
import Memberships from "./pages/Memberships";
import Orders from "./pages/Orders";
import Planner from "./pages/Planner";
import Products from "./pages/Products";
import Reports from "./pages/Reports";
import Sales from "./pages/Sales";
import Settings from "./pages/Settings";
import Suppliers from "./pages/Suppliers";

const NONE = [];

const PAGES = {
  "Action Center": "Problems and chances found in your figures, ready for your decision",
  Planner: "What to do today, your risks, what to order, and what-if checks",
  "AI Assistant": "Plain-language answers from your business data",
  Products: "Everything you sell, with prices, costs and stock",
  Inventory: "Add or remove stock",
  Sales: "Record sales and track revenue",
  Customers: "Contact details and what each person bought",
  Appointments: "Who is coming, who is waiting, and what is billed",
  Orders: "Take orders by table or takeaway, then bill them",
  Memberships: "Plans, renewals and who is ending soon",
  Suppliers: "Order stock, and add it when it arrives",
  Expenses: "Track what the business spends",
  Employees: "Staff details and what each person sells",
  Reports: "Sales, profit and spending for the dates you choose",
  Settings: "Your business, logins and password",
};

const STAFF_PAGES = {
  Sales: "Record a sale and see what you sold",
  Products: "Prices and stock",
  Orders: "Take orders by table or takeaway, then bill them",
  Appointments: "Who is coming, who is waiting, and what is billed",
  Settings: "Your password",
};

export default function Workspace({ user, business, onBusinessSaved, onSwitch, onSignOut }) {
  const menu = useMemo(() => buildMenu(user, business), [user, business]);
  const [chosenPage, setActivePage] = useState(menu.pages[0]);
  const activePage = menu.has(chosenPage) ? chosenPage : menu.pages[0];
  const [menuOpen, setMenuOpen] = useState(false);
  const [status, setStatus] = useState("checking");
  const [toast, setToast] = useState("");
  const [section, setSection] = useState(""); // the part of a page to open at, or the products to order
  const [pendingQuestion, setPendingQuestion] = useState("");

  useEffect(() => {
    checkBackend()
      .then(() => setStatus("online"))
      .catch(() => setStatus("offline"));
  }, [activePage]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  function navigate(page, target = "") {
    setActivePage(page);
    setSection(target);
    setMenuOpen(false);
    window.scrollTo(0, 0);
  }

  const clearPendingQuestion = useCallback(() => setPendingQuestion(""), []);

  return (
    <MenuContext.Provider value={menu}>
    <div className="app">
      <Sidebar
        activePage={activePage}
        onNavigate={(page) => navigate(page)}
        open={menuOpen}
        status={status}
        business={business}
        user={user}
        menu={menu}
        onSwitch={onSwitch}
        onSignOut={async () => setToast(await onSignOut())}
      />
      {menuOpen && <div className="backdrop" onClick={() => setMenuOpen(false)} />}

      <main>
        <header className="page-header">
          <button
            type="button"
            className="menu-button"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            aria-controls="sidebar"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            <Icon name={menuOpen ? "close" : "menu"} />
          </button>
          <div>
            <h1>{menu.label(activePage)}</h1>
            <p>{activePage === "Dashboard" ? dashboardFor(business).intro : (isStaff(user) ? STAFF_PAGES : PAGES)[activePage]}</p>
          </div>
        </header>

        {activePage === "Dashboard" && (
          <Dashboard
            business={business}
            onNavigate={navigate}
            onAsk={(question) => {
              setPendingQuestion(question);
              navigate("AI Assistant");
            }}
          />
        )}
        {activePage === "Action Center" && <ActionCenter user={user} onNavigate={navigate} notify={setToast} />}
        {activePage === "Planner" && <Planner section={section} onNavigate={navigate} notify={setToast} />}
        {activePage === "AI Assistant" && (
          <Assistant initialQuestion={pendingQuestion} onInitialQuestionUsed={clearPendingQuestion} />
        )}
        {activePage === "Products" && <Products user={user} business={business} notify={setToast} />}
        {activePage === "Inventory" && <Inventory notify={setToast} />}
        {activePage === "Sales" && <Sales user={user} notify={setToast} />}
        {activePage === "Customers" && <Customers user={user} notify={setToast} />}
        {activePage === "Appointments" && <Appointments notify={setToast} />}
        {activePage === "Orders" && <Orders user={user} notify={setToast} />}
        {activePage === "Memberships" && <Memberships notify={setToast} />}
        {activePage === "Suppliers" && <Suppliers suggested={Array.isArray(section) ? section : NONE} notify={setToast} />}
        {activePage === "Expenses" && <Expenses notify={setToast} />}
        {activePage === "Employees" && <Employees notify={setToast} />}
        {activePage === "Reports" && <Reports business={business} />}
        {activePage === "Settings" && <Settings user={user} notify={setToast} onSaved={onBusinessSaved} />}
      </main>

      <div className="toast-region" role="status">
        {toast && <div className="toast">{toast}</div>}
      </div>
    </div>
    </MenuContext.Provider>
  );
}
