const PATHS = {
  Dashboard: "M4 4h6v7H4zM14 4h6v4h-6zM14 12h6v8h-6zM4 15h6v5H4z",
  "Action Center": "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.500l2.700 2.700 5.300-5.700",
  Planner: "M5 4h14v17H5zM9 2.500v3M15 2.500v3M8.500 13.500l2.500 2.500 4.500-5",
  Products: "M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10",
  Inventory: "M3 9l9-5 9 5v11H3zM8 20v-7h8v7M8 16.5h8",
  Sales: "M4 17l5-5 4 4 7-8M15 8h5v5",
  Expenses: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  Employees: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.5 2.5-6 6-6s6 2.5 6 6M16 4.5a3.5 3.5 0 0 1 0 6M18 14.5c2 .8 3 2.900 3 5.500",
  Customers: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 20.500c0-3.800 3-6 7-6s7 2.200 7 6",
  Appointments: "M4 5h16v15H4zM4 10h16M8 3v4M16 3v4M12 13v2.500l2 1",
  Orders: "M5 3h14v18l-2.300-1.500L14.300 21 12 19.500 9.700 21l-2.400-1.500L5 21zM9 8h6M9 12h6",
  Memberships: "M3 6h18v13H3zM3 10h18M7 15h4",
  Suppliers: "M3 6h11v10H3zM14 9h4l3 4v3h-7zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  Reports: "M5 20V10M12 20V4M19 20v-7",
  "AI Assistant": "M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 16v4M17 18h4",
  Settings: "M4 7h10M18 7h2M4 17h2M10 17h10M16 4.500v5M8 14.500v5",
  "Retail shop": "M4 10v10h16V10M3 10l2-6h14l2 6zM9 20v-6h6v6",
  Clinic: "M4 4h16v16H4zM12 8v8M8 12h8",
  Gym: "M7 7v10M4 9.500v5M17 7v10M20 9.500v5M7 12h10",
  Supermarket: "M3 4h2.500l2.500 11h10l2-8H6.500M9.500 20h.01M16.500 20h.01",
  "Grocery store": "M4 10h16l-2 10H6zM8 10l3-6M16 10l-3-6",
  Pharmacy: "M8.500 20a4.500 4.500 0 0 1-3.200-7.700l7-7a4.500 4.500 0 0 1 6.400 6.400l-7 7A4.500 4.500 0 0 1 8.500 20zM8.800 8.800l6.400 6.400",
  Restaurant: "M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-2.500 1.500-3.500 4-3.500 7.500H17",
  Other: "M4 8h16v12H4zM9 8V4h6v4M4 13h16",
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6L6 18",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4 4",
  refresh: "M20 11a8 8 0 1 0-2 6M20 5v6h-6",
};

export default function Icon({ name, size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.700"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
