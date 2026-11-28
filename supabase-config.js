export const SUPABASE_URL = 'https://mlodncibbyuedsdanpku.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_9WygJvxhRMk8d4rrtJUD5g_Vghdcl0N';

export const isSupabaseConfigured =
    !SUPABASE_URL.includes('YOUR_PROJECT_ID') &&
    !SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY');
