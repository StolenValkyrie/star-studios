const { GUILD_ID, DOCKSYS_API_KEY, DOCKSYS_PID } = require('./config');
const { sleep } = require('./components');

// Dock v2 API: https://docs.docksys.xyz
async function dock(route, options = {}) {
  const res = await fetch(`https://api.docksys.xyz${route}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${DOCKSYS_API_KEY}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const json = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, json };
}

// Already linked on Dock? -> robloxId, otherwise null
async function dockLookup(discordId) {
  const r = await dock(`/v2/discord?discordId=${discordId}&guildId=${GUILD_ID}`);
  if (r.ok) return r.json.data.robloxId;
  if (r.status === 404) return null; // LINK_NOT_FOUND
  throw new Error(`Dock lookup failed (${r.status}): ${r.json?.error?.code || 'unknown'}`);
}

async function dockCreateSession(discordId) {
  const r = await dock('/v2/sessions', {
    method: 'POST',
    body: JSON.stringify({ pid: DOCKSYS_PID, clientId: discordId, guildId: GUILD_ID }),
  });
  if (!r.ok) throw new Error(`Dock session failed (${r.status}): ${r.json?.error?.code || 'unknown'}`);
  return r.json.data; // { id, verifyUrl, expiresAt, ... }
}

async function dockWaitForSession(id, expiresAt) {
  const deadline = Math.min(new Date(expiresAt).getTime(), Date.now() + 14 * 60 * 1000);
  while (Date.now() < deadline) {
    const r = await dock(`/v2/sessions/${id}?wait=25`);
    if (r.status === 429) { await sleep((r.json?.meta?.rateLimit?.retryAfter || 3) * 1000); continue; }
    if (!r.ok) throw new Error(`Dock poll failed (${r.status})`);
    if (r.json.data.status !== 'pending') return r.json.data;
  }
  return { status: 'expired' };
}

async function robloxInfo(id) {
  const out = { id, name: 'Unknown', displayName: 'Unknown', created: null, banned: false, description: '', avatar: null };
  try {
    const u = await (await fetch(`https://users.roblox.com/v1/users/${id}`)).json();
    Object.assign(out, {
      name: u.name, displayName: u.displayName, created: u.created,
      banned: !!u.isBanned, description: u.description || '',
    });
  } catch (e) { console.error('Roblox profile fetch failed:', e.message); }
  try {
    const t = await (await fetch(
      `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${id}&size=420x420&format=Png`)).json();
    out.avatar = t.data?.[0]?.imageUrl || null;
  } catch { /* avatar is optional */ }
  return out;
}

module.exports = { dockLookup, dockCreateSession, dockWaitForSession, robloxInfo };