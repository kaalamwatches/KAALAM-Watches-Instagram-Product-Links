const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

function respond(body: Record<string, unknown>, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
}

function getClientIp(request: Request) {
    const forwardedFor = request.headers.get('x-forwarded-for')?.split(',')[0];
    return [
        request.headers.get('cf-connecting-ip'),
        request.headers.get('x-real-ip'),
        forwardedFor
    ].find((value) => value?.trim())?.trim().toLowerCase() || null;
}

function isVisitorActionBody(value: unknown): value is { action: 'track' | 'exclude' } {
    if (typeof value !== 'object' || value === null || !('action' in value)) return false;
    const action = (value as { action?: unknown }).action;
    return action === 'track' || action === 'exclude';
}

async function hashIp(ip: string, keyMaterial: string) {
    const key = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(keyMaterial),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
    );
    const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(ip));
    return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function writeVisitorRecord(
    supabaseUrl: string,
    serviceRoleKey: string,
    table: string,
    conflictColumn: string,
    record: Record<string, string>
) {
    const response = await fetch(
        `${supabaseUrl}/rest/v1/${table}?on_conflict=${conflictColumn}`,
        {
            method: 'POST',
            headers: {
                apikey: serviceRoleKey,
                Authorization: `Bearer ${serviceRoleKey}`,
                'Content-Type': 'application/json',
                Prefer: 'resolution=ignore-duplicates,return=minimal'
            },
            body: JSON.stringify(record)
        }
    );
    if (!response.ok) {
        throw new Error(`Visitor storage request failed (HTTP ${response.status}).`);
    }
}

async function authorizeAdmin(request: Request, supabaseUrl: string, serviceRoleKey: string) {
    const authorization = request.headers.get('authorization');
    if (!authorization) return false;

    const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: { apikey: serviceRoleKey, Authorization: authorization }
    });
    if (!userResponse.ok) return false;

    const user = await userResponse.json();
    if (typeof user.id !== 'string') return false;

    const adminResponse = await fetch(
        `${supabaseUrl}/rest/v1/admin_users?select=user_id&user_id=eq.${encodeURIComponent(user.id)}`,
        {
            headers: {
                apikey: serviceRoleKey,
                Authorization: `Bearer ${serviceRoleKey}`
            }
        }
    );
    if (!adminResponse.ok) {
        throw new Error(`Admin verification failed (HTTP ${adminResponse.status}).`);
    }
    const admins = await adminResponse.json();
    return Array.isArray(admins) && admins.length > 0;
}

Deno.serve(async (request: Request) => {
    if (request.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }
    if (request.method !== 'POST') return respond({ error: 'Method not allowed.' }, 405);

    try {
        const supabaseUrl = Deno.env.get('SUPABASE_URL');
        const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
        if (!supabaseUrl || !serviceRoleKey) {
            throw new Error('Supabase Edge Function secrets are not configured.');
        }

        let body: unknown;
        try {
            body = await request.json();
        } catch {
            return respond({ error: 'A JSON request body is required.' }, 400);
        }
        if (!isVisitorActionBody(body)) {
            return respond({ error: 'Unsupported visitor analytics action.' }, 400);
        }

        const ip = getClientIp(request);
        if (!ip) return respond({ error: 'Could not determine the request network.' }, 400);
        const visitorHash = await hashIp(ip, serviceRoleKey);

        if (body.action === 'exclude') {
            const isAdmin = await authorizeAdmin(request, supabaseUrl, serviceRoleKey);
            if (!isAdmin) return respond({ error: 'Administrator authorization required.' }, 403);
            await writeVisitorRecord(
                supabaseUrl,
                serviceRoleKey,
                'visitor_ip_exclusions',
                'visitor_hash',
                { visitor_hash: visitorHash }
            );
            return respond({ excluded: true });
        }

        await writeVisitorRecord(
            supabaseUrl,
            serviceRoleKey,
            'daily_visitors',
            'visit_date,visitor_hash',
            { visit_date: new Date().toISOString().slice(0, 10), visitor_hash: visitorHash }
        );
        return respond({ tracked: true });
    } catch (error) {
        console.error('Visitor analytics request failed.', error);
        return respond({ error: 'Visitor analytics is temporarily unavailable.' }, 500);
    }
});
