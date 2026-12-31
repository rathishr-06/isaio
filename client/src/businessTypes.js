// Examples shown when adding what a business sells
const EXAMPLES = {
  Supermarket: { type: "product", name: "Milk 1 L", categories: ["Dairy", "Grocery", "Snacks", "Household"] },
  "Grocery store": { type: "product", name: "Basmati rice 5 kg", categories: ["Grocery", "Dairy", "Vegetables", "Spices"] },
  "Retail shop": { type: "product", name: "Cotton shirt", categories: ["Clothing", "Electronics", "Stationery", "Accessories"] },
  Gym: { type: "service", name: "Monthly membership", categories: ["Membership", "Personal training", "Classes", "Supplements"] },
  Clinic: { type: "service", name: "Doctor consultation", categories: ["Consultation", "Treatment", "Lab test", "Medicine"] },
  Pharmacy: { type: "product", name: "Paracetamol 500 mg strip", categories: ["Tablets", "Syrups", "First aid", "Baby care"] },
  Restaurant: { type: "service", name: "Masala dosa", categories: ["Breakfast", "Main course", "Snacks", "Drinks"] },
  Other: { type: "product", name: "Product or service name", categories: [] },
};

export const examplesFor = (business) => EXAMPLES[business?.type] || EXAMPLES.Other;
