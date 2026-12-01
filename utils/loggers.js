/**
 * loggers.js — Channel / Message / Role loggers for the Vision Designs bot.
 *
 * Hook it up in index.js (after you create `client`):
 *     require('./utils/loggers')(client);
 *
 * Requirements:
 *   - Intents: Guilds, GuildMessages, MessageContent
 *   - Partials: Partials.Message, Partials.Channel
 *   - Bot permissions: View Audit Log, plus View/Send/Attach Files in the log channels
 *
 * Reliability features:
 *   - Every message is saved to disk (data/msglog) as it is sent, so deletes/edits still show the
 *     full text even after a restart or for old messages. Kept for 7 days.
 *   - Image attachments are downloaded and saved when posted, so deleted images can still be shown.
 *   - Deleter lookup uses the audit log's delete counters (exact), not a time window.
 *   - Sending is queued per channel, retried, and falls back to simpler layouts if Discord rejects one.
 *   - Every event handler is isolated, so one failure never stops the others.
 */
const fs = require('fs');
const path = require('path');
const {
  AuditLogEvent, ChannelType, OverwriteType, MessageType, MessageFlags, GatewayIntentBits, Partials,
  PermissionFlagsBits, PermissionsBitField,
  ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SeparatorSpacingSize,
  MediaGalleryBuilder, MediaGalleryItemBuilder, SectionBuilder, ThumbnailBuilder, FileBuilder,
  AttachmentBuilder,
} = require('discord.js');

/* ------------------------------------------------------------------ */
/* CONFIG                                                              */
/* ------------------------------------------------------------------ */
const FOOTER = 'https://cdn.phototourl.com/member/2026-11-30-65e80b78-e000-4075-bf72-f82db7e8f81d.png';

const CH = {
  channel: '1577106910308475026',
  message: '1577107238546317323',
  role: '1577112839699566833',
};

const IGNORE_BOT_EDITS = true;                 // bots edit their own messages constantly; false = log them
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;  // how long saved messages/images are kept
const MAX_RECORDS = 30000;                     // max saved messages
const MAX_STORE_BYTES = 300 * 1024 * 1024;     // max disk used by saved images
const MAX_IMG_BYTES = 8 * 1024 * 1024;         // largest single image saved
const MAX_REUPLOAD_BYTES = 8 * 1024 * 1024;    // total image size re-uploaded in one delete log

const DATA_DIR = path.join(process.cwd(), 'data', 'msglog');
const FILES_DIR = path.join(DATA_DIR, 'files');
const STORE_FILE = path.join(DATA_DIR, 'messages.jsonl');

/* ------------------------------------------------------------------ */
/* SMALL HELPERS                                                       */
/* ------------------------------------------------------------------ */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clip = (s, n) => { s = String(s ?? ''); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const pretty = (s) => String(s).replace(/([a-z])([A-Z])/g, '$1 $2');
const when = (ms) => { const s = Math.floor(new Date(ms).getTime() / 1000); return `<t:${s}:F> (<t:${s}:R>)`; };
const fmt = (v) => (v === undefined || v === null || v === '' ? 'None' : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v));
const isImage = (a) => (a.contentType || a.type)?.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|avif)(\?|$)/i.test(a.name || a.url || '');
const safeName = (s) => String(s || 'file').replace(/[^\w.-]/g, '_').slice(0, 60);

// Wraps an event handler so an error in one log never kills the others
const safe = (name, fn) => async (...args) => {
  try { await fn(...args); } catch (e) { console.error(`[logger] ${name} handler error:`, e); }
};

// Text displays share a 4000 char budget per message. Shrink the longest parts until everything fits.
function fit(parts, max = 3800) {
  parts = parts.map(String);
  const total = () => parts.reduce((a, p) => a + p.length, 0);
  while (total() > max) {
    const i = parts.reduce((m, p, idx) => (p.length > parts[m].length ? idx : m), 0);
    parts[i] = clip(parts[i], Math.max(20, Math.floor(parts[i].length * 0.85)));
  }
  return parts;
}

/* ------------------------------------------------------------------ */
/* CONTAINER BUILDER + RELIABLE SENDING                                */
/* ------------------------------------------------------------------ */
const divider = () => new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);

/**
 * Builds three versions of the same log, from richest to simplest:
 *   0: everything (avatar, images, uploaded files)
 *   1: no uploaded files (CDN image links only)
 *   2: text only
 * send() tries them in order, so a bad image/file never costs you the log itself.
 * No accent colour, no banner, FOOTER always at the very bottom.
 * uploads: [{ name, buffer, kind: 'image' | 'file' }]   imageUrls: [url]
 */
function logBox({ header, avatar, blocks = [], imageUrls = [], uploads = [] }) {
  const parts = fit([header, ...blocks]);

  const build = ({ withAvatar, withImages, withUploads }) => {
    const [h, ...rest] = parts;
    const c = new ContainerBuilder();

    if (withAvatar && avatar) {
      c.addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents(new TextDisplayBuilder().setContent(h))
          .setThumbnailAccessory(new ThumbnailBuilder().setURL(avatar)),
      );
    } else {
      c.addTextDisplayComponents(new TextDisplayBuilder().setContent(h));
    }
    for (const b of rest) {
      c.addSeparatorComponents(divider());
      c.addTextDisplayComponents(new TextDisplayBuilder().setContent(b));
    }
    if (!withUploads && uploads.length) {
      c.addSeparatorComponents(divider());
      c.addTextDisplayComponents(new TextDisplayBuilder().setContent('*Some attachments could not be posted with this log.*'));
    }

    const imgs = [
      ...(withImages ? imageUrls : []),
      ...(withUploads ? uploads.filter((u) => u.kind === 'image').map((u) => `attachment://${u.name}`) : []),
    ].slice(0, 10);
    if (imgs.length) {
      c.addSeparatorComponents(divider());
      c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(...imgs.map((u) => new MediaGalleryItemBuilder().setURL(u))));
    }
    if (withUploads) {
      for (const f of uploads.filter((u) => u.kind === 'file')) c.addFileComponents(new FileBuilder().setURL(`attachment://${f.name}`));
    }

    c.addSeparatorComponents(divider());
    c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(FOOTER)));

    return { container: c, files: withUploads ? uploads.map((u) => new AttachmentBuilder(u.buffer, { name: u.name })) : [] };
  };

  return {
    title: parts[0].split('\n')[0],
    levels: [
      build({ withAvatar: true, withImages: true, withUploads: true }),
      build({ withAvatar: true, withImages: true, withUploads: false }),
      build({ withAvatar: false, withImages: false, withUploads: false }),
    ],
  };
}

