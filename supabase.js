import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://zhxmntpghzxuxqyrrpey.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_pTUk1rwmYBgYN8g_TvTC0w_ggQY0G2C';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
