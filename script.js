
/* ==================================
   PAUL'S POETRY
   SUPABASE DATABASE CONNECTION
================================== */

const SUPABASE_URL =
  "https://akvhhoaxpnpvzhdebimr.supabase.co";

const SUPABASE_PUBLISHABLE_KEY =
  "PASTE_YOUR_COPIED_PUBLISHABLE_KEY_HERE";

// Connect to Supabase
const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);

// Make the connection available to other scripts
window.poetryDB = db;

console.log("PAUL'S POETRY: Supabase connection initialized.");