const NO_RETRY_CODES = new Set([10003, 50001, 50013]); // unknown channel, missing access, missing permissions
const queues = new Map(); // channelId -> promise chain (keeps logs in order, one at a time)

function send(client, channelId, built) {
  const prev = queues.get(channelId) || Promise.resolve();
  const next = prev.then(() => deliver(client, channelId, built)).catch((e) => console.error('[logger] queue error:', e));
  queues.set(channelId, next);
  return next;
}

async function deliver(client, channelId, built) {
  let ch;
  for (let a = 0; a < 3 && !ch; a++) {
    try { ch = await client.channels.fetch(channelId); } catch (e) {
      if (NO_RETRY_CODES.has(e.code) || a === 2) {
        console.error(`[logger] cannot reach log channel ${channelId}: ${e.message}`);
        return;
      }
      await sleep(1000 * (a + 1));
    }
  }
  if (!ch) return;

  let lastErr;
  for (let i = 0; i < built.levels.length; i++) {
    const lvl = built.levels[i];
    for (let attempt = 0; attempt < (i === 0 ? 2 : 1); attempt++) {
      try {
        await ch.send({ components: [lvl.container], files: lvl.files, flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
        if (i > 0) console.warn(`[logger] "${built.title}" sent with a simpler layout (level ${i}) after: ${lastErr?.message}`);
        return;
      } catch (e) {
        lastErr = e;
        if (NO_RETRY_CODES.has(e.code)) {
          console.error(`[logger] cannot send in ${channelId}: ${e.message}`);
          return;
        }
        await sleep(1000);
      }
    }
  }
  console.error(`[logger] gave up sending "${built.title}" to ${channelId}: ${lastErr?.message}`);
}

/* ------------------------------------------------------------------ */
/* AUDIT LOG                                                           */
/* ------------------------------------------------------------------ */
async function fetchAudit(guild, type, limit = 10) {
  try { return (await guild.fetchAuditLogs({ type, limit })).entries; } catch { return null; }
}

// For create/update/delete of channels, roles, threads. Retries because entries can land late.
async function auditFind(guild, types, targetId, windowMs = 10000) {
  for (const delay of [1000, 1500, 2500]) {
    await sleep(delay);
    const now = Date.now();
    for (const type of [].concat(types)) {
      const entries = await fetchAudit(guild, type);
      if (!entries) return null;
      const hit = entries.find((e) => e.targetId === targetId && now - e.createdTimestamp < windowMs);
      if (hit) return hit;
    }
  }
  return null;
}

const who = (entry) =>
  entry
    ? `${entry.executor ?? 'Unknown'} (\`${entry.executorId}\`)${entry.reason ? `\n**Reason:** ${clip(entry.reason, 250)}` : ''}`
    : 'Unknown *(no audit log entry found)*';

/*
 * Message deleter lookup. Discord keeps ONE audit entry per (moderator, author, channel) and bumps its
 * "count" each time that moderator deletes another message, so timestamps can't be used. We track the counts
 * we have seen and hand out one "token" per new deletion, which stays exact even for purges.
 */
const delSeen = new Map();   // entryId -> highest count seen
const delTokens = new Map(); // entryId -> deletions not yet matched to a log

async function seedDeleteAudit(client) {
  for (const guild of client.guilds.cache.values()) {
    const entries = await fetchAudit(guild, AuditLogEvent.MessageDelete, 50);
    if (entries) for (const e of entries.values()) delSeen.set(e.id, e.extra?.count ?? 1);
  }
}

async function findDeleter(guild, authorId, channelId) {
  for (const delay of [800, 1700]) {
    await sleep(delay);
    const entries = await fetchAudit(guild, AuditLogEvent.MessageDelete, 20);
    if (!entries) return { error: true };
    for (const e of entries.values()) {
      if (e.targetId !== authorId || e.extra?.channel?.id !== channelId) continue;
      const count = e.extra?.count ?? 1;
      const seen = delSeen.get(e.id) ?? 0;
      if (count > seen) {
        delTokens.set(e.id, (delTokens.get(e.id) || 0) + (count - seen));
        delSeen.set(e.id, count);
      }
      const tokens = delTokens.get(e.id) || 0;
      if (tokens > 0) { delTokens.set(e.id, tokens - 1); return { entry: e }; }
    }
  }
  return { entry: null };
}

/* ------------------------------------------------------------------ */
/* DIFF + MOVE HELPERS                                                 */
/* ------------------------------------------------------------------ */
function diffFields(fields, a, b) {
  const out = [];
  for (const [label, get] of fields) {
    const x = fmt(typeof get === 'function' ? get(a) : a[get]);
    const y = fmt(typeof get === 'function' ? get(b) : b[get]);
    if (x !== y) out.push(`**${label}:** ${clip(x, 300)} → ${clip(y, 300)}`);
  }
  return out;
}

const permNames = (bits) => new PermissionsBitField(bits).toArray().map(pretty);

/* Moving ONE role/channel shifts everything below it, and Discord fires an update for each one.
   This collects all position changes for ~2.5s and posts a single "order changed" log instead. */
function makeMoveLogger(client, logChannelId, title, mention) {
  const pending = new Map(); // guildId -> { moves: Map(id -> { from, to }) }
  return function record(guild, id, from, to) {
    if (from === to) return;
    let batch = pending.get(guild.id);
    if (!batch) {
      batch = { moves: new Map() };
      pending.set(guild.id, batch);
      setTimeout(async () => {
        pending.delete(guild.id);
        try {
          const moves = [...batch.moves.entries()]
            .map(([mid, m]) => ({ id: mid, ...m }))
            .filter((m) => m.from !== m.to)
            .sort((a, b) => b.to - a.to);
          if (!moves.length) return;
          const line = (m) => `${mention(m.id)}: ${m.from} → ${m.to}`;
          await send(client, logChannelId, logBox({
            header: title,
            blocks: [
              `**Position changes (${moves.length}):**\n${moves.slice(0, 25).map(line).join('\n')}${moves.length > 25 ? `\n…and ${moves.length - 25} more` : ''}`,
              `**Changed:** ${when(Date.now())}`,
            ],
          }));
        } catch (e) {
          console.error('[logger] move batch failed:', e.message);
        }
      }, 2500);
    }
    const existing = batch.moves.get(id);
    batch.moves.set(id, { from: existing ? existing.from : from, to });
  };
}

/* ================================================================== */
/*  CHANNEL LOGGER                                                     */
/* ================================================================== */
const owner = (guild, ow) =>
  ow.type === OverwriteType.Role
    ? (ow.id === guild.id ? '@everyone' : `<@&${ow.id}>`)
    : `<@${ow.id}>`;

function overwriteSummary(ch) {
  const cache = ch.permissionOverwrites?.cache;
  if (!cache?.size) return 'None';
  return cache.map((ow) =>
    `${owner(ch.guild, ow)}\n✅ ${permNames(ow.allow).join(', ') || 'none'}\n❌ ${permNames(ow.deny).join(', ') || 'none'}`).join('\n');
}

// Every permission whose state (Allow / Deny / Neutral) differs between two overwrites (either can be null)
function overwriteDelta(prev, next) {
  const state = (ow, flag) => (!ow ? 'Neutral' : ow.allow.has(flag) ? 'Allow' : ow.deny.has(flag) ? 'Deny' : 'Neutral');
  const icon = { Allow: '✅', Deny: '❌', Neutral: '⬜' };
  const lines = [];
  for (const [name, flag] of Object.entries(PermissionFlagsBits)) {
    const a = state(prev, flag), b = state(next, flag);
    if (a !== b) lines.push(`• ${pretty(name)}: ${icon[a]} ${a} → ${icon[b]} ${b}`);
  }
  return lines;
}

function overwriteChanges(oldCh, newCh) {
  const o = oldCh.permissionOverwrites?.cache;
  const n = newCh.permissionOverwrites?.cache;
  if (!o || !n) return [];
  const out = [];
  for (const [id, ow] of n) {
    const prev = o.get(id);
    const delta = overwriteDelta(prev ?? null, ow);
    if (!prev) out.push(`➕ **Overwrite added** for ${owner(newCh.guild, ow)}${delta.length ? `\n${delta.join('\n')}` : ''}`);
    else if (delta.length) out.push(`✏️ **Overwrite changed** for ${owner(newCh.guild, ow)}\n${delta.join('\n')}`);
  }
  for (const [id, ow] of o) {
    if (!n.has(id)) out.push(`➖ **Overwrite removed** for ${owner(oldCh.guild, ow)}`);
  }
  return out;
}

const CHANNEL_FIELDS = [
  ['Name', 'name'],
  ['Type', (c) => pretty(ChannelType[c.type])],
  ['Category', (c) => (c.parentId ? `<#${c.parentId}>` : null)],
  ['Topic', 'topic'],
  ['NSFW', 'nsfw'],
  ['Slowmode', (c) => (c.rateLimitPerUser != null ? `${c.rateLimitPerUser}s` : null)],
  ['Bitrate', (c) => (c.bitrate ? `${c.bitrate / 1000}kbps` : null)],
  ['User limit', 'userLimit'],
  ['Voice region', (c) => c.rtcRegion ?? 'Automatic'],
  ['Video quality', 'videoQualityMode'],
  ['Default auto-archive', (c) => (c.defaultAutoArchiveDuration ? `${c.defaultAutoArchiveDuration}m` : null)],
  ['Default thread slowmode', (c) => (c.defaultThreadRateLimitPerUser != null ? `${c.defaultThreadRateLimitPerUser}s` : null)],
  ['Default sort order', 'defaultSortOrder'],
  ['Default forum layout', 'defaultForumLayout'],
  ['Require tag', (c) => c.flags?.has?.('RequireTag')],
  ['Synced with category', (c) => (c.parentId ? c.permissionsLocked : null)],
];

function channelInfo(ch) {
  const lines = [
    `**Name:** ${ch.name}`,
    `**ID:** \`${ch.id}\``,
    `**Type:** ${pretty(ChannelType[ch.type])}`,
    `**Category:** ${ch.parentId ? `<#${ch.parentId}>` : 'None'}`,
    `**Position:** ${ch.rawPosition}`,
    `**Created:** ${when(ch.createdTimestamp)}`,
  ];
  if (ch.topic) lines.push(`**Topic:** ${clip(ch.topic, 300)}`);
  if (ch.nsfw) lines.push('**NSFW:** Yes');
  if (ch.rateLimitPerUser) lines.push(`**Slowmode:** ${ch.rateLimitPerUser}s`);
  if (ch.bitrate) lines.push(`**Bitrate:** ${ch.bitrate / 1000}kbps`);
  if (ch.userLimit) lines.push(`**User limit:** ${ch.userLimit}`);
  if (ch.defaultAutoArchiveDuration) lines.push(`**Default auto-archive:** ${ch.defaultAutoArchiveDuration}m`);
  return lines.join('\n');
}

function setupChannelLogs(client) {
  const recordMove = makeMoveLogger(client, CH.channel, '## Channel Order Changed', (id) => `<#${id}>`);

  client.on('channelCreate', safe('channelCreate', async (ch) => {
    if (!ch.guild) return;
    const entry = await auditFind(ch.guild, AuditLogEvent.ChannelCreate, ch.id);
    await send(client, CH.channel, logBox({
      header: `## Channel Created\n${ch}`,
      blocks: [
        channelInfo(ch),
        `**Permission overwrites:**\n${overwriteSummary(ch)}`,
        `**Created by:** ${who(entry)}`,
      ],
    }));
  }));

  client.on('channelDelete', safe('channelDelete', async (ch) => {
    if (!ch.guild) return;
    const entry = await auditFind(ch.guild, AuditLogEvent.ChannelDelete, ch.id);
    await send(client, CH.channel, logBox({
      header: `## Channel Deleted\n**#${ch.name}**`,
      blocks: [
        channelInfo(ch),
        `**Permission overwrites:**\n${overwriteSummary(ch)}`,
        `**Deleted by:** ${who(entry)}`,
      ],
    }));
  }));

  client.on('channelUpdate', safe('channelUpdate', async (oldCh, newCh) => {
    if (!newCh.guild) return;
    recordMove(newCh.guild, newCh.id, oldCh.rawPosition, newCh.rawPosition);
    const changes = [...diffFields(CHANNEL_FIELDS, oldCh, newCh), ...overwriteChanges(oldCh, newCh)];
    if (!changes.length) return;

    const entry = await auditFind(
      newCh.guild,
      [AuditLogEvent.ChannelUpdate, AuditLogEvent.ChannelOverwriteCreate, AuditLogEvent.ChannelOverwriteUpdate, AuditLogEvent.ChannelOverwriteDelete],
      newCh.id,
    );
    const announcement = oldCh.type !== newCh.type
      ? `\n⚠️ **Type changed:** ${pretty(ChannelType[oldCh.type])} → ${pretty(ChannelType[newCh.type])}`
      : '';

    await send(client, CH.channel, logBox({
      header: `## Channel Updated\n${newCh}${announcement}`,
      blocks: [
        changes.join('\n'),
        `**Channel ID:** \`${newCh.id}\`\n**Category:** ${newCh.parentId ? `<#${newCh.parentId}>` : 'None'}\n**Updated:** ${when(Date.now())}`,
        `**Updated by:** ${who(entry)}`,
      ],
    }));
  }));

  /* Threads */
  const THREAD_FIELDS = [
    ['Name', 'name'], ['Archived', 'archived'], ['Locked', 'locked'],
    ['Auto-archive', (t) => (t.autoArchiveDuration ? `${t.autoArchiveDuration}m` : null)],
    ['Slowmode', (t) => (t.rateLimitPerUser != null ? `${t.rateLimitPerUser}s` : null)],
    ['Invitable', 'invitable'], ['Pinned', (t) => t.flags?.has?.('Pinned')],
  ];
  const threadInfo = (t) =>
    `**Name:** ${t.name}\n**ID:** \`${t.id}\`\n**Parent:** ${t.parentId ? `<#${t.parentId}>` : 'None'}\n` +
    `**Type:** ${pretty(ChannelType[t.type])}\n**Owner:** ${t.ownerId ? `<@${t.ownerId}>` : 'Unknown'}\n` +
    `**Auto-archive:** ${t.autoArchiveDuration ?? 'N/A'}m\n**Slowmode:** ${t.rateLimitPerUser ?? 0}s\n**Created:** ${t.createdTimestamp ? when(t.createdTimestamp) : 'Unknown'}`;

  client.on('threadCreate', safe('threadCreate', async (t) => {
    await send(client, CH.channel, logBox({ header: `## Thread Created\n${t}`, blocks: [threadInfo(t)] }));
  }));
  client.on('threadDelete', safe('threadDelete', async (t) => {
    const entry = t.guild ? await auditFind(t.guild, AuditLogEvent.ThreadDelete, t.id) : null;
    await send(client, CH.channel, logBox({ header: `## Thread Deleted\n**${t.name}**`, blocks: [threadInfo(t), `**Deleted by:** ${who(entry)}`] }));
  }));
  client.on('threadUpdate', safe('threadUpdate', async (o, n) => {
    const changes = diffFields(THREAD_FIELDS, o, n);
    if (!changes.length) return;
    const entry = await auditFind(n.guild, AuditLogEvent.ThreadUpdate, n.id);
    await send(client, CH.channel, logBox({
      header: `## Thread Updated\n${n}`,
      blocks: [changes.join('\n'), `**Thread ID:** \`${n.id}\`\n**Parent:** ${n.parentId ? `<#${n.parentId}>` : 'None'}`, `**Updated by:** ${who(entry)}`],
    }));
  }));
}

/* ================================================================== */
/*  MESSAGE STORE (saved to disk so deletes/edits always have data)    */
/* ================================================================== */
const store = {
  map: new Map(),

  load() {
    fs.mkdirSync(FILES_DIR, { recursive: true });
    if (!fs.existsSync(STORE_FILE)) return;
    const cutoff = Date.now() - RETENTION_MS;
    for (const line of fs.readFileSync(STORE_FILE, 'utf8').split('\n')) {
      if (!line) continue;
      try {
        const r = JSON.parse(line);
        if ((r.ts || 0) < cutoff) continue;
        const cur = this.map.get(r.id);
        if (!cur || (r.u || 0) >= (cur.u || 0)) this.map.set(r.id, r);
      } catch { /* skip a corrupt line */ }
    }
    this.compact();
  },

  get(id) { return this.map.get(id) || null; },

  put(rec) {
    rec.u = Date.now();
    this.map.set(rec.id, rec);
    try { fs.appendFileSync(STORE_FILE, `${JSON.stringify(rec)}\n`); } catch (e) { console.error('[logger] store write failed:', e.message); }
  },

  // Drops old records/images and rewrites the file without duplicates
  compact() {
    const cutoff = Date.now() - RETENTION_MS;
    for (const [id, r] of this.map) if ((r.ts || 0) < cutoff) this.map.delete(id);
    if (this.map.size > MAX_RECORDS) {
      const oldest = [...this.map.values()].sort((a, b) => (a.ts || 0) - (b.ts || 0)).slice(0, this.map.size - MAX_RECORDS);
      for (const r of oldest) this.map.delete(r.id);
    }
    try {
      const tmp = `${STORE_FILE}.tmp`;
      const body = [...this.map.values()].map((r) => JSON.stringify(r)).join('\n');
      fs.writeFileSync(tmp, body ? `${body}\n` : '');
      fs.renameSync(tmp, STORE_FILE);
    } catch (e) { console.error('[logger] store compact failed:', e.message); }

    try {
      const files = fs.readdirSync(FILES_DIR).map((f) => {
        const p = path.join(FILES_DIR, f);
        const st = fs.statSync(p);
        return { p, size: st.size, mtime: st.mtimeMs };
      }).sort((a, b) => a.mtime - b.mtime);
      let total = files.reduce((a, f) => a + f.size, 0);
      for (const f of files) {
        if (f.mtime < cutoff || total > MAX_STORE_BYTES) { fs.unlinkSync(f.p); total -= f.size; }
      }
    } catch (e) { console.error('[logger] file cleanup failed:', e.message); }
  },
};

function mentionsString(m) {
  const out = [
    ...(m.mentions?.users?.map((u) => `<@${u.id}>`) ?? []),
    ...(m.mentions?.roles?.map((r) => `<@&${r.id}>`) ?? []),
    ...(m.mentions?.channels?.map((c) => `<#${c.id}>`) ?? []),
    ...(m.mentions?.everyone ? ['@everyone/@here'] : []),
  ];
  return out.join(' ');
}

const attRec = (a, prevRec) => ({
  id: a.id, name: a.name, url: a.url, type: a.contentType, size: a.size, w: a.width, h: a.height, d: a.description,
  f: prevRec?.att?.find((x) => x.id === a.id)?.f || null, // saved file name, if any
});

function toRecord(m, prevRec) {
  return {
    id: m.id, c: m.channelId, g: m.guildId,
    a: m.author?.id, at: m.author?.tag, av: m.author?.displayAvatarURL?.({ size: 256 }), bot: !!m.author?.bot, wh: m.webhookId || null,
    content: m.content ?? '',
    ts: m.createdTimestamp, ed: m.editedTimestamp,
    att: [...(m.attachments?.values() ?? [])].map((a) => attRec(a, prevRec)),
    st: [...(m.stickers?.values() ?? [])].map((s) => s.name),
    em: (m.embeds ?? []).slice(0, 3).map((e) => clip([e.title, e.description, e.url].filter(Boolean).join(' — ') || 'untitled embed', 160)),
    emN: m.embeds?.length ?? 0,
    ref: m.reference?.messageId ? { m: m.reference.messageId, c: m.reference.channelId } : null,
    v2: !!m.flags?.has?.(MessageFlags.IsComponentsV2),
    mn: mentionsString(m),
    tp: m.type, pin: !!m.pinned,
  };
}

// Download images as soon as they are posted so they can still be shown after a delete
async function saveImages(rec) {
  let changed = false;
  for (const a of rec.att) {
    if (a.f || !isImage(a) || (a.size || 0) > MAX_IMG_BYTES) continue;
    try {
      const res = await fetch(a.url);
      if (!res.ok) continue;
      const name = `${rec.id}_${a.id}_${safeName(a.name)}`;
      await fs.promises.writeFile(path.join(FILES_DIR, name), Buffer.from(await res.arrayBuffer()));
      a.f = name;
      changed = true;
    } catch { /* image just won't be saved */ }
  }
  if (changed) store.put(rec);
}

/**
 * One uniform view of a message, built from the live object when we have it and from the saved record
 * when we don't (deleted/uncached messages).
 */
function snapshot(m, rec) {
  const live = m && !m.partial && m.author;
  const prev = rec || null;
  const author = live
    ? { id: m.author.id, tag: m.author.tag, avatar: m.author.displayAvatarURL?.({ size: 256 }), bot: m.author.bot }
    : (prev?.a ? { id: prev.a, tag: prev.at, avatar: prev.av, bot: prev.bot } : null);

  return {
    id: m.id,
    channelId: m.channelId ?? prev?.c,
    guildId: m.guildId ?? prev?.g,
    author,
    content: live ? (m.content ?? prev?.content ?? null) : (m?.content ?? prev?.content ?? null),
    createdAt: m.createdTimestamp ?? prev?.ts ?? null,
    editedAt: m.editedTimestamp ?? prev?.ed ?? null,
    attachments: live ? [...m.attachments.values()].map((a) => attRec(a, prev)) : (prev?.att || []),
    stickers: live ? [...m.stickers.values()].map((s) => s.name) : (prev?.st || []),
    embeds: live ? (m.embeds ?? []).slice(0, 3).map((e) => clip([e.title, e.description, e.url].filter(Boolean).join(' — ') || 'untitled embed', 160)) : (prev?.em || []),
    embedCount: live ? (m.embeds?.length ?? 0) : (prev?.emN ?? 0),
    ref: live ? (m.reference?.messageId ? { m: m.reference.messageId, c: m.reference.channelId } : null) : (prev?.ref || null),
    v2: live ? !!m.flags?.has?.(MessageFlags.IsComponentsV2) : !!prev?.v2,
    mentions: live ? mentionsString(m) : (prev?.mn || ''),
    type: live ? m.type : prev?.tp,
    pinned: live ? !!m.pinned : !!prev?.pin,
    webhook: m.webhookId ?? prev?.wh ?? null,
  };
}

/* ================================================================== */
/*  MESSAGE LOGGER                                                     */
/* ================================================================== */
const LOG_CHANNEL_IDS = new Set(Object.values(CH));

const attachmentLines = (atts) => atts.map((a) =>
  `• [${a.name}](${a.url}) — ${a.type || 'unknown type'}, ${((a.size || 0) / 1024).toFixed(1)} KB${a.w ? `, ${a.w}×${a.h}` : ''}${a.d ? `\n  Alt: ${clip(a.d, 100)}` : ''}`);

function extraInfo(s) {
  const out = [];
  if (s.stickers.length) out.push(`**Stickers:** ${s.stickers.join(', ')}`);
  if (s.embedCount) out.push(`**Embeds (${s.embedCount}):**\n${s.embeds.map((e) => `• ${e}`).join('\n')}`);
  if (s.v2) out.push('**Note:** this was a Components V2 message (contents not stored as text)');
  if (s.mentions) out.push(`**Mentions:** ${clip(s.mentions, 300)}`);
  return out.join('\n');
}

function messageMeta(s) {
  const lines = [
    `**Author:** ${s.author ? `<@${s.author.id}> (${s.author.tag}, \`${s.author.id}\`)` : 'Unknown *(never seen by the bot)*'}`,
    `**Channel:** <#${s.channelId}> (\`${s.channelId}\`)`,
    `**Message ID:** \`${s.id}\``,
    `**Sent:** ${s.createdAt ? when(s.createdAt) : 'Unknown'}`,
  ];
  if (s.author?.bot) lines.push(`**Bot:** Yes${s.webhook ? ' (webhook)' : ''}`);
  if (s.type !== undefined && s.type !== null && s.type !== MessageType.Default) lines.push(`**Type:** ${pretty(MessageType[s.type] ?? s.type)}`);
  if (s.pinned) lines.push('**Pinned:** Yes');
  if (s.ref) lines.push(`**Reply to:** [jump](https://discord.com/channels/${s.guildId}/${s.ref.c || s.channelId}/${s.ref.m})`);
  return lines.join('\n');
}

// Prefer the copy saved when the image was posted, then the CDN link, then just the link
async function loadImages(atts) {
  const uploads = [];
  const fallbackUrls = [];
  let used = 0;
  let n = 0;
  for (const a of atts.filter(isImage)) {
    if (uploads.length + fallbackUrls.length >= 10) break;
    let buffer = null;
    if (a.f) {
      try { buffer = await fs.promises.readFile(path.join(FILES_DIR, a.f)); } catch { /* fall through */ }
    }
    if (!buffer && (a.size || 0) <= MAX_IMG_BYTES) {
      try { const res = await fetch(a.url); if (res.ok) buffer = Buffer.from(await res.arrayBuffer()); } catch { /* fall through */ }
    }
    if (buffer && used + buffer.length <= MAX_REUPLOAD_BYTES) {
      used += buffer.length;
      uploads.push({ name: `${n++}-${safeName(a.name)}`, buffer, kind: 'image' });
    } else {
      fallbackUrls.push(a.url);
    }
  }
  return { uploads, fallbackUrls };
}

function setupMessageLogs(client) {
  /* ---- remember every message as it is posted ---- */
  client.on('messageCreate', safe('messageCreate(store)', async (m) => {
    if (!m.guildId || LOG_CHANNEL_IDS.has(m.channelId) || m.author?.id === client.user.id) return;
    const rec = toRecord(m, null);
    store.put(rec);
    await saveImages(rec);
  }));

  /* ---- delete ---- */
  client.on('messageDelete', safe('messageDelete', async (message) => {
    if (!message.guildId || LOG_CHANNEL_IDS.has(message.channelId)) return;
    const s = snapshot(message, store.get(message.id));
    if (s.author?.id === client.user.id) return;

    const guild = client.guilds.cache.get(message.guildId);
    let deleter = { entry: null };
    if (guild && s.author) deleter = await findDeleter(guild, s.author.id, s.channelId);

    const blocks = [messageMeta(s)];
    const uploads = [];

    if (s.content === null) blocks.push('**Content:** *Unavailable (the bot never saw this message)*');
    else if (!s.content.length) blocks.push('**Content:** *No text*');
    else {
      blocks.push(`**Content:**\n${clip(s.content, 1300)}`);
      if (s.content.length > 1300) uploads.push({ name: `message-${s.id}.txt`, buffer: Buffer.from(s.content, 'utf8'), kind: 'file' });
    }

    let fallbackUrls = [];
    if (s.attachments.length) {
      blocks.push(`**Attachments (${s.attachments.length}):**\n${attachmentLines(s.attachments).join('\n')}`);
      const r = await loadImages(s.attachments);
      uploads.push(...r.uploads);
      fallbackUrls = r.fallbackUrls;
    }
    const extra = extraInfo(s);
    if (extra) blocks.push(extra);

    const deletedBy = deleter.error
      ? 'Unavailable *(bot needs View Audit Log)*'
      : deleter.entry
        ? `${deleter.entry.executor} (\`${deleter.entry.executorId}\`)`
        : 'No moderator deletion in the audit log *(self-deleted or removed without an audit entry)*';
    blocks.push(`**Deleted:** ${when(Date.now())}\n**Deleted by:** ${deletedBy}`);

    await send(client, CH.message, logBox({
      header: '## Message Deleted',
      avatar: s.author?.avatar,
      blocks,
      imageUrls: fallbackUrls,
      uploads,
    }));
  }));

  /* ---- edit ---- */
  client.on('messageUpdate', safe('messageUpdate', async (oldMsg, newMsg) => {
    try { if (newMsg.partial) newMsg = await newMsg.fetch(); } catch { return; }
    if (!newMsg.guildId || LOG_CHANNEL_IDS.has(newMsg.channelId)) return;
    if (newMsg.author?.id === client.user.id) return;

    // What we knew before this edit: the cached old message, or else the copy saved to disk
    const prev = store.get(newMsg.id);
    const oldContent = oldMsg.partial ? (prev?.content ?? null) : (oldMsg.content ?? prev?.content ?? null);
    const oldAtts = !oldMsg.partial && oldMsg.attachments?.size
      ? [...oldMsg.attachments.values()].map((a) => attRec(a, prev))
      : (prev?.att || null);

    // Keep the saved copy current (even for bots and unlogged edits) so the next edit/delete is accurate
    const rec = toRecord(newMsg, prev);
    rec.ts = prev?.ts ?? rec.ts;
    store.put(rec);
    saveImages(rec).catch(() => {});

    if (IGNORE_BOT_EDITS && newMsg.author?.bot) return;

    const s = snapshot(newMsg, prev);
    const removedAtts = oldAtts ? oldAtts.filter((a) => !s.attachments.some((n) => n.id === a.id)) : [];
    const contentChanged = oldContent !== null && oldContent !== newMsg.content;
    if (oldContent !== null && !contentChanged && !removedAtts.length) return; // embed unfurl / pin / etc.

    const uploads = [];
    const blocks = [
      messageMeta(s),
      `**Jump:** [Go to message](${newMsg.url})\n**Edited:** ${newMsg.editedTimestamp ? when(newMsg.editedTimestamp) : when(Date.now())}`,
      `**Before:**\n${oldContent === null ? '*Unavailable (the bot never saw the original)*' : clip(oldContent || '*No text*', 1000)}`,
      `**After:**\n${clip(newMsg.content || '*No text*', 1000)}`,
    ];
    if ((oldContent?.length ?? 0) > 1000 || (newMsg.content?.length ?? 0) > 1000) {
      uploads.push({
        name: `edit-${newMsg.id}.txt`, kind: 'file',
        buffer: Buffer.from(`BEFORE:\n${oldContent ?? '(unavailable)'}\n\nAFTER:\n${newMsg.content}`, 'utf8'),
      });
    }

    if (removedAtts.length) blocks.push(`**Attachments removed (${removedAtts.length}):**\n${attachmentLines(removedAtts).join('\n')}`);
    if (s.attachments.length) blocks.push(`**Current attachments (${s.attachments.length}):**\n${attachmentLines(s.attachments).join('\n')}`);
    const extra = extraInfo(s);
    if (extra) blocks.push(extra);

    // Images still on the message, plus any removed ones (re-uploaded from the saved copy)
    const imageUrls = s.attachments.filter(isImage).map((a) => a.url);
    if (removedAtts.length) {
      const r = await loadImages(removedAtts);
      uploads.push(...r.uploads);
      imageUrls.push(...r.fallbackUrls);
    }

    await send(client, CH.message, logBox({
      header: '## Message Edited',
      avatar: s.author?.avatar,
      blocks,
      imageUrls,
      uploads,
    }));
  }));

  /* ---- bulk delete ---- */
  client.on('messageDeleteBulk', safe('messageDeleteBulk', async (messages, channel) => {
    if (!channel.guild || LOG_CHANNEL_IDS.has(channel.id)) return;
    const entry = await auditFind(channel.guild, AuditLogEvent.MessageBulkDelete, channel.id, 15000);

    const snaps = [...messages.values()]
      .map((m) => snapshot(m, store.get(m.id)))
      .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
    const known = snaps.filter((s) => s.content !== null);

    const lines = snaps.map((s) => {
      const t = s.createdAt ? new Date(s.createdAt).toISOString().replace('T', ' ').slice(0, 19) : '??';
      const atts = s.attachments.length ? `\n    attachments: ${s.attachments.map((a) => a.url).join(', ')}` : '';
      return `[${t}] ${s.author ? `${s.author.tag} (${s.author.id})` : 'Unknown author'} [${s.id}]: ${s.content ?? '(never seen by the bot)'}${atts}`;
    });

    const authors = new Map();
    for (const s of snaps) if (s.author) authors.set(s.author.id, (authors.get(s.author.id) || 0) + 1);
    const top = [...authors.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, n]) => `<@${id}> × ${n}`).join('\n');

    await send(client, CH.message, logBox({
      header: '## Bulk Message Delete',
      blocks: [
        `**Channel:** ${channel} (\`${channel.id}\`)\n**Messages deleted:** ${messages.size}\n**Recovered text for:** ${known.length}\n**When:** ${when(Date.now())}`,
        top ? `**Authors:**\n${top}` : '**Authors:** Unknown (none seen by the bot)',
        `**Deleted by:** ${who(entry)}`,
      ],
      uploads: [{ name: `bulk-delete-${channel.id}.txt`, buffer: Buffer.from(lines.join('\n') || '(nothing recovered)', 'utf8'), kind: 'file' }],
    }));
  }));
}

/* ================================================================== */
/*  ROLE LOGGER                                                        */
/* ================================================================== */
const ROLE_FIELDS = [
  ['Name', 'name'],
  ['Colour', 'hexColor'],
  ['Hoisted (shown separately)', 'hoist'],
  ['Mentionable', 'mentionable'],
  ['Icon', (r) => (r.icon ? `Set (${r.icon})` : null)],
  ['Emoji', 'unicodeEmoji'],
];

function roleTags(r) {
  const t = r.tags;
  if (!t) return 'None';
  const out = [];
  if (t.botId) out.push(`Bot role (<@${t.botId}>)`);
  if (t.integrationId) out.push(`Integration (\`${t.integrationId}\`)`);
  if (t.premiumSubscriberRole) out.push('Server Booster role');
  if (t.subscriptionListingId) out.push('Subscription role');
  if (t.availableForPurchase) out.push('Available for purchase');
  if (t.guildConnections) out.push('Linked role');
  return out.join(', ') || 'None';
}

function roleInfo(r) {
  return [
    `**Name:** ${r.name}`,
    `**ID:** \`${r.id}\``,
    `**Colour:** ${r.hexColor}`,
    `**Hoisted:** ${fmt(r.hoist)}`,
    `**Mentionable:** ${fmt(r.mentionable)}`,
    `**Managed (bot/integration):** ${fmt(r.managed)}`,
    `**Position:** ${r.rawPosition}`,
    `**Icon:** ${r.icon ? r.iconURL({ size: 128 }) : 'None'}${r.unicodeEmoji ? ` / Emoji ${r.unicodeEmoji}` : ''}`,
    `**Tags:** ${roleTags(r)}`,
    `**Created:** ${when(r.createdTimestamp)}`,
    `**Members with role:** ${r.members?.size ?? 'Unknown'}`,
    `**Permission integer:** \`${r.permissions.bitfield}\``,
  ].join('\n');
}

function setupRoleLogs(client) {
  const recordMove = makeMoveLogger(client, CH.role, '## Role Order Changed', (id) => `<@&${id}>`);

  client.on('roleCreate', safe('roleCreate', async (role) => {
    const entry = await auditFind(role.guild, AuditLogEvent.RoleCreate, role.id);
    const perms = permNames(role.permissions.bitfield);
    await send(client, CH.role, logBox({
      header: `## Role Created\n${role}`,
      avatar: role.icon ? role.iconURL({ size: 256 }) : undefined,
      blocks: [
        roleInfo(role),
        `**Permissions (${perms.length}):**\n${perms.length ? perms.join(', ') : 'None'}`,
        `**Created by:** ${who(entry)}`,
      ],
    }));
  }));

  client.on('roleDelete', safe('roleDelete', async (role) => {
    const entry = await auditFind(role.guild, AuditLogEvent.RoleDelete, role.id);
    const perms = permNames(role.permissions.bitfield);
    await send(client, CH.role, logBox({
      header: `## Role Deleted\n**@${role.name}**`,
      avatar: role.icon ? role.iconURL({ size: 256 }) : undefined,
      blocks: [
        roleInfo(role),
        `**Permissions it had (${perms.length}):**\n${perms.length ? perms.join(', ') : 'None'}`,
        `**Deleted by:** ${who(entry)}`,
      ],
    }));
  }));

  client.on('roleUpdate', safe('roleUpdate', async (oldRole, newRole) => {
    recordMove(newRole.guild, newRole.id, oldRole.rawPosition, newRole.rawPosition);
    const changes = diffFields(ROLE_FIELDS, oldRole, newRole);

    const before = new Set(oldRole.permissions.toArray());
    const after = new Set(newRole.permissions.toArray());
    const added = [...after].filter((p) => !before.has(p)).map(pretty);
    const removed = [...before].filter((p) => !after.has(p)).map(pretty);
    if (added.length) changes.push(`**Permissions added:** ✅ ${added.join(', ')}`);
    if (removed.length) changes.push(`**Permissions removed:** ❌ ${removed.join(', ')}`);

    if (!changes.length) return;
    const entry = await auditFind(newRole.guild, AuditLogEvent.RoleUpdate, newRole.id);

    await send(client, CH.role, logBox({
      header: `## Role Updated\n${newRole}`,
      avatar: newRole.icon ? newRole.iconURL({ size: 256 }) : undefined,
      blocks: [
        changes.join('\n'),
        `**Current state**\n${roleInfo(newRole)}`,
        `**Updated:** ${when(Date.now())}\n**Updated by:** ${who(entry)}`,
      ],
    }));
  }));
}

/* ------------------------------------------------------------------ */
/* Startup self-check: prints exactly what is missing to the console (nothing is posted in Discord) */
async function selfCheck(client) {
  const problems = [];
  const intents = client.options.intents;
  if (!intents.has(GatewayIntentBits.Guilds)) problems.push('Missing Guilds intent (channel + role logs need it)');
  if (!intents.has(GatewayIntentBits.GuildMessages)) problems.push('Missing GuildMessages intent (message logs need it)');
  if (!intents.has(GatewayIntentBits.MessageContent)) problems.push('Missing MessageContent intent (edited/deleted text will be empty)');
  const partials = client.options.partials || [];
  if (!partials.includes(Partials.Message)) problems.push('Missing Partials.Message in your Client options (deletes/edits of uncached messages will not log)');
  if (!partials.includes(Partials.Channel)) problems.push('Missing Partials.Channel in your Client options');

  try {
    fs.mkdirSync(FILES_DIR, { recursive: true });
    fs.accessSync(DATA_DIR, fs.constants.W_OK);
  } catch (e) { problems.push(`Cannot write to ${DATA_DIR} (${e.message}). Saved messages/images will not work`); }

  for (const [name, id] of Object.entries(CH)) {
    try {
      const ch = await client.channels.fetch(id);
      const perms = ch.permissionsFor(client.user);
      const need = ['ViewChannel', 'SendMessages', 'AttachFiles'];
      const missing = need.filter((p) => !perms?.has(PermissionFlagsBits[p]));
      if (missing.length) problems.push(`${name} log channel (${id}): bot is missing ${missing.map(pretty).join(', ')}`);
    } catch (e) {
      problems.push(`${name} log channel (${id}): cannot fetch it (${e.message}). Wrong ID, or the bot cannot see that channel`);
    }
  }

  const guild = client.guilds.cache.first();
  if (guild && !guild.members.me?.permissions.has(PermissionFlagsBits.ViewAuditLog)) {
    problems.push('Bot lacks View Audit Log (logs will still send, but "by whom" will say Unknown)');
  }

  if (problems.length) console.error(`[logger] SETUP PROBLEMS:\n - ${problems.join('\n - ')}`);
  else console.log(`[logger] self-check passed: intents, partials, permissions and storage look good (${store.map.size} saved messages loaded)`);
}

module.exports = (client) => {
  if (client.__loggersRegistered) return; // safe if required twice
  client.__loggersRegistered = true;

  try { store.load(); } catch (e) { console.error('[logger] could not load saved messages:', e.message); }

  setupChannelLogs(client);
  setupMessageLogs(client);
  setupRoleLogs(client);
  console.log('[logger] channel, message and role loggers registered');

  // Hourly cleanup of old saved messages/images
  setInterval(() => { try { store.compact(); } catch (e) { console.error('[logger] cleanup failed:', e.message); } }, 60 * 60 * 1000).unref?.();

  // Once logged in: seed audit counters (so old deletions aren't matched to new ones), then self-check
  const iv = setInterval(() => {
    if (!client.isReady()) return;
    clearInterval(iv);
    seedDeleteAudit(client).catch(() => {});
    selfCheck(client).catch((e) => console.error('[logger] self-check crashed:', e));
  }, 1000);
};