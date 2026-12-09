
/* ==================================
   PAUL'S POETRY
   SUPABASE DATABASE CONNECTION
================================== */

const SUPABASE_URL =
  "https://akvhhoaxpnpvzhdebimr.supabase.co";

const SUPABASE_PUBLISHABLE_KEY =
  "YOUR_ACTUAL_PUBLISHABLE_KEY";

// Connect to Supabase
const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);

// Make the connection available to other scripts
window.poetryDB = db;

console.log("PAUL'S POETRY: Supabase connection initialized.");
