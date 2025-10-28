import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// !! Replace with your own Supabase project details !!
const SUPABASE_URL = "https://hcievlsdpgfqgprhcczx.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhjaWV2bHNkcGdmcWdwcmhjY3p4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjE2MzU2NDgsImV4cCI6MjA3NzIxMTY0OH0.yDVoxnJuFQYboGNbGraAcNsdoLh9WN9pcFL1XwFVvzI";

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("Error: Supabase URL and Key are not set. Please update js/supabase.js");
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);