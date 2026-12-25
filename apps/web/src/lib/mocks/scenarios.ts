export type Scenario = {
  feature: string;
  system: string | null;
  user: string;
  responses: [string, string];
};

const json = (value: unknown) => JSON.stringify(value, null, 2);

export const SCENARIOS: Scenario[] = [
  {
    feature: "ticket-triage",
    system:
      "You classify support tickets. Reply with JSON only, using the keys category, priority and summary.",
    user: "Hi, I was charged twice for my March invoice and the second payment is still pending on my card. Can you cancel it before it goes through?",
    responses: [
      json({ category: "billing", priority: "high", summary: "Customer charged twice for March; wants the pending payment cancelled." }),
      json({ category: "billing", priority: "medium", summary: "Duplicate March invoice charge, second payment pending." }),
    ],
  },
  {
    feature: "invoice-extraction",
    system: "Extract the invoice fields as JSON: vendor, invoice_number, due_date, total, currency.",
    user: "INVOICE 2024-0187\nNordlicht Hosting GmbH\nPayment due: 14 November\nManaged Postgres, 3 nodes: 420.00 EUR\nVAT 19%: 79.80 EUR\nTotal: 499.80 EUR",
    responses: [
      json({ vendor: "Nordlicht Hosting GmbH", invoice_number: "2024-0187", due_date: "14 November", total: 499.8, currency: "EUR" }),
      `Here is the extracted data:\n\n${json({ vendor: "Nordlicht Hosting GmbH", invoice_number: "2024-0187", due_date: "14 November", total: "499.80", currency: "EUR" })}`,
    ],
  },
  {
    feature: "sql-assistant",
    system: "You write PostgreSQL queries. Explain the query in one sentence after the code.",
    user: "Top 5 customers by revenue over the last 90 days. Tables: customers(id, name), orders(id, customer_id, total, created_at).",
    responses: [
      "SELECT c.id, c.name, SUM(o.total) AS revenue\nFROM customers c\nJOIN orders o ON o.customer_id = c.id\nWHERE o.created_at >= now() - interval '90 days'\nGROUP BY c.id, c.name\nORDER BY revenue DESC\nLIMIT 5;\n\nIt sums each customer's orders from the last 90 days and keeps the five highest totals.",
      "SELECT c.name, SUM(o.total) AS revenue\nFROM orders o\nJOIN customers c ON c.id = o.customer_id\nWHERE o.created_at > CURRENT_DATE - 90\nGROUP BY c.name\nORDER BY 2 DESC\nLIMIT 5;\n\nThis returns the five customers with the most revenue in the last 90 days.",
    ],
  },
  {
    feature: "release-notes",
    system: "You turn commit lists into short release notes for end users.",
    user: "fix: retry webhook delivery on 502\nfeat: export traces as CSV\nperf: cache project settings\nfix: wrong timezone in weekly report",
    responses: [
      "New\n- Export your traces as a CSV file.\n\nImproved\n- Project pages load faster.\n\nFixed\n- Webhooks are sent again when the receiving server is briefly unavailable.\n- The weekly report now uses your timezone.",
      "- You can now export traces as CSV.\n- Webhook delivery retries after a 502 error.\n- Weekly reports show the correct timezone.\n- Project settings are cached for better performance.",
    ],
  },
  {
    feature: "docs-search",
    system: "Answer using only the documentation excerpt. If the answer is not there, say so.",
    user: "Excerpt: \"API keys can be rotated from Settings > Keys. The previous key keeps working for 24 hours.\"\n\nQuestion: will my production app break right away if I rotate its key?",
    responses: [
      "No. The previous key keeps working for 24 hours after a rotation, so you have a day to deploy the new one.",
      "Not right away. According to the documentation, the old key remains valid for 24 hours.",
    ],
  },
  {
    feature: "code-review",
    system: null,
    user: "Is there a bug here?\n\nasync function saveAll(items) {\n  items.forEach(async (item) => {\n    await save(item);\n  });\n  console.log(\"done\");\n}",
    responses: [
      "Yes. forEach ignores the promises returned by its callback, so \"done\" is logged before anything is saved and a failed save becomes an unhandled rejection.\n\nUse Promise.all instead:\n\nawait Promise.all(items.map((item) => save(item)));",
      "Yes, forEach does not wait for async callbacks. Replace it with a for...of loop:\n\nfor (const item of items) {\n  await save(item);\n}",
    ],
  },
];
